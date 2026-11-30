#!/usr/bin/env bash
# Restaure une sauvegarde chiffrée dans une base CIBLE VIDE.
#
# Usage : NEXUS_RESTORE_DATABASE_URL=... NEXUS_BACKUP_PASSPHRASE=... restore.sh fichier.dump.enc
# Refuse de restaurer dans une base qui contient déjà des tables du projet : une restauration
# ne doit jamais écraser des données par erreur.
set -euo pipefail

: "${NEXUS_RESTORE_DATABASE_URL:?NEXUS_RESTORE_DATABASE_URL manquant}"
: "${NEXUS_BACKUP_PASSPHRASE:?NEXUS_BACKUP_PASSPHRASE manquant}"
FILE="${1:?usage : restore.sh fichier.dump.enc}"

existing="$(psql -X -At --dbname "$NEXUS_RESTORE_DATABASE_URL" -c \
  "select count(*) from information_schema.tables where table_schema in ('public','nexus_meta')")"
if [[ "$existing" != "0" ]]; then
  echo "ERREUR : la base cible n'est pas vide ($existing tables). Restauration refusée." >&2
  exit 1
fi

# Le dump est rejoué en SQL, dans UNE transaction, sans la ligne « transaction_timeout » :
# un dump fait par un PostgreSQL récent (17+) se restaure ainsi sur un serveur plus ancien.
openssl enc -d -aes-256-cbc -pbkdf2 -iter 600000 -pass env:NEXUS_BACKUP_PASSPHRASE < "$FILE" \
  | pg_restore --no-owner --no-privileges --clean --if-exists -f - \
  | sed '/^SET transaction_timeout/d' \
  | psql -X -q -v ON_ERROR_STOP=1 --single-transaction --dbname "$NEXUS_RESTORE_DATABASE_URL" -o /dev/null
echo "restauration terminée"
