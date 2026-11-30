-- Phase 9 : abonnements aux notifications push (Web Push).
--
-- Chaque appareil abonné enregistre son point d'accès et ses clés. Chacun ne voit et ne
-- supprime que SES abonnements ; le moteur (propriétaire des tables) les lit tous pour
-- envoyer les alertes. Un compte « pending » ne peut pas s'abonner.

create table public.push_subscriptions (
  id         bigint generated always as identity primary key,
  created_at timestamptz not null default now(),
  user_id    uuid        not null default auth.uid() references auth.users (id) on delete cascade,
  endpoint   text        not null unique check (endpoint like 'https://%' and length(endpoint) < 2048),
  p256dh     text        not null check (length(p256dh) between 20 and 200),
  auth       text        not null check (length(auth) between 10 and 100),
  user_agent text        check (length(user_agent) < 300)
);

create index push_subscriptions_user_idx on public.push_subscriptions (user_id);

alter table public.push_subscriptions enable row level security;

revoke all on public.push_subscriptions from anon;
revoke update, truncate, references, trigger on public.push_subscriptions from authenticated;
grant select, delete on public.push_subscriptions to authenticated;
grant insert (endpoint, p256dh, auth, user_agent) on public.push_subscriptions to authenticated;

create policy lecture_de_mes_abonnements on public.push_subscriptions
  for select to authenticated
  using (public.can_read() and user_id = auth.uid());

create policy abonnement_autorise on public.push_subscriptions
  for insert to authenticated
  with check (public.mfa_verified() and public.can_read() and user_id = auth.uid());

create policy suppression_de_mes_abonnements on public.push_subscriptions
  for delete to authenticated
  using (public.mfa_verified() and user_id = auth.uid());

update public.system_info set value = '9', updated_at = now() where key = 'schema_phase';
