-- Défense en profondeur : un compte nouvellement créé n'a AUCUN droit tant qu'un admin ne
-- lui a attribué un rôle. Jusqu'ici, un nouveau compte recevait le rôle « readonly », qui
-- peut tout lire : avec les inscriptions publiques ouvertes, n'importe qui pouvait lire les
-- données après avoir activé sa propre 2FA.

alter table public.profiles drop constraint profiles_role_check;
alter table public.profiles add constraint profiles_role_check
  check (role in ('admin', 'user', 'readonly', 'pending'));
alter table public.profiles alter column role set default 'pending';

create or replace function public.handle_new_user() returns trigger
language plpgsql security definer
set search_path = ''
as $$
begin
  insert into public.profiles (user_id, role) values (new.id, 'pending')
  on conflict (user_id) do nothing;
  return new;
end;
$$;

-- Lecture réservée aux rôles attribués : « pending » ne lit rien, pas même son profil.
create or replace function public.can_read() returns boolean
language sql stable
set search_path = ''
as $$
  select public.mfa_verified() and public.app_role() in ('admin', 'user', 'readonly')
$$;

-- Les commandes exigent déjà admin ou user ; « pending » est donc refusé aussi.

update public.system_info set value = '7', updated_at = now() where key = 'schema_phase';
