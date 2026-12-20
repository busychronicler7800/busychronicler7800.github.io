-- =========================================================
-- SSALMUK RLS POLICIES — ADMIN ONLY (Idempotent)
-- Project: riapxjwtalqvaevsnpnb
-- =========================================================

ALTER TABLE public.ssalmuk_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ssalmuk_gifticons ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ssalmuk_points ENABLE ROW LEVEL SECURITY;

-- Revoke anon privileges, grant only to authenticated & service_role
REVOKE ALL ON TABLE public.ssalmuk_events, public.ssalmuk_gifticons, public.ssalmuk_points FROM anon;
GRANT ALL ON TABLE public.ssalmuk_events, public.ssalmuk_gifticons, public.ssalmuk_points TO service_role;
GRANT SELECT, INSERT, UPDATE ON TABLE public.ssalmuk_events, public.ssalmuk_gifticons, public.ssalmuk_points TO authenticated;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO service_role, authenticated;

-- Drop old permissive anon policies
DROP POLICY IF EXISTS "anon_select_ssalmuk_events" ON public.ssalmuk_events;
DROP POLICY IF EXISTS "anon_insert_ssalmuk_events" ON public.ssalmuk_events;
DROP POLICY IF EXISTS "anon_update_ssalmuk_events" ON public.ssalmuk_events;
DROP POLICY IF EXISTS "anon_select_ssalmuk_gifticons" ON public.ssalmuk_gifticons;
DROP POLICY IF EXISTS "anon_insert_ssalmuk_gifticons" ON public.ssalmuk_gifticons;
DROP POLICY IF EXISTS "anon_update_ssalmuk_gifticons" ON public.ssalmuk_gifticons;
DROP POLICY IF EXISTS "anon_select_ssalmuk_points" ON public.ssalmuk_points;
DROP POLICY IF EXISTS "anon_insert_ssalmuk_points" ON public.ssalmuk_points;
DROP POLICY IF EXISTS "anon_update_ssalmuk_points" ON public.ssalmuk_points;

-- Admin-only policies (authenticated + admin email)
DROP POLICY IF EXISTS "admin_all_ssalmuk_events" ON public.ssalmuk_events;
CREATE POLICY "admin_all_ssalmuk_events"
  ON public.ssalmuk_events FOR ALL TO authenticated
  USING ((auth.jwt() ->> 'email') = 'kangsihoo0530@gmail.com')
  WITH CHECK ((auth.jwt() ->> 'email') = 'kangsihoo0530@gmail.com');

DROP POLICY IF EXISTS "admin_all_ssalmuk_gifticons" ON public.ssalmuk_gifticons;
CREATE POLICY "admin_all_ssalmuk_gifticons"
  ON public.ssalmuk_gifticons FOR ALL TO authenticated
  USING ((auth.jwt() ->> 'email') = 'kangsihoo0530@gmail.com')
  WITH CHECK ((auth.jwt() ->> 'email') = 'kangsihoo0530@gmail.com');

DROP POLICY IF EXISTS "admin_all_ssalmuk_points" ON public.ssalmuk_points;
CREATE POLICY "admin_all_ssalmuk_points"
  ON public.ssalmuk_points FOR ALL TO authenticated
  USING ((auth.jwt() ->> 'email') = 'kangsihoo0530@gmail.com')
  WITH CHECK ((auth.jwt() ->> 'email') = 'kangsihoo0530@gmail.com');
