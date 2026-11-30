-- Phase 1 : données de marché, anomalies de qualité, résultats de backtest.
-- RLS activée sans politique : seul le moteur (propriétaire des tables) y accède.

-- Bougies terminées, une ligne par source, paire, intervalle et heure d'ouverture.
-- La clé primaire rend l'insertion idempotente (on conflict do nothing).
create table public.candles (
  source     text        not null check (source in ('coinbase', 'kraken')),
  pair       text        not null check (pair ~ '^[A-Z]{2,10}/[A-Z]{2,10}$'),
  interval_s integer     not null check (interval_s > 0),
  open_time  timestamptz not null,
  open       numeric     not null,
  high       numeric     not null,
  low        numeric     not null,
  close      numeric     not null,
  volume     numeric     not null check (volume >= 0),
  fetched_at timestamptz not null default now(),
  primary key (source, pair, interval_s, open_time),
  -- Mêmes règles que le contrôle de qualité du moteur, appliquées aussi par la base.
  constraint candles_prices_coherent check (
    low > 0
    and high >= greatest(open, close)
    and low <= least(open, close)
  ),
  constraint candles_time_aligned check (
    extract(epoch from open_time)::bigint % interval_s = 0
  )
);

alter table public.candles enable row level security;

-- Anomalies détectées : jamais corrigées en silence, toujours tracées.
create table public.data_quality_events (
  id          bigint generated always as identity primary key,
  occurred_at timestamptz not null default now(),
  source      text,
  pair        text,
  kind        text        not null check (
    kind in ('invalid_candle', 'outlier', 'gap', 'stale', 'price_deviation', 'source_error')
  ),
  detail      jsonb       not null default '{}'::jsonb
);

create index data_quality_events_occurred_at_idx
  on public.data_quality_events (occurred_at desc);

alter table public.data_quality_events enable row level security;

-- Résultats de backtest. data_hash identifie les données, result_hash le résultat :
-- même data_hash et mêmes paramètres doivent donner le même result_hash.
create table public.backtest_runs (
  id           bigint generated always as identity primary key,
  created_at   timestamptz not null default now(),
  strategy     text        not null,
  pair         text        not null,
  source       text        not null,
  interval_s   integer     not null check (interval_s > 0),
  period_start timestamptz not null,
  period_end   timestamptz not null check (period_end > period_start),
  candle_count integer     not null check (candle_count > 0),
  params       jsonb       not null,
  data_hash    text        not null,
  result       jsonb       not null,
  result_hash  text        not null
);

create index backtest_runs_lookup_idx
  on public.backtest_runs (strategy, pair, data_hash);

alter table public.backtest_runs enable row level security;

update public.system_info set value = '1', updated_at = now() where key = 'schema_phase';
