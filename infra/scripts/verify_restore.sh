#!/usr/bin/env bash
# Vérifie une base restaurée : migrations présentes, RLS, nombre de lignes par table.
# Si NEXUS_SOURCE_DATABASE_URL est défini, compare aussi chaque table à la source.
set -euo pipefail

: "${NEXUS_RESTORE_DATABASE_URL:?NEXUS_RESTORE_DATABASE_URL manquant}"
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
q() { psql -X -At --dbname "$1" -c "$2"; }

migrations="$(q "$NEXUS_RESTORE_DATABASE_URL" 'select count(*) from nexus_meta.applied_migrations')"
expected="$(ls "$HERE"/../../supabase/migrations/*.sql | wc -l)"
if [[ "$migrations" != "$expected" ]]; then
  echo "ERREUR : $migrations migrations restaurées sur $expected attendues" >&2; exit 1
fi
echo "migrations : $migrations/$expected"

NEXUS_DATABASE_URL="$NEXUS_RESTORE_DATABASE_URL" bash "$HERE/../../supabase/scripts/check_rls.sh"

tables="$(q "$NEXUS_RESTORE_DATABASE_URL" "select tablename from pg_tables where schemaname='public' order by 1")"
status=0
for t in $tables; do
  restored="$(q "$NEXUS_RESTORE_DATABASE_URL" "select count(*) from public.\"$t\"")"
  if [[ -n "${NEXUS_SOURCE_DATABASE_URL:-}" && "$t" != "profiles" ]]; then
    source_count="$(q "$NEXUS_SOURCE_DATABASE_URL" "select count(*) from public.\"$t\"")"
    if [[ "$restored" != "$source_count" ]]; then
      echo "ERREUR : $t : $restored lignes restaurées, $source_count à la source" >&2; status=1
    fi
  fi
  echo "  $t : $restored lignes"
done
exit $status
