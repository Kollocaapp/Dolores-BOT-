# Base de données (`/supabase`)

Schéma PostgreSQL du projet, compatible Supabase.

- `migrations/` : fichiers SQL nommés `AAAAMMJJHHMMSS_description.sql`, appliqués dans l'ordre. **Ne jamais modifier une migration appliquée** : créer une nouvelle migration.
- `scripts/apply_migrations.sh` : applique les migrations non encore passées, chacune dans une transaction. Les migrations appliquées sont suivies dans `nexus_meta.applied_migrations` avec leur empreinte SHA-256 ; une migration modifiée après coup fait échouer le script.
- `scripts/check_rls.sh` : échoue si une table du schéma `public` n'a pas la RLS activée.

Connexion : variable `NEXUS_DATABASE_URL`, ou variables standard `PGHOST`, `PGUSER`, `PGPASSWORD`, `PGDATABASE`.

```bash
NEXUS_DATABASE_URL=postgresql://nexus:changeme@localhost:5432/nexus \
  supabase/scripts/apply_migrations.sh && supabase/scripts/check_rls.sh
```

Le schéma `nexus_meta` n'est pas exposé par l'API Supabase (seul `public` l'est par défaut).
