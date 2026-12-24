-- =========================================================
-- ssalmuk_events 당첨 가액·정산 관리 컬럼 추가 (Idempotent)
-- =========================================================

ALTER TABLE public.ssalmuk_events
  ADD COLUMN IF NOT EXISTS list_price INTEGER DEFAULT 0,
  ADD COLUMN IF NOT EXISTS realized_krw INTEGER DEFAULT 0,
  ADD COLUMN IF NOT EXISTS settlement_status TEXT,
  ADD COLUMN IF NOT EXISTS won_at DATE,
  ADD COLUMN IF NOT EXISTS win_note TEXT;
