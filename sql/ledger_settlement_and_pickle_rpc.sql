-- =========================================================
-- 07. LEDGER: Settlement Schema Extension + Pickle Token RPCs
-- =========================================================

-- 1. Extend ssalmuk_events with settlement / sale / credit / expiry columns
ALTER TABLE public.ssalmuk_events ADD COLUMN IF NOT EXISTS settlement_status TEXT;
ALTER TABLE public.ssalmuk_events ADD COLUMN IF NOT EXISTS list_price INTEGER DEFAULT 0;
ALTER TABLE public.ssalmuk_events ADD COLUMN IF NOT EXISTS realized_krw INTEGER DEFAULT 0;
ALTER TABLE public.ssalmuk_events ADD COLUMN IF NOT EXISTS sale_platform TEXT;
ALTER TABLE public.ssalmuk_events ADD COLUMN IF NOT EXISTS sale_price INTEGER DEFAULT 0;
ALTER TABLE public.ssalmuk_events ADD COLUMN IF NOT EXISTS sale_confirmed_at TEXT;
ALTER TABLE public.ssalmuk_events ADD COLUMN IF NOT EXISTS pending_credit_krw INTEGER DEFAULT 0;
ALTER TABLE public.ssalmuk_events ADD COLUMN IF NOT EXISTS credit_due_at TEXT;
ALTER TABLE public.ssalmuk_events ADD COLUMN IF NOT EXISTS credited_at TEXT;
ALTER TABLE public.ssalmuk_events ADD COLUMN IF NOT EXISTS withdrawn_at TEXT;
ALTER TABLE public.ssalmuk_events ADD COLUMN IF NOT EXISTS prize_expires_at TEXT;
ALTER TABLE public.ssalmuk_events ADD COLUMN IF NOT EXISTS won_at DATE;

-- 2. Ensure ssalmuk_gifticons has event_id FK and index to prevent double-counting
ALTER TABLE public.ssalmuk_gifticons
  ADD COLUMN IF NOT EXISTS event_id BIGINT REFERENCES public.ssalmuk_events(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_ssalmuk_gifticons_event_id
  ON public.ssalmuk_gifticons (event_id);

CREATE INDEX IF NOT EXISTS idx_ssalmuk_events_pending_credit_due
  ON public.ssalmuk_events (credit_due_at)
  WHERE pending_credit_krw > 0;

-- 3. Private api_secrets table (RLS enabled, all privileges revoked from anon/authenticated)
CREATE EXTENSION IF NOT EXISTS pgcrypto WITH SCHEMA extensions;

CREATE TABLE IF NOT EXISTS public.api_secrets (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.api_secrets ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.api_secrets FROM PUBLIC;
REVOKE ALL ON TABLE public.api_secrets FROM anon;
REVOKE ALL ON TABLE public.api_secrets FROM authenticated;

INSERT INTO public.api_secrets (key, value)
VALUES ('pickle_api_token', encode(extensions.gen_random_bytes(32), 'hex'))
ON CONFLICT (key) DO NOTHING;

-- 4. RPC 1: pickle_check_duplicates
CREATE OR REPLACE FUNCTION public.pickle_check_duplicates(
  p_token TEXT,
  p_urls TEXT[] DEFAULT ARRAY[]::TEXT[],
  p_titles TEXT[] DEFAULT ARRAY[]::TEXT[]
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_urls TEXT[];
  v_norm_titles TEXT[];
  v_result JSONB;
BEGIN
  IF p_token IS NULL OR NOT EXISTS (
    SELECT 1 FROM public.api_secrets
    WHERE key = 'pickle_api_token' AND value = p_token
  ) THEN
    RAISE EXCEPTION 'unauthorized' USING ERRCODE = '28000';
  END IF;

  SELECT COALESCE(array_agg(DISTINCT trim(u)), ARRAY[]::TEXT[])
  INTO v_urls
  FROM unnest(COALESCE(p_urls, ARRAY[]::TEXT[])) AS u
  WHERE trim(u) <> '';

  SELECT COALESCE(
    array_agg(DISTINCT lower(regexp_replace(trim(t), '\s+', '', 'g'))),
    ARRAY[]::TEXT[]
  )
  INTO v_norm_titles
  FROM unnest(COALESCE(p_titles, ARRAY[]::TEXT[])) AS t
  WHERE trim(t) <> '';

  SELECT COALESCE(jsonb_agg(row_to_json(m)), '[]'::JSONB)
  INTO v_result
  FROM (
    SELECT
      e.id,
      e.dedup_key,
      e.event_url,
      e.form_url,
      e.title,
      e.status,
      e.settlement_status,
      CASE
        WHEN cardinality(v_urls) > 0 AND (
          e.dedup_key = ANY(v_urls)
          OR e.form_url = ANY(v_urls)
          OR e.event_url = ANY(v_urls)
        ) THEN 'url'
        ELSE 'title'
      END AS match_reason
    FROM public.ssalmuk_events e
    WHERE
      (
        cardinality(v_urls) > 0 AND (
          e.dedup_key = ANY(v_urls)
          OR e.form_url = ANY(v_urls)
          OR e.event_url = ANY(v_urls)
        )
      )
      OR (
        cardinality(v_norm_titles) > 0
        AND lower(regexp_replace(trim(COALESCE(e.title, '')), '\s+', '', 'g')) = ANY(v_norm_titles)
      )
    ORDER BY e.id DESC
    LIMIT 500
  ) m;

  RETURN v_result;
END;
$$;

-- 5. RPC 2: pickle_upsert_events (never overwrites won/lost or existing settlement fields)
CREATE OR REPLACE FUNCTION public.pickle_upsert_events(
  p_token TEXT,
  p_items JSONB
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_item JSONB;
  v_title TEXT;
  v_org TEXT;
  v_host TEXT;
  v_channel TEXT;
  v_source TEXT;
  v_prize TEXT;
  v_event_url TEXT;
  v_form_url TEXT;
  v_dedup_key TEXT;
  v_deadline TEXT;
  v_status TEXT;
  v_applied_at DATE;
  v_announce_date DATE;
  v_retail_price INTEGER;
  v_list_price INTEGER;
  v_total INTEGER := 0;
  v_preserved INTEGER := 0;
  v_was_protected BOOLEAN;
BEGIN
  IF p_token IS NULL OR NOT EXISTS (
    SELECT 1 FROM public.api_secrets
    WHERE key = 'pickle_api_token' AND value = p_token
  ) THEN
    RAISE EXCEPTION 'unauthorized' USING ERRCODE = '28000';
  END IF;

  IF p_items IS NULL OR jsonb_typeof(p_items) <> 'array' THEN
    RAISE EXCEPTION 'p_items must be a JSON array';
  END IF;

  FOR v_item IN SELECT * FROM jsonb_array_elements(p_items)
  LOOP
    v_total := v_total + 1;
    v_title := COALESCE(NULLIF(trim(v_item->>'title'), ''), '(제목 미기재 이벤트)');
    v_org := NULLIF(trim(COALESCE(v_item->>'org', v_item->>'host', '')), '');
    v_host := NULLIF(trim(COALESCE(v_item->>'host', v_item->>'org', '')), '');
    v_channel := COALESCE(NULLIF(trim(v_item->>'channel'), ''), 'unknown');
    v_source := COALESCE(NULLIF(trim(v_item->>'source'), ''), 'pickle');
    v_prize := NULLIF(trim(COALESCE(v_item->>'prize', '')), '');
    v_event_url := NULLIF(trim(COALESCE(v_item->>'event_url', v_item->>'url', '')), '');
    v_form_url := NULLIF(trim(COALESCE(v_item->>'form_url', '')), '');
    v_deadline := NULLIF(trim(COALESCE(v_item->>'deadline', '')), '');
    v_status := lower(COALESCE(NULLIF(trim(v_item->>'status'), ''), 'applied'));
    IF v_status NOT IN ('applied', 'won', 'lost', 'candidate') THEN
      v_status := 'applied';
    END IF;

    v_applied_at := CASE
      WHEN NULLIF(trim(COALESCE(v_item->>'applied_at', '')), '') ~ '^\d{4}-\d{2}-\d{2}$'
      THEN (trim(v_item->>'applied_at'))::DATE
      ELSE NULL
    END;

    v_announce_date := CASE
      WHEN NULLIF(trim(COALESCE(v_item->>'announce_date', '')), '') ~ '^\d{4}-\d{2}-\d{2}$'
      THEN (trim(v_item->>'announce_date'))::DATE
      ELSE NULL
    END;

    v_retail_price := COALESCE(NULLIF(regexp_replace(COALESCE(v_item->>'retail_price', '0'), '[^0-9-]', '', 'g'), '')::INTEGER, 0);
    v_list_price := COALESCE(NULLIF(regexp_replace(COALESCE(v_item->>'list_price', '0'), '[^0-9-]', '', 'g'), '')::INTEGER, v_retail_price);

    v_dedup_key := COALESCE(
      NULLIF(trim(COALESCE(v_item->>'dedup_key', '')), ''),
      v_form_url,
      v_event_url,
      'pickle:' || left(encode(extensions.digest('pickle:' || COALESCE(v_org, '') || ':' || v_title, 'sha1'), 'hex'), 16)
    );

    SELECT (e.status IN ('won', 'lost') OR NULLIF(trim(COALESCE(e.settlement_status, '')), '') IS NOT NULL)
    INTO v_was_protected
    FROM public.ssalmuk_events e
    WHERE e.dedup_key = v_dedup_key;

    IF COALESCE(v_was_protected, FALSE) THEN
      v_preserved := v_preserved + 1;
    END IF;

    INSERT INTO public.ssalmuk_events (
      source, channel, title, host, org, prize,
      retail_price, list_price, event_url, form_url,
      deadline, dedup_key, status, applied_at, announce_date
    )
    VALUES (
      v_source, v_channel, v_title, v_host, v_org, v_prize,
      v_retail_price, v_list_price, COALESCE(v_event_url, v_form_url), v_form_url,
      v_deadline, v_dedup_key, v_status, v_applied_at, v_announce_date
    )
    ON CONFLICT (dedup_key) DO UPDATE SET
      title = COALESCE(NULLIF(EXCLUDED.title, ''), ssalmuk_events.title),
      host = COALESCE(EXCLUDED.host, ssalmuk_events.host),
      org = COALESCE(EXCLUDED.org, ssalmuk_events.org),
      channel = COALESCE(NULLIF(EXCLUDED.channel, ''), ssalmuk_events.channel),
      prize = COALESCE(EXCLUDED.prize, ssalmuk_events.prize),
      event_url = COALESCE(EXCLUDED.event_url, ssalmuk_events.event_url),
      form_url = COALESCE(EXCLUDED.form_url, ssalmuk_events.form_url),
      deadline = COALESCE(EXCLUDED.deadline, ssalmuk_events.deadline),
      applied_at = COALESCE(EXCLUDED.applied_at, ssalmuk_events.applied_at),
      announce_date = COALESCE(EXCLUDED.announce_date, ssalmuk_events.announce_date),
      status = CASE
        WHEN ssalmuk_events.status IN ('won', 'lost')
          OR NULLIF(trim(COALESCE(ssalmuk_events.settlement_status, '')), '') IS NOT NULL
        THEN ssalmuk_events.status
        ELSE EXCLUDED.status
      END,
      retail_price = CASE
        WHEN ssalmuk_events.status IN ('won', 'lost')
          OR NULLIF(trim(COALESCE(ssalmuk_events.settlement_status, '')), '') IS NOT NULL
        THEN ssalmuk_events.retail_price
        ELSE GREATEST(COALESCE(ssalmuk_events.retail_price, 0), COALESCE(EXCLUDED.retail_price, 0))
      END,
      list_price = CASE
        WHEN ssalmuk_events.status IN ('won', 'lost')
          OR NULLIF(trim(COALESCE(ssalmuk_events.settlement_status, '')), '') IS NOT NULL
        THEN ssalmuk_events.list_price
        ELSE GREATEST(COALESCE(ssalmuk_events.list_price, 0), COALESCE(EXCLUDED.list_price, 0))
      END;
  END LOOP;

  RETURN jsonb_build_object(
    'ok', TRUE,
    'processed', v_total,
    'preserved_protected', v_preserved
  );
END;
$$;

-- 6. RPC 3: pickle_update_settlement
CREATE OR REPLACE FUNCTION public.pickle_update_settlement(
  p_token TEXT,
  p_event_id BIGINT,
  p_payload JSONB
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_row public.ssalmuk_events%ROWTYPE;
BEGIN
  IF p_token IS NULL OR NOT EXISTS (
    SELECT 1 FROM public.api_secrets
    WHERE key = 'pickle_api_token' AND value = p_token
  ) THEN
    RAISE EXCEPTION 'unauthorized' USING ERRCODE = '28000';
  END IF;

  IF p_event_id IS NULL OR p_payload IS NULL THEN
    RAISE EXCEPTION 'p_event_id and p_payload are required';
  END IF;

  UPDATE public.ssalmuk_events
  SET
    status = CASE WHEN p_payload ? 'status' THEN NULLIF(trim(p_payload->>'status'), '') ELSE status END,
    settlement_status = CASE WHEN p_payload ? 'settlement_status' THEN NULLIF(trim(p_payload->>'settlement_status'), '') ELSE settlement_status END,
    won_at = CASE
      WHEN p_payload ? 'won_at' THEN
        CASE WHEN NULLIF(trim(COALESCE(p_payload->>'won_at', '')), '') ~ '^\d{4}-\d{2}-\d{2}$'
             THEN (trim(p_payload->>'won_at'))::DATE
             ELSE NULL
        END
      ELSE won_at
    END,
    list_price = CASE WHEN p_payload ? 'list_price' THEN COALESCE((p_payload->>'list_price')::INTEGER, 0) ELSE list_price END,
    retail_price = CASE
      WHEN p_payload ? 'retail_price' THEN COALESCE((p_payload->>'retail_price')::INTEGER, 0)
      WHEN p_payload ? 'list_price' THEN COALESCE((p_payload->>'list_price')::INTEGER, 0)
      ELSE retail_price
    END,
    realized_krw = CASE WHEN p_payload ? 'realized_krw' THEN COALESCE((p_payload->>'realized_krw')::INTEGER, 0) ELSE realized_krw END,
    sale_platform = CASE WHEN p_payload ? 'sale_platform' THEN NULLIF(trim(p_payload->>'sale_platform'), '') ELSE sale_platform END,
    sale_price = CASE WHEN p_payload ? 'sale_price' THEN COALESCE((p_payload->>'sale_price')::INTEGER, 0) ELSE sale_price END,
    sale_confirmed_at = CASE WHEN p_payload ? 'sale_confirmed_at' THEN NULLIF(trim(p_payload->>'sale_confirmed_at'), '') ELSE sale_confirmed_at END,
    pending_credit_krw = CASE WHEN p_payload ? 'pending_credit_krw' THEN COALESCE((p_payload->>'pending_credit_krw')::INTEGER, 0) ELSE pending_credit_krw END,
    credit_due_at = CASE WHEN p_payload ? 'credit_due_at' THEN NULLIF(trim(p_payload->>'credit_due_at'), '') ELSE credit_due_at END,
    credited_at = CASE WHEN p_payload ? 'credited_at' THEN NULLIF(trim(p_payload->>'credited_at'), '') ELSE credited_at END,
    withdrawn_at = CASE WHEN p_payload ? 'withdrawn_at' THEN NULLIF(trim(p_payload->>'withdrawn_at'), '') ELSE withdrawn_at END,
    prize_expires_at = CASE WHEN p_payload ? 'prize_expires_at' THEN NULLIF(trim(p_payload->>'prize_expires_at'), '') ELSE prize_expires_at END,
    win_note = CASE WHEN p_payload ? 'win_note' THEN NULLIF(trim(p_payload->>'win_note'), '') ELSE win_note END,
    prize = CASE WHEN p_payload ? 'prize' THEN NULLIF(trim(p_payload->>'prize'), '') ELSE prize END,
    event_url = CASE WHEN p_payload ? 'event_url' THEN NULLIF(trim(p_payload->>'event_url'), '') ELSE event_url END,
    form_url = CASE WHEN p_payload ? 'form_url' THEN NULLIF(trim(p_payload->>'form_url'), '') ELSE form_url END,
    channel = CASE WHEN p_payload ? 'channel' THEN NULLIF(trim(p_payload->>'channel'), '') ELSE channel END
  WHERE id = p_event_id
  RETURNING * INTO v_row;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'event_not_found: %', p_event_id;
  END IF;

  RETURN to_jsonb(v_row);
END;
$$;

REVOKE ALL ON FUNCTION public.pickle_check_duplicates(TEXT, TEXT[], TEXT[]) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.pickle_upsert_events(TEXT, JSONB) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.pickle_update_settlement(TEXT, BIGINT, JSONB) FROM PUBLIC;

GRANT EXECUTE ON FUNCTION public.pickle_check_duplicates(TEXT, TEXT[], TEXT[]) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.pickle_upsert_events(TEXT, JSONB) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.pickle_update_settlement(TEXT, BIGINT, JSONB) TO anon, authenticated;
