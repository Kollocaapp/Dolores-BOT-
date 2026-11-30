-- Phase 5 : agents décisionnels.
--
-- 1. Chaîne Risk → Portfolio imposée par la base : un ordre en attente ou exécuté doit
--    porter l'approbation du Risk Agent (risk_approved_at). Un veto définitif est
--    enregistré comme ordre « rejected », avec son motif.
-- 2. Messages structurés (JSON) échangés entre agents, journalisés dans agent_messages.
-- 3. Nouveau type de journal « veto » : explication en clair des refus du Risk Agent.

alter table public.orders add column risk_approved_at timestamptz;

-- Ordres antérieurs à cette phase : vérifiés par les limites codées dans le trader.
update public.orders
set risk_approved_at = coalesce(filled_at, created_at)
where status in ('pending', 'filled') and risk_approved_at is null;

alter table public.orders drop constraint orders_status_check;
alter table public.orders add constraint orders_status_check
  check (status in ('pending', 'filled', 'cancelled', 'rejected'));
alter table public.orders add constraint orders_requires_risk_approval
  check (status not in ('pending', 'filled') or risk_approved_at is not null);

alter table public.journal drop constraint journal_kind_check;
alter table public.journal add constraint journal_kind_check
  check (kind in ('decision', 'fill', 'stop', 'skip', 'pause', 'start', 'error', 'veto'));

create table public.agent_messages (
  id           bigint generated always as identity primary key,
  occurred_at  timestamptz not null default now(),
  agent        text        not null check (
    agent in ('core', 'market', 'strategy', 'risk', 'buy', 'sell', 'portfolio')
  ),
  kind         text        not null,
  portfolio_id text        references public.portfolios (id),
  pair         text,
  payload      jsonb       not null default '{}'::jsonb
);

create index agent_messages_occurred_at_idx on public.agent_messages (occurred_at desc);

alter table public.agent_messages enable row level security;

-- Mêmes droits que les autres tables du moteur (phase 3) : lecture après 2FA, aucune écriture.
revoke all on public.agent_messages from anon;
revoke insert, update, delete, truncate, references, trigger on public.agent_messages from authenticated;
grant select on public.agent_messages to authenticated;

create policy lecture_apres_2fa on public.agent_messages
  for select to authenticated
  using (public.can_read());

update public.system_info set value = '5', updated_at = now() where key = 'schema_phase';
