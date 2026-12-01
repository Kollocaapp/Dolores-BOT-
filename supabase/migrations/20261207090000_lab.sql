-- Laboratoire d'entraînement : évaluation continue de stratégies candidates (simulation seule).
-- 1. Nouvel agent « learning » dans les messages entre agents.
-- 2. Table lab_results : un résultat par paire et par stratégie, réécrit à chaque cycle.
-- Le laboratoire ne modifie jamais les décisions : il mesure et publie un verdict.

alter table public.agent_messages drop constraint agent_messages_agent_check;
alter table public.agent_messages add constraint agent_messages_agent_check
  check (agent in ('core', 'market', 'strategy', 'risk', 'buy', 'sell', 'portfolio', 'learning'));

create table public.lab_results (
  pair             text        not null,
  variant          text        not null,
  label            text        not null,
  family           text        not null check (family in ('sma', 'breakout', 'rsi', 'reference')),
  explanation      text        not null default '',
  params           jsonb       not null default '{}'::jsonb,
  is_champion      boolean     not null default false,
  computed_at      timestamptz not null default now(),
  window_days      integer     not null,
  in_sample_pct    numeric,   -- rendement moyen par 30 jours, période d'apprentissage
  out_of_sample_pct numeric,  -- rendement moyen par 30 jours, période jamais vue
  fold_pcts        jsonb       not null default '[]'::jsonb,
  forward_pct      numeric,   -- rendement depuis le démarrage du laboratoire
  forward_days     numeric,
  drawdown_pct     numeric,
  trades           integer     not null default 0,
  fees             numeric     not null default 0,
  win_rate_pct     numeric,
  score            numeric,
  curve            jsonb       not null default '[]'::jsonb,
  primary key (pair, variant)
);

alter table public.lab_results enable row level security;

revoke all on public.lab_results from anon;
revoke insert, update, delete, truncate, references, trigger on public.lab_results from authenticated;
grant select on public.lab_results to authenticated;

create policy lecture_apres_2fa on public.lab_results
  for select to authenticated
  using (public.can_read());

update public.system_info set value = '10', updated_at = now() where key = 'schema_phase';
