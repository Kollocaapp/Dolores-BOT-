# Base de données (`/supabase`)

Schéma PostgreSQL du projet, compatible Supabase.

- `migrations/` : fichiers SQL nommés `AAAAMMJJHHMMSS_description.sql`, appliqués dans l'ordre. **Ne jamais modifier une migration appliquée** : créer une nouvelle migration.
- `scripts/apply_migrations.sh` : applique les migrations non encore passées, chacune dans une transaction. Les migrations appliquées sont suivies dans `nexus_meta.applied_migrations` avec leur empreinte SHA-256 ; une migration modifiée après coup fait échouer le script.
- `scripts/check_rls.sh` : échoue si une table du schéma `public` n'a pas la RLS activée, ou n'a aucune politique.
- `tests/supabase_shim.sql` : simule les rôles (`anon`, `authenticated`) et le schéma `auth` de Supabase sur un PostgreSQL local. **Local et CI uniquement**, jamais sur le vrai projet.

Connexion : variable `NEXUS_DATABASE_URL`, ou variables standard `PGHOST`, `PGUSER`, `PGPASSWORD`, `PGDATABASE`.

```bash
export NEXUS_DATABASE_URL=postgresql://nexus:changeme@localhost:5432/nexus
psql "$NEXUS_DATABASE_URL" -f supabase/tests/supabase_shim.sql   # base locale seulement
supabase/scripts/apply_migrations.sh && supabase/scripts/check_rls.sh
```

Le schéma `nexus_meta` n'est pas exposé par l'API Supabase (seul `public` l'est par défaut).
