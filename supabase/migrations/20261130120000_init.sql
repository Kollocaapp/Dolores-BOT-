-- Phase 0 : table minimale qui valide la chaîne de migrations et la règle RLS.

create table public.system_info (
  key        text primary key,
  value      text not null,
  updated_at timestamptz not null default now()
);

-- RLS obligatoire sur toutes les tables (cahier, section 10.2).
-- Aucune politique : les rôles anon et authenticated n'ont aucun accès.
alter table public.system_info enable row level security;

insert into public.system_info (key, value) values ('schema_phase', '0');
