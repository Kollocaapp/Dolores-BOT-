#!/usr/bin/env bash
# Échoue si une table du schéma public n'a pas la Row Level Security activée,
# ou si elle n'a aucune politique.
# Connexion : NEXUS_DATABASE_URL si défini, sinon les variables PG* standard.
set -euo pipefail

PSQL=(psql -X -q -At -v ON_ERROR_STOP=1)
if [[ -n "${NEXUS_DATABASE_URL:-}" ]]; then
  PSQL+=(--dbname "$NEXUS_DATABASE_URL")
fi

missing="$("${PSQL[@]}" <<'SQL'
select c.relname
from pg_class c
join pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'public'
  and c.relkind in ('r', 'p')
  and not c.relrowsecurity
order by 1;
SQL
)"

if [[ -n "$missing" ]]; then
  echo "ERREUR : tables sans RLS dans le schéma public :" >&2
  echo "$missing" | sed 's/^/  - /' >&2
  exit 1
fi

# Chaque table doit aussi avoir au moins une politique : l'accès est une décision explicite.
no_policy="$("${PSQL[@]}" <<'SQL'
select c.relname
from pg_class c
join pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'public'
  and c.relkind in ('r', 'p')
  and not exists (
    select 1 from pg_policies p where p.schemaname = 'public' and p.tablename = c.relname
  )
order by 1;
SQL
)"

if [[ -n "$no_policy" ]]; then
  echo "ERREUR : tables sans aucune politique RLS :" >&2
  echo "$no_policy" | sed 's/^/  - /' >&2
  exit 1
fi

count="$("${PSQL[@]}" -c "select count(*) from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'public' and c.relkind in ('r', 'p')")"
echo "RLS activée, avec au moins une politique, sur toutes les tables du schéma public ($count)."
