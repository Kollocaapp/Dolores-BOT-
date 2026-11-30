#!/usr/bin/env bash
# Échoue si une table du schéma public n'a pas la Row Level Security activée.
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

count="$("${PSQL[@]}" -c "select count(*) from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'public' and c.relkind in ('r', 'p')")"
echo "RLS activée sur toutes les tables du schéma public ($count)."
