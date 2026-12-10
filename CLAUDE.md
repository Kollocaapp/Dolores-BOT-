# NEXUS — règles du projet

Robot d'analyse du marché crypto, **simulation uniquement**. Dépôt `Dolores-BOT-`, nom provisoire NEXUS.

**Source de vérité :** `docs/NEXUS_cahier_des_charges_V1.1.md`. Le lire avant toute phase.
**Journal par phase :** `docs/phases/`.

## Règles absolues

1. **Simulation uniquement.** Aucune clé d'API avec droit de trading, aucun ordre réel. Le moteur refuse de démarrer si `NEXUS_SIMULATION_ONLY` n'est pas `true`.
2. **Aucun ordre hors chaîne.** Tout ordre simulé passe par le Risk Agent, puis le Portfolio Agent (`engine/src/nexus_engine/agents/`). Le Portfolio Agent exige une approbation scellée du Risk Agent, et la base refuse un ordre en attente ou exécuté sans `risk_approved_at`. Une IA ne produit que des signaux.
3. **Aucun secret dans le dépôt.** Variables d'environnement, GitHub Secrets, ou `.env` non versionné. `gitleaks` tourne en CI.
4. **RLS sur toutes les tables** du schéma `public`, avec au moins une politique. La CI échoue sinon (`supabase/scripts/check_rls.sh`). Toute lecture utilisateur exige la 2FA (`aal2`) et un profil ; aucun utilisateur n'écrit dans les tables du moteur.
5. **Idempotence.** Chaque ordre simulé a une clé unique enforcée par la base.
6. **Données fraîches.** Une donnée de plus de 60 secondes n'est jamais utilisée pour une décision. Exécution simulée au prix de la bougie suivante.
7. **Le moteur n'accepte aucune connexion entrante.** Il écrit son état dans la base et lit la table `commands`.

## Ordre des phases

0 Fondations · 1 Données et backtest · 2 Simulation · 3 Comptes et 2FA · 4 Panel (local) · 5 Agents décisionnels · 6 Surveillance · 7 Sécurité et sauvegardes · 8 Production · 9 PWA · 10 IA locale (optionnelle) · 11 Validation.

Une phase ne démarre qu'après validation du critère de passage de la précédente (cahier, section 14), sauf décision explicite d'Andreas, consignée dans le journal de la phase. Ne pas écrire de code d'une phase future.

## Structure

```
/engine     Moteur Python (package nexus_engine : market/, backtest/, lab/, portfolio/, agents/, repository.py)
/supabase   Migrations SQL, scripts d'application et de contrôle RLS
/infra      Dockerfile, docker-compose local
/web        Panel Next.js, PWA (lecture seule, 2FA obligatoire, clé publique uniquement)
/docs       Cahier des charges, journal par phase
```

## Commandes

```bash
# Moteur
cd engine && pip install -e ".[dev]"
ruff check . && ruff format --check . && pytest

# Données, portefeuilles et backtest (NEXUS_DATABASE_URL requis)
nexus-engine --once                                   # une itération : santé, collecte, portefeuilles
nexus-engine backfill --pair BTC/EUR --interval 3600 --days 90
nexus-engine backtest --pair BTC/EUR --interval 3600 --days 90
nexus-engine check                                    # configuration et base, rien d'autre
nexus-engine stop | resume                            # arrêt d'urgence / relance (file commands)
nexus-engine lab                                      # un cycle du laboratoire (simulation, ne change aucune décision)
nexus-engine watchdog                                 # alerte si silence > 10 min
nexus-engine vapid                                    # paire de clés des notifications push
nexus-engine report --days 30                         # rapport de validation de la V1

# Base locale (variables PG* ou DATABASE_URL) : shim Supabase d'abord, jamais sur le vrai projet
psql "$NEXUS_DATABASE_URL" -f supabase/tests/supabase_shim.sql
supabase/scripts/apply_migrations.sh
supabase/scripts/check_rls.sh

# Sauvegarde et restauration (jamais sur le vrai projet sans passer par les workflows)
infra/scripts/backup.sh | restore.sh | verify_restore.sh

# Serveur : infra/server/setup.sh (une fois), puis le workflow « Déploiement du moteur »

# Panel
cd web && npm ci && npm test && npm run build

# Pile complète
cd infra && cp .env.example .env && docker compose up --build
```

## Simulation

- Décisions sur les heures terminées, exécution à l'ouverture de l'heure suivante.
- Une pause (perte journalière) bloque les achats ; les ventes et stops restent actifs.
- Chaque action (ordre, position, solde, journal) est une transaction unique : tout ou rien.
- Moteur en pause ou arrêté (`system_info.engine.state`) : plus aucun achat ; ventes et stop-loss maintenus. Relance par un admin uniquement, sauf pause « données » (sources indisponibles, bougies obsolètes) : le superviseur la lève après 5 cycles sains, au plus 3 fois par 24 h. Une pause pour écart de prix, erreurs répétées ou arrêt reste manuelle.
- Les commandes du panel passent par la table `commands`, lue toutes les 5 s ; la RLS décide qui peut demander quoi.

## Conventions

- Python 3.12+, ruff (lint et formatage), pytest.
- Migrations SQL nommées `AAAAMMJJHHMMSS_description.sql`, jamais modifiées une fois appliquées.
- Messages de commit en français, clairs et courts.
- Langue de l'interface et de la documentation : français.

## Méthode de travail (économie de contexte)

- Chercher (`grep`/`glob`) avant de lire ; lire une plage de lignes plutôt qu'un fichier entier.
- Ne pas relire un fichier après une édition réussie ; ne pas relancer un test ou un audit déjà passé sans changement.
- Regrouper les appels indépendants dans un même tour ; filtrer les sorties longues (`head`, `grep`).
- Un seul sous-agent à la fois, seulement pour sortir un gros volume de données du contexte. Jamais d'équipe d'agents lancée automatiquement.
- Les audits de sécurité déjà faits sont consignés dans `docs/phases/` : les lire, ne pas les refaire.
- Rapports courts : résultat d'abord, ce qui a été vérifié, ce qui ne l'a pas été.
- Relire le diff (`git diff`) avant tout commit ; aucune migration ni action sur Supabase de production sans demande explicite.

## Skills : usage systématique

À chaque session, avant de répondre à la première demande : charger `token-efficiency` (Skill tool), une seule fois par session.
À chaque demande, charger **le** skill qui correspond le mieux à la tâche (un seul, le plus précis ; pas de cumul), avant d'agir. Si aucun ne correspond, ne rien charger.

| Tâche | Skill |
|---|---|
| Performance React/Next.js du panel (`web/`) | `vercel-react-best-practices` |
| Revue d'interface, accessibilité, UX | `web-design-guidelines` |
| Test navigateur, Playwright | `webapp-testing` |
| Audit RGPD / ePrivacy / AI Act / accessibilité UE | `eu-web-compliance` |
| Rédaction de pages légales (brouillons à faire relire) | `legal-compliance-fr-eu` |
| Scène 3D React Three Fiber | `threejs-r3f` |
| Animation GSAP | `gsap-core`, puis `gsap-scrolltrigger`, `gsap-react`, `gsap-timeline`… seulement si le besoin le demande |
| Android / Kotlin | `wnb-viewmodel-udf`, `wnb-viewmodel-test`, `wnb-compose-ui-test`, `wnb-compose-animation` |
| Sécurité, RLS, base, architecture, revue | skills déjà présents du compte (`security-review`, `supabase`, `backend-design:*`, `engineering:*`) |

Détail, sources et licences : `docs/skills.md`. Ne jamais installer un skill sans audit préalable.
