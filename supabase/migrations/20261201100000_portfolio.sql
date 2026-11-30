-- Phase 2 : portefeuilles fictifs, ordres simulés, positions, journal, instantanés
-- d'équité et battement de cœur du moteur. RLS activée sans politique : seul le moteur
-- (propriétaire des tables) y accède.

create table public.portfolios (
  id               text primary key check (id ~ '^[a-z0-9-]{3,40}$'),
  initial_capital  numeric     not null check (initial_capital > 0),
  cash             numeric     not null check (cash >= 0),
  paused           boolean     not null default false,
  pause_reason     text,
  day_start_date   date,
  day_start_equity numeric     check (day_start_equity is null or day_start_equity > 0),
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);

create table public.positions (
  id           bigint generated always as identity primary key,
  portfolio_id text        not null references public.portfolios (id),
  pair         text        not null check (pair ~ '^[A-Z]{2,10}/[A-Z]{2,10}$'),
  status       text        not null check (status in ('open', 'closed')),
  quantity     numeric     not null check (quantity > 0),
  entry_price  numeric     not null check (entry_price > 0),
  cost         numeric     not null check (cost > 0),
  entry_fee    numeric     not null check (entry_fee >= 0),
  stop_price   numeric     not null check (stop_price > 0),
  opened_at    timestamptz not null,
  exit_price   numeric,
  exit_fee     numeric,
  exit_reason  text        check (exit_reason in ('signal', 'stop_loss')),
  closed_at    timestamptz,
  pnl          numeric,
  -- Le stop-loss est obligatoire et toujours sous le prix d'entrée.
  constraint positions_stop_below_entry check (stop_price < entry_price),
  constraint positions_closed_fields check (
    status = 'open'
    or (exit_price is not null and exit_fee is not null and exit_reason is not null
        and closed_at is not null and pnl is not null)
  )
);

-- Une seule position ouverte par portefeuille et par paire.
create unique index positions_one_open_per_pair
  on public.positions (portfolio_id, pair) where status = 'open';

create table public.orders (
  order_key    text primary key,
  portfolio_id text        not null references public.portfolios (id),
  pair         text        not null check (pair ~ '^[A-Z]{2,10}/[A-Z]{2,10}$'),
  side         text        not null check (side in ('buy', 'sell')),
  decided_at   timestamptz not null,
  execute_at   timestamptz not null,
  status       text        not null check (status in ('pending', 'filled', 'cancelled')),
  reason       text        not null,
  position_id  bigint      references public.positions (id),
  quantity     numeric,
  fill_price   numeric,
  fee          numeric,
  filled_at    timestamptz,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  constraint orders_execute_after_decision check (execute_at > decided_at),
  constraint orders_filled_fields check (
    status <> 'filled'
    or (position_id is not null and quantity is not null and fill_price is not null
        and fee is not null and filled_at is not null)
  )
);

create index orders_pending_idx on public.orders (portfolio_id, pair) where status = 'pending';

create table public.equity_snapshots (
  id           bigint generated always as identity primary key,
  portfolio_id text        not null references public.portfolios (id),
  at           timestamptz not null,
  cash         numeric     not null,
  equity       numeric     not null
);

create index equity_snapshots_lookup_idx on public.equity_snapshots (portfolio_id, at desc);

create table public.journal (
  id           bigint generated always as identity primary key,
  occurred_at  timestamptz not null default now(),
  portfolio_id text        references public.portfolios (id),
  pair         text,
  kind         text        not null check (
    kind in ('decision', 'fill', 'stop', 'skip', 'pause', 'start', 'error')
  ),
  message      text        not null,
  detail       jsonb       not null default '{}'::jsonb
);

create index journal_occurred_at_idx on public.journal (occurred_at desc);

-- Battement de cœur : prouve que le moteur tourne (cahier, section 11).
create table public.heartbeats (
  engine_id   text primary key,
  last_seen   timestamptz not null,
  iterations  bigint      not null default 0,
  last_status text        not null,
  last_error  text
);

alter table public.portfolios        enable row level security;
alter table public.positions         enable row level security;
alter table public.orders            enable row level security;
alter table public.equity_snapshots  enable row level security;
alter table public.journal           enable row level security;
alter table public.heartbeats        enable row level security;

update public.system_info set value = '2', updated_at = now() where key = 'schema_phase';
