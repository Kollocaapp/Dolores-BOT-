#!/usr/bin/env bash
# Sauvegarde chiffrée de la base (schémas public et nexus_meta).
#
# Usage : NEXUS_DATABASE_URL=... NEXUS_BACKUP_PASSPHRASE=... backup.sh [fichier_sortie]
# Sortie : dump pg_dump (format custom), chiffré AES-256 (openssl, PBKDF2), jamais en clair
# sur le disque. Les mots de passe des comptes (schéma auth) ne sont jamais exportés ; les
# rôles de la table profiles non plus : ils se rattribuent par SQL (docs/phases/phase-3.md).
set -euo pipefail

: "${NEXUS_DATABASE_URL:?NEXUS_DATABASE_URL manquant}"
: "${NEXUS_BACKUP_PASSPHRASE:?NEXUS_BACKUP_PASSPHRASE manquant}"
OUT="${1:-nexus-$(date -u +%Y%m%dT%H%M%SZ).dump.enc}"

umask 077
pg_dump --dbname "$NEXUS_DATABASE_URL" --format=custom --no-owner --no-privileges \
  --schema=public --schema=nexus_meta \
  --exclude-table-data=public.profiles \
  | openssl enc -aes-256-cbc -pbkdf2 -iter 600000 -salt -pass env:NEXUS_BACKUP_PASSPHRASE \
  > "$OUT"

# Une sauvegarde vide ou tronquée ne doit jamais passer pour valide.
size="$(wc -c < "$OUT")"
if (( size < 1024 )); then
  echo "ERREUR : sauvegarde suspecte ($size octets)" >&2
  rm -f "$OUT"
  exit 1
fi
echo "$OUT ($size octets)"
