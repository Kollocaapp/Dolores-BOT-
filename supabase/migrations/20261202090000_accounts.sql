-- Phase 3 : comptes, rôles, 2FA imposée par la base, règles d'accès (RLS).
--
-- Principe : un utilisateur connecté ne lit les données que si
--   1. il a un profil (créé automatiquement, rôle « readonly » par défaut) ;
--   2. sa session a validé la 2FA (niveau d'authentification « aal2 » dans le jeton).
-- Aucun utilisateur ne peut écrire dans les tables du moteur : seul le moteur écrit.
-- Le rôle anon (visiteur non connecté) n'a aucun accès.

-- --- Profils et rôles --------------------------------------------------------------------

create table public.profiles (
  user_id      uuid primary key references auth.users (id) on delete cascade,
  role         text        not null default 'readonly'
                 check (role in ('admin', 'user', 'readonly')),
  portfolio_id text        unique references public.portfolios (id),
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);

alter table public.profiles enable row level security;

-- Historique des actions sensibles (changement de rôle ou de portefeuille).
create table public.audit_log (
  id          bigint generated always as identity primary key,
  occurred_at timestamptz not null default now(),
  actor       uuid,
  action      text        not null,
  target      uuid,
  detail      jsonb       not null default '{}'::jsonb
);

create index audit_log_occurred_at_idx on public.audit_log (occurred_at desc);

alter table public.audit_log enable row level security;

-- --- Fonctions d'accès -------------------------------------------------------------------

-- 2FA validée pendant cette session (Supabase place « aal2 » dans le jeton).
create or replace function public.mfa_verified() returns boolean
language sql stable
set search_path = ''
as $$
  select coalesce(auth.jwt() ->> 'aal', '') = 'aal2'
$$;

-- Rôle de l'utilisateur connecté. « security definer » : lit profiles sans repasser par
-- sa propre RLS (évite une récursion), et ne renvoie que le rôle de auth.uid().
create or replace function public.app_role() returns text
language sql stable security definer
set search_path = ''
as $$
  select role from public.profiles where user_id = auth.uid()
$$;

create or replace function public.can_read() returns boolean
language sql stable
set search_path = ''
as $$
  select public.mfa_verified() and public.app_role() is not null
$$;

create or replace function public.is_admin() returns boolean
language sql stable
set search_path = ''
as $$
  select public.mfa_verified() and public.app_role() = 'admin'
$$;

revoke all on function public.app_role() from public, anon;
grant execute on function public.app_role() to authenticated;

-- --- Création automatique du profil -------------------------------------------------------

create or replace function public.handle_new_user() returns trigger
language plpgsql security definer
set search_path = ''
as $$
begin
  insert into public.profiles (user_id) values (new.id) on conflict (user_id) do nothing;
  return new;
end;
$$;

revoke all on function public.handle_new_user() from public, anon, authenticated;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- Comptes créés avant cette migration : ils reçoivent aussi un profil « readonly ».
insert into public.profiles (user_id)
select id from auth.users
on conflict (user_id) do nothing;

-- --- Audit des changements de profil -----------------------------------------------------

create or replace function public.audit_profile_change() returns trigger
language plpgsql security definer
set search_path = ''
as $$
begin
  if new.role is distinct from old.role or new.portfolio_id is distinct from old.portfolio_id then
    insert into public.audit_log (actor, action, target, detail)
    values (
      auth.uid(),
      'profile_update',
      new.user_id,
      jsonb_build_object(
        'role', jsonb_build_array(old.role, new.role),
        'portfolio_id', jsonb_build_array(old.portfolio_id, new.portfolio_id)
      )
    );
  end if;
  new.updated_at := now();
  return new;
end;
$$;

revoke all on function public.audit_profile_change() from public, anon, authenticated;

create trigger profiles_audit
  before update on public.profiles
  for each row execute function public.audit_profile_change();

-- --- Droits : rien pour anon, lecture seule pour authenticated ---------------------------

do $$
declare
  t text;
  tables text[] := array[
    'system_info', 'candles', 'data_quality_events', 'backtest_runs',
    'portfolios', 'positions', 'orders', 'journal', 'equity_snapshots', 'heartbeats',
    'profiles', 'audit_log'
  ];
begin
  foreach t in array tables loop
    -- TRUNCATE contourne la RLS : il est retiré explicitement, comme toute écriture.
    execute format('revoke all on public.%I from anon', t);
    execute format(
      'revoke insert, update, delete, truncate, references, trigger on public.%I from authenticated',
      t
    );
    execute format('grant select on public.%I to authenticated', t);
  end loop;
end
$$;

-- Seuls le rôle et le portefeuille d'un profil sont modifiables, et par un admin (politique).
grant update (role, portfolio_id) on public.profiles to authenticated;

-- --- Politiques ---------------------------------------------------------------------------

do $$
declare
  t text;
  tables text[] := array[
    'system_info', 'candles', 'data_quality_events', 'backtest_runs',
    'portfolios', 'positions', 'orders', 'journal', 'equity_snapshots', 'heartbeats'
  ];
begin
  foreach t in array tables loop
    execute format(
      'create policy lecture_apres_2fa on public.%I for select to authenticated '
      'using (public.can_read())',
      t
    );
  end loop;
end
$$;

-- Chacun voit son profil ; l'admin les voit tous.
create policy profil_lecture on public.profiles
  for select to authenticated
  using (public.can_read() and (user_id = auth.uid() or public.is_admin()));

-- Seul un admin (2FA validée) change un rôle ou un portefeuille.
create policy profil_modification_admin on public.profiles
  for update to authenticated
  using (public.is_admin())
  with check (public.is_admin());

create policy audit_lecture_admin on public.audit_log
  for select to authenticated
  using (public.is_admin());

update public.system_info set value = '3', updated_at = now() where key = 'schema_phase';
