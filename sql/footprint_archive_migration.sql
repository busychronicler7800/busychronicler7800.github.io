-- =========================================================
-- BUSYCHRONICLER7800 — FOOTPRINTS DOT-MATRIX & ARCHIVE EXIF MIGRATION DRAFT
-- Purpose:
--   1. Add `locations` JSONB column to `public.archives` to store EXIF / manual GPS coordinates.
--   2. Create `public.public_footprint_dots` for anonymous aggregate dot-matrix display
--      (stores ONLY cell_id, visit_level, source_flags — NO timestamps, NO exact coordinates, NO memos).
--   3. Keep all private detail tables (`footprint_visits`, `footprint_activities`, `footprint_places`)
--      strictly ADMIN-only.
-- NOTE: Review carefully in Supabase SQL Editor and run manually. Do NOT drop existing tables.
-- =========================================================

-- 1) Add locations JSONB column to existing public.archives table
alter table public.archives
  add column if not exists locations jsonb not null default '[]'::jsonb;

-- 2) Public aggregate dot-matrix table (grid cell ID + coarse visit intensity only)
create table if not exists public.public_footprint_dots (
  cell_id text primary key check (cell_id ~ '^KR_\d+_\d+$'),
  visit_level smallint not null default 1 check (visit_level between 1 and 3),
  source_flags text not null default 'timeline'
    check (source_flags in ('timeline', 'archive', 'both')),
  updated_at timestamptz not null default now()
);

-- Index for quick source filtering / sync checks
create index if not exists idx_public_footprint_dots_source
  on public.public_footprint_dots (source_flags);

-- 3) Row Level Security (public SELECT only; writes strictly ADMIN-only)
alter table public.public_footprint_dots enable row level security;

drop policy if exists public_footprint_dots_public_select on public.public_footprint_dots;
create policy public_footprint_dots_public_select
  on public.public_footprint_dots
  for select
  to anon, authenticated
  using (true);

drop policy if exists public_footprint_dots_admin_insert on public.public_footprint_dots;
create policy public_footprint_dots_admin_insert
  on public.public_footprint_dots
  for insert
  to authenticated
  with check (((select auth.jwt()) ->> 'email') = 'kangsihoo0530@gmail.com');

drop policy if exists public_footprint_dots_admin_update on public.public_footprint_dots;
create policy public_footprint_dots_admin_update
  on public.public_footprint_dots
  for update
  to authenticated
  using (((select auth.jwt()) ->> 'email') = 'kangsihoo0530@gmail.com')
  with check (((select auth.jwt()) ->> 'email') = 'kangsihoo0530@gmail.com');

drop policy if exists public_footprint_dots_admin_delete on public.public_footprint_dots;
create policy public_footprint_dots_admin_delete
  on public.public_footprint_dots
  for delete
  to authenticated
  using (((select auth.jwt()) ->> 'email') = 'kangsihoo0530@gmail.com');

-- 4) Explicit least-privilege Data API grants
revoke all on table public.public_footprint_dots from anon;
revoke all on table public.public_footprint_dots from authenticated;
grant select on table public.public_footprint_dots to anon, authenticated;
grant insert, update, delete on table public.public_footprint_dots to authenticated;
grant all on table public.public_footprint_dots to service_role;

-- 5) Optional manual backfill example (run ONLY after reviewing grid parameters):
--    Grid constants match js/korea_dot_grid.js:
--      lat_min = 33.05, lng_min = 124.55, d_lat = 0.0445, d_lng = 0.0555
--
-- insert into public.public_footprint_dots (cell_id, visit_level, source_flags, updated_at)
-- select
--   cell_id,
--   case when count(*) >= 10 then 3 when count(*) >= 3 then 2 else 1 end::smallint as visit_level,
--   'timeline' as source_flags,
--   now()
-- from (
--   select 'KR_' || round((lat - 33.05) / 0.0445)::int || '_' || round((lng - 124.55) / 0.0555)::int as cell_id
--   from public.footprint_visits
--   where lat between 33.02 and 38.72 and lng between 124.50 and 132.00
--   union all
--   select 'KR_' || round((start_lat - 33.05) / 0.0445)::int || '_' || round((start_lng - 124.55) / 0.0555)::int as cell_id
--   from public.footprint_activities
--   where start_lat between 33.02 and 38.72 and start_lng between 124.50 and 132.00
-- ) t
-- group by cell_id
-- on conflict (cell_id) do update
--   set visit_level = greatest(public.public_footprint_dots.visit_level, excluded.visit_level),
--       updated_at = now();
