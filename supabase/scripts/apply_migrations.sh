#!/usr/bin/env bash
# Applique les migrations de supabase/migrations dans l'ordre, une seule fois chacune.
#
# Connexion : NEXUS_DATABASE_URL si défini, sinon les variables PG* standard.
# Chaque migration s'exécute dans une transaction, avec son enregistrement.
# Une migration déjà appliquée dont le contenu a changé fait échouer le script.
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
MIGRATIONS_DIR="${MIGRATIONS_DIR:-$SCRIPT_DIR/../migrations}"

PSQL=(psql -X -q -v ON_ERROR_STOP=1)
if [[ -n "${NEXUS_DATABASE_URL:-}" ]]; then
  PSQL+=(--dbname "$NEXUS_DATABASE_URL")
fi

"${PSQL[@]}" <<'SQL'
set client_min_messages = warning;
create schema if not exists nexus_meta;
revoke all on schema nexus_meta from public;
create table if not exists nexus_meta.applied_migrations (
  version    text primary key,
  checksum   text not null,
  applied_at timestamptz not null default now()
);
SQL

shopt -s nullglob
files=("$MIGRATIONS_DIR"/*.sql)
if (( ${#files[@]} == 0 )); then
  echo "Aucune migration trouvée dans $MIGRATIONS_DIR" >&2
  exit 1
fi

applied=0
for file in "${files[@]}"; do
  version="$(basename "$file" .sql)"
  checksum="$(sha256sum "$file" | cut -d' ' -f1)"

  existing="$("${PSQL[@]}" -At -v v="$version" <<'SQL'
select checksum from nexus_meta.applied_migrations where version = :'v';
SQL
)"

  if [[ -n "$existing" ]]; then
    if [[ "$existing" != "$checksum" ]]; then
      echo "ERREUR : $version a été modifiée après application. Créez une nouvelle migration." >&2
      exit 1
    fi
    continue
  fi

  echo "Application de $version"
  {
    cat "$file"
    printf '\n'
    echo "insert into nexus_meta.applied_migrations (version, checksum) values (:'v', :'c');"
  } | "${PSQL[@]}" --single-transaction -v v="$version" -v c="$checksum" -f -
  applied=$((applied + 1))
done

echo "Migrations appliquées : $applied (total : ${#files[@]})"
