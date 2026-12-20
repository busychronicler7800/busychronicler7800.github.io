-- =========================================================
-- SSALMUK RLS POLICIES (Idempotent Migration)
-- Project: riapxjwtalqvaevsnpnb
-- =========================================================

ALTER TABLE public.ssalmuk_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ssalmuk_gifticons ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ssalmuk_points ENABLE ROW LEVEL SECURITY;

-- Grants for anon / authenticated / service_role
GRANT ALL ON TABLE public.ssalmuk_events, public.ssalmuk_gifticons, public.ssalmuk_points TO service_role;
GRANT SELECT, INSERT, UPDATE ON TABLE public.ssalmuk_events, public.ssalmuk_gifticons, public.ssalmuk_points TO anon, authenticated;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO service_role, anon, authenticated;

-- 1) ssalmuk_events
DROP POLICY IF EXISTS "anon_select_ssalmuk_events" ON public.ssalmuk_events;
CREATE POLICY "anon_select_ssalmuk_events"
  ON public.ssalmuk_events FOR SELECT TO anon, authenticated USING (true);

DROP POLICY IF EXISTS "anon_insert_ssalmuk_events" ON public.ssalmuk_events;
CREATE POLICY "anon_insert_ssalmuk_events"
  ON public.ssalmuk_events FOR INSERT TO anon, authenticated WITH CHECK (true);

DROP POLICY IF EXISTS "anon_update_ssalmuk_events" ON public.ssalmuk_events;
CREATE POLICY "anon_update_ssalmuk_events"
  ON public.ssalmuk_events FOR UPDATE TO anon, authenticated USING (true) WITH CHECK (true);

-- 2) ssalmuk_gifticons
DROP POLICY IF EXISTS "anon_select_ssalmuk_gifticons" ON public.ssalmuk_gifticons;
CREATE POLICY "anon_select_ssalmuk_gifticons"
  ON public.ssalmuk_gifticons FOR SELECT TO anon, authenticated USING (true);

DROP POLICY IF EXISTS "anon_insert_ssalmuk_gifticons" ON public.ssalmuk_gifticons;
CREATE POLICY "anon_insert_ssalmuk_gifticons"
  ON public.ssalmuk_gifticons FOR INSERT TO anon, authenticated WITH CHECK (true);

DROP POLICY IF EXISTS "anon_update_ssalmuk_gifticons" ON public.ssalmuk_gifticons;
CREATE POLICY "anon_update_ssalmuk_gifticons"
  ON public.ssalmuk_gifticons FOR UPDATE TO anon, authenticated USING (true) WITH CHECK (true);

-- 3) ssalmuk_points
DROP POLICY IF EXISTS "anon_select_ssalmuk_points" ON public.ssalmuk_points;
CREATE POLICY "anon_select_ssalmuk_points"
  ON public.ssalmuk_points FOR SELECT TO anon, authenticated USING (true);

DROP POLICY IF EXISTS "anon_insert_ssalmuk_points" ON public.ssalmuk_points;
CREATE POLICY "anon_insert_ssalmuk_points"
  ON public.ssalmuk_points FOR INSERT TO anon, authenticated WITH CHECK (true);

DROP POLICY IF EXISTS "anon_update_ssalmuk_points" ON public.ssalmuk_points;
CREATE POLICY "anon_update_ssalmuk_points"
  ON public.ssalmuk_points FOR UPDATE TO anon, authenticated USING (true) WITH CHECK (true);
