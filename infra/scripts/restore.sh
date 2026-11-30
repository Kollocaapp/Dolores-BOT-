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

openssl enc -d -aes-256-cbc -pbkdf2 -iter 600000 -pass env:NEXUS_BACKUP_PASSPHRASE < "$FILE" \
  | pg_restore --dbname "$NEXUS_RESTORE_DATABASE_URL" --no-owner --no-privileges --exit-on-error --clean --if-exists
echo "restauration terminée"
