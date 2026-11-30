-- Phase 6 : surveillance, commandes du moteur, alertes.
--
-- commands : le panel demande une action (pause, reprise, arrêt d'urgence) ; le moteur
--   la lit toutes les 5 secondes et l'applique. La base décide qui peut demander quoi :
--   - admin (2FA) : toutes les commandes ;
--   - user (2FA)  : arrêt d'urgence, pause et reprise de SON portefeuille ;
--   - readonly    : rien.
-- alerts : alertes de surveillance (pauses, arrêts, sécurité), affichées dans le panel.

create table public.commands (
  id           bigint generated always as identity primary key,
  created_at   timestamptz not null default now(),
  created_by   uuid        default auth.uid(),
  command      text        not null check (command in (
    'pause_engine', 'resume_engine', 'emergency_stop', 'pause_portfolio', 'resume_portfolio'
  )),
  portfolio_id text        references public.portfolios (id),
  status       text        not null default 'pending'
                 check (status in ('pending', 'done', 'rejected')),
  processed_at timestamptz,
  result       text,
  constraint commands_portfolio_scope check (
    (command in ('pause_portfolio', 'resume_portfolio')) = (portfolio_id is not null)
  )
);

create index commands_pending_idx on public.commands (created_at) where status = 'pending';

create table public.alerts (
  id          bigint generated always as identity primary key,
  occurred_at timestamptz not null default now(),
  level       text        not null check (level in ('info', 'warning', 'critical')),
  source      text        not null check (
    source in ('system', 'security', 'risk', 'control', 'watchdog')
  ),
  message     text        not null,
  notified    boolean     not null default false
);

create index alerts_occurred_at_idx on public.alerts (occurred_at desc);

alter table public.commands enable row level security;
alter table public.alerts   enable row level security;

-- Portefeuille de l'utilisateur connecté (lecture hors RLS, limitée à auth.uid()).
create or replace function public.own_portfolio() returns text
language sql stable security definer
set search_path = ''
as $$
  select portfolio_id from public.profiles where user_id = auth.uid()
$$;

revoke all on function public.own_portfolio() from public, anon;
grant execute on function public.own_portfolio() to authenticated;

-- Droits : aucune écriture sauf l'insertion d'une commande, et seulement deux colonnes.
revoke all on public.commands from anon;
revoke all on public.alerts from anon;
revoke insert, update, delete, truncate, references, trigger on public.commands from authenticated;
revoke insert, update, delete, truncate, references, trigger on public.alerts from authenticated;
grant select on public.commands, public.alerts to authenticated;
grant insert (command, portfolio_id) on public.commands to authenticated;

create policy lecture_apres_2fa on public.commands
  for select to authenticated using (public.can_read());

create policy lecture_apres_2fa on public.alerts
  for select to authenticated using (public.can_read());

create policy commande_autorisee on public.commands
  for insert to authenticated
  with check (
    public.mfa_verified()
    and created_by = auth.uid()
    and status = 'pending'
    and (
      public.app_role() = 'admin'
      or (
        public.app_role() = 'user'
        and (
          command = 'emergency_stop'
          or (
            command in ('pause_portfolio', 'resume_portfolio')
            and portfolio_id = public.own_portfolio()
          )
        )
      )
    )
  );

insert into public.system_info (key, value) values ('engine.state', 'running')
on conflict (key) do nothing;

update public.system_info set value = '6', updated_at = now() where key = 'schema_phase';
