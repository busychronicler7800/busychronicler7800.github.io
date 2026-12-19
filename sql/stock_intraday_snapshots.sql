-- =========================================================
-- BUSYCHRONICLER7800 — INTRADAY STOCK SNAPSHOTS SCHEMA DRAFT
-- Purpose: Store periodic intraday portfolio snapshots collected
--          by `scripts/sync_kiwoom.py --intraday` without
--          modifying or overwriting `public.stock_reports`.
-- NOTE: Review in Supabase SQL Editor and run manually.
-- =========================================================

create table if not exists public.stock_intraday_snapshots (
  id bigint generated always as identity primary key,
  snapshot_date date not null,
  snapshot_at timestamptz not null,
  snapshot_hm text not null check (snapshot_hm ~ '^\d{2}:\d{2}$'),
  market_session text not null default 'KR_REGULAR'
    check (market_session in ('KR_REGULAR', 'US_PRE', 'US_REGULAR', 'US_AFTER', 'EXTENDED')),
  total_buy_krw bigint not null default 0,
  total_eval_krw bigint not null default 0,
  total_pnl_krw bigint not null default 0,
  total_return_pct numeric(8, 2) not null default 0,
  us_buy_krw bigint not null default 0,
  us_eval_krw bigint not null default 0,
  us_return_pct numeric(8, 2) not null default 0,
  kr_buy_krw bigint not null default 0,
  kr_eval_krw bigint not null default 0,
  kr_return_pct numeric(8, 2) not null default 0,
  usdkrw numeric(10, 2),
  holdings_json jsonb not null default '[]'::jsonb,
  source text not null default 'kiwoom_intraday',
  created_at timestamptz not null default now(),
  constraint stock_intraday_snapshots_date_hm_uniq unique (snapshot_date, snapshot_hm)
);

-- Composite index for fast daily time-series reads (`WHERE snapshot_date = ? ORDER BY snapshot_at ASC`)
create index if not exists idx_stock_intraday_date_at
  on public.stock_intraday_snapshots (snapshot_date, snapshot_at asc);

-- Enable Row Level Security (admin read-only from browser; service_role bypasses RLS for ingestion)
alter table public.stock_intraday_snapshots enable row level security;

drop policy if exists stock_intraday_admin_select on public.stock_intraday_snapshots;
create policy stock_intraday_admin_select
  on public.stock_intraday_snapshots
  for select
  to authenticated
  using ((select auth.jwt() ->> 'email') = 'kangsihoo0530@gmail.com');

-- Explicit least-privilege Data API grants
revoke all on table public.stock_intraday_snapshots from anon;
grant select on table public.stock_intraday_snapshots to authenticated;
grant all on table public.stock_intraday_snapshots to service_role;

-- Optional retention maintenance (run manually if you want to keep last 90 days only):
-- delete from public.stock_intraday_snapshots where snapshot_date < (current_date - interval '90 days');
