-- =========================================================
-- BUSYCHRONICLER7800 — 3-LEVEL FOOTPRINTS, 10-STEP LUMINANCE & PLACE CACHE DRAFT
-- Purpose:
--   1. Ensure `public.archives.locations` JSONB column exists for EXIF / manual GPS.
--   2. Upgrade `public.public_footprint_dots` for 3-level drilldown
--      (`nation` / `sido` / `sigungu` / `legacy`) and 10-step intensity (`visit_level 1..10`).
--   3. Create `public.footprint_place_cache` to cache reverse-geocoded place names
--      (so public visitors NEVER trigger paid Google Maps API calls in the browser).
--   4. Strictly keep raw personal logs (`footprint_visits`, `footprint_activities`, `footprint_places`)
--      ADMIN-only.
-- NOTE: Review carefully in Supabase SQL Editor and run manually. Do NOT drop existing data.
-- =========================================================

-- 1) Archive EXIF / manual locations JSONB column
alter table public.archives
  add column if not exists locations jsonb not null default '[]'::jsonb;

-- 2) Public aggregate dot-matrix table (3-level grid + 10-step visit_level)
create table if not exists public.public_footprint_dots (
  cell_id text primary key,
  granularity text not null default 'legacy'
    check (granularity in ('nation', 'sido', 'sigungu', 'legacy')),
  sido_code text,
  sigungu_code text,
  visit_level smallint not null default 1 check (visit_level between 1 and 10),
  source_flags text not null default 'timeline'
    check (source_flags in ('timeline', 'archive', 'both')),
  updated_at timestamptz not null default now()
);

-- Safe idempotent upgrades when upgrading from earlier v1 table
alter table public.public_footprint_dots
  add column if not exists granularity text not null default 'legacy';
alter table public.public_footprint_dots
  add column if not exists sido_code text;
alter table public.public_footprint_dots
  add column if not exists sigungu_code text;

-- Allow visit_level 1..10 (drop old 1..3 check if present)
alter table public.public_footprint_dots
  drop constraint if exists public_footprint_dots_visit_level_check;
alter table public.public_footprint_dots
  add constraint public_footprint_dots_visit_level_check check (visit_level between 1 and 10);

alter table public.public_footprint_dots
  drop constraint if exists public_footprint_dots_cell_id_check;

create index if not exists idx_public_footprint_dots_gran_region
  on public.public_footprint_dots (granularity, sido_code, sigungu_code);
create index if not exists idx_public_footprint_dots_source
  on public.public_footprint_dots (source_flags);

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

revoke all on table public.public_footprint_dots from anon;
revoke all on table public.public_footprint_dots from authenticated;
grant select on table public.public_footprint_dots to anon, authenticated;
grant insert, update, delete on table public.public_footprint_dots to authenticated;
grant all on table public.public_footprint_dots to service_role;

-- 3) Reverse-geocoded place name cache (public read-only summary names; NO raw timestamps/routes)
create table if not exists public.footprint_place_cache (
  id bigint generated always as identity primary key,
  cell_id text not null,
  granularity text not null default 'sigungu'
    check (granularity in ('nation', 'sido', 'sigungu')),
  place_name text not null,
  address_summary text,
  rep_lat double precision not null,
  rep_lng double precision not null,
  source text not null default 'nominatim',
  updated_at timestamptz not null default now(),
  constraint footprint_place_cache_cell_place_uniq unique (cell_id, place_name)
);

create index if not exists idx_footprint_place_cache_cell
  on public.footprint_place_cache (cell_id);

alter table public.footprint_place_cache enable row level security;

drop policy if exists footprint_place_cache_public_select on public.footprint_place_cache;
create policy footprint_place_cache_public_select
  on public.footprint_place_cache
  for select
  to anon, authenticated
  using (true);

drop policy if exists footprint_place_cache_admin_insert on public.footprint_place_cache;
create policy footprint_place_cache_admin_insert
  on public.footprint_place_cache
  for insert
  to authenticated
  with check (((select auth.jwt()) ->> 'email') = 'kangsihoo0530@gmail.com');

drop policy if exists footprint_place_cache_admin_update on public.footprint_place_cache;
create policy footprint_place_cache_admin_update
  on public.footprint_place_cache
  for update
  to authenticated
  using (((select auth.jwt()) ->> 'email') = 'kangsihoo0530@gmail.com')
  with check (((select auth.jwt()) ->> 'email') = 'kangsihoo0530@gmail.com');

drop policy if exists footprint_place_cache_admin_delete on public.footprint_place_cache;
create policy footprint_place_cache_admin_delete
  on public.footprint_place_cache
  for delete
  to authenticated
  using (((select auth.jwt()) ->> 'email') = 'kangsihoo0530@gmail.com');

revoke all on table public.footprint_place_cache from anon;
revoke all on table public.footprint_place_cache from authenticated;
grant select on table public.footprint_place_cache to anon, authenticated;
grant insert, update, delete on table public.footprint_place_cache to authenticated;
grant all on table public.footprint_place_cache to service_role;
