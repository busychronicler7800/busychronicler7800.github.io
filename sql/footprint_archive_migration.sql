-- =========================================================
-- BUSYCHRONICLER7800 — ARCHIVE MEDIA/DATES/CATEGORIES & FOOTPRINTS 3-LEVEL PLACE CACHE
-- Purpose:
--   1. Add `dates`, `media`, `locations` JSONB columns to `public.archives` (additive, safe).
--   2. Upgrade `public.public_footprint_dots` for 3-level drilldown + `visit_count` + `visit_level (1..10)`.
--   3. Create `public.footprint_place_cache` for reverse-geocoded place names & features (public SELECT only).
--   4. Strictly keep raw personal logs (`footprint_visits`, `footprint_activities`, `footprint_places`) ADMIN-only.
-- NOTE: Existing data is NEVER deleted or overwritten.
--       If `public_footprint_dots` still has the old `visit_level BETWEEN 1 AND 3` constraint,
--       run the constraint update snippet in Section 2 inside Supabase SQL Editor.
-- =========================================================

-- 1) public.archives additive columns
alter table public.archives
  add column if not exists dates jsonb not null default '[]'::jsonb;
alter table public.archives
  add column if not exists media jsonb not null default '[]'::jsonb;
alter table public.archives
  add column if not exists locations jsonb not null default '[]'::jsonb;

-- 2) public.public_footprint_dots additive columns + 1..10 constraint update
create table if not exists public.public_footprint_dots (
  cell_id text primary key,
  granularity text not null default 'legacy'
    check (granularity in ('nation', 'sido', 'sigungu', 'legacy')),
  sido_code text,
  sigungu_code text,
  visit_count integer not null default 1,
  visit_level smallint not null default 1 check (visit_level between 1 and 10),
  source_flags text not null default 'timeline'
    check (source_flags in ('timeline', 'archive', 'both')),
  updated_at timestamptz not null default now()
);

alter table public.public_footprint_dots
  add column if not exists granularity text not null default 'legacy';
alter table public.public_footprint_dots
  add column if not exists sido_code text;
alter table public.public_footprint_dots
  add column if not exists sigungu_code text;
alter table public.public_footprint_dots
  add column if not exists visit_count integer not null default 1;

-- [Run manually in Supabase SQL Editor if upgrading from v1 1..3 constraint]:
-- alter table public.public_footprint_dots drop constraint if exists public_footprint_dots_visit_level_check;
-- alter table public.public_footprint_dots add constraint public_footprint_dots_visit_level_check check (visit_level between 1 and 10);
-- alter table public.public_footprint_dots drop constraint if exists public_footprint_dots_cell_id_check;

create index if not exists idx_public_footprint_dots_gran_region
  on public.public_footprint_dots (granularity, sido_code, sigungu_code);
create index if not exists idx_public_footprint_dots_source
  on public.public_footprint_dots (source_flags);

alter table public.public_footprint_dots enable row level security;

-- 3) public.footprint_place_cache (reverse-geocoded place names + features, public read-only)
create table if not exists public.footprint_place_cache (
  id bigint generated always as identity primary key,
  cell_id text not null,
  granularity text not null default 'sigungu'
    check (granularity in ('nation', 'sido', 'sigungu')),
  place_name text not null,
  place_features text,
  address_summary text,
  visit_count integer not null default 1,
  visit_level smallint not null default 1,
  rep_lat double precision not null,
  rep_lng double precision not null,
  source text not null default 'nominatim',
  updated_at timestamptz not null default now(),
  constraint footprint_place_cache_cell_place_uniq unique (cell_id, place_name)
);

create index if not exists idx_footprint_place_cache_cell
  on public.footprint_place_cache (cell_id);

alter table public.footprint_place_cache enable row level security;

create policy footprint_place_cache_public_select
  on public.footprint_place_cache
  for select
  to anon, authenticated
  using (true);

create policy footprint_place_cache_admin_insert
  on public.footprint_place_cache
  for insert
  to authenticated
  with check (((select auth.jwt()) ->> 'email') = 'kangsihoo0530@gmail.com');

create policy footprint_place_cache_admin_update
  on public.footprint_place_cache
  for update
  to authenticated
  using (((select auth.jwt()) ->> 'email') = 'kangsihoo0530@gmail.com')
  with check (((select auth.jwt()) ->> 'email') = 'kangsihoo0530@gmail.com');

create policy footprint_place_cache_admin_delete
  on public.footprint_place_cache
  for delete
  to authenticated
  using (((select auth.jwt()) ->> 'email') = 'kangsihoo0530@gmail.com');

grant select on table public.footprint_place_cache to anon, authenticated;
grant insert, update, delete on table public.footprint_place_cache to authenticated;
grant all on table public.footprint_place_cache to service_role;
