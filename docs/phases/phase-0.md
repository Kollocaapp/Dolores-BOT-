# Phase 0 — Fondations

**Date :** 30 novembre 2026 · **Statut :** validée. PR #1 fusionnée dans `main`, workflow Supabase vert sur le projet réel.

## Critère de passage (cahier, section 14)

| Critère | Résultat |
|---|---|
| CI verte sur une pull request de test | À constater sur la pull request de cette phase |
| Base accessible | Validé sur PostgreSQL 16 local **et** sur le projet Supabase `NEXUS-BOT` (workflow « Supabase (migrations et RLS) », run 46497561577 : migrations, RLS et connexion du moteur réussies). |
| Tests passent | 28 tests, dont 3 d'intégration sur une vraie base |
| Aucun secret détecté | `gitleaks` 8.21.2 : aucun secret dans l'historique ni dans les fichiers |

## Ce qui a été livré

| Élément | Emplacement |
|---|---|
| Règles du projet pour les sessions de développement | `CLAUDE.md` |
| Exclusion des secrets, sauvegardes, caches | `.gitignore` |
| Moteur Python minimal (configuration, journaux JSON, contrôle de santé de la base, boucle) | `engine/` |
| Migrations SQL, application idempotente, contrôle RLS | `supabase/` |
| Image Docker du moteur, pile locale docker-compose | `infra/` |
| Modèles de configuration sans valeurs réelles | `engine/.env.example`, `infra/.env.example` |
| Intégration continue | `.github/workflows/ci.yml` |

## Garde-fous en place dès la phase 0

- **Simulation uniquement :** le moteur refuse de démarrer si `NEXUS_SIMULATION_ONLY` ne vaut pas exactement `true` (code de sortie 2).
- **Aucun secret dans les journaux :** l'URL de la base est exclue de l'affichage de la configuration ; une erreur de connexion n'enregistre que le type d'erreur. Testé.
- **RLS obligatoire :** `check_rls.sh` fait échouer la CI si une table du schéma `public` n'a pas la RLS.
- **Migrations immuables :** une migration modifiée après application fait échouer le script (contrôle d'empreinte SHA-256).
- **Migrations atomiques :** une migration en erreur est entièrement annulée, sans enregistrement partiel.
- **Moteur sans privilèges :** le conteneur tourne avec un utilisateur dédié (uid 10001), jamais en root.
- **Base locale non exposée :** le port PostgreSQL n'écoute que sur `127.0.0.1`.
- **Gitleaks vérifié :** version fixée et empreinte contrôlée avant exécution en CI.

## Vérifications effectuées

| Vérification | Résultat |
|---|---|
| `ruff check` et `ruff format --check` | OK |
| `pytest` sans base | 25 réussis, 3 ignorés (intégration) |
| `pytest` avec base | 28 réussis |
| Migrations appliquées deux fois | 1 puis 0 appliquée : idempotent |
| Migration modifiée après coup | Refusée (code 1) |
| Migration en erreur | Annulée entièrement, aucune trace en base |
| Table créée sans RLS | Détectée (code 1) |
| Image Docker sans configuration | Refus de démarrer (code 2) |
| Image Docker avec base | Itération réussie (code 0) |
| Pile docker-compose | Base saine, migrations et RLS OK, moteur en boucle |
| Plantage du moteur (processus tué) | Redémarrage automatique |
| Arrêt par `SIGTERM` | Arrêt propre journalisé |
| `gitleaks` (historique et fichiers) | Aucun secret |

## Choix effectués

- **Python 3.12** dans l'image Docker et en CI (compatible 3.13 en local).
- **psycopg 3** comme pilote PostgreSQL, seule dépendance d'exécution.
- **Migrations par script `psql`** plutôt que la CLI Supabase : testables sur n'importe quel PostgreSQL, sans compte. Les noms de fichiers suivent la convention Supabase pour une bascule ultérieure si besoin.
- **Suivi des migrations dans le schéma `nexus_meta`**, non exposé par l'API Supabase.
- **Table `public.system_info`** : seule table de la phase 0, elle valide la chaîne de migrations et la règle RLS.
- **`gitleaks` en binaire** plutôt que l'action GitHub officielle, qui exige une licence pour les comptes d'organisation.
- **`/web` vide** jusqu'à la phase 4.
- **Pas de contrôle de santé Docker** sur le moteur : le heartbeat en base arrive en phase 2, et le watchdog externe en phase 6.

## Lancer en local

```bash
# Moteur et tests
cd engine && pip install -e ".[dev]" && pytest

# Pile complète (base, migrations, moteur)
cd infra && cp .env.example .env    # puis changer POSTGRES_PASSWORD
docker compose up --build
```

## Reste à faire de ton côté

1. **Protéger `main`** (impossible sur un compte gratuit, voir décisions) dans les réglages du dépôt GitHub : pull request obligatoire, CI verte requise avant fusion.
2. **Trancher D4** (stratégie de référence) avant la phase 1.

## Suite

Phase 1 — Données et backtest : collecte CoinGecko, Coinbase et Kraken, stockage, contrôle qualité, backtest reproductible comparé à buy & hold et à une stratégie aléatoire.
