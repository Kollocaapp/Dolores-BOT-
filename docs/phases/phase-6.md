# Phase 6 — Surveillance

**Statut :** livrée et testée (209 tests moteur, 12 tests panel).

## Critère de passage (cahier, section 14)

| Critère | Résultat |
|---|---|
| Les 5 scénarios de pause sont déclenchés en test | Validé : un test par scénario (`engine/tests/test_monitoring.py`), plus un test sans fausse alerte. |
| Arrêt d'urgence effectif en moins de 10 s | Validé en réel : **5,3 s** entre la commande `nexus-engine stop` et l'état « arrêté » du moteur, file de commandes comprise. |

## Les 5 scénarios de pause automatique

| # | Scénario | Détection | Effet |
|---|---|---|---|
| 1 | Cours incohérents | Écart de plus de 1 % entre Coinbase et Kraken (pas avec CoinGecko, trop approximatif) | Moteur en pause |
| 2 | Erreurs répétées | 5 itérations consécutives en échec | Moteur en pause |
| 3 | Perte journalière | Perte de 5 % depuis le début de la journée (Risk Agent, phase 5) | Portefeuille en pause |
| 4 | Données obsolètes | Dernière minute Coinbase de plus de 5 minutes | Moteur en pause |
| 5 | Sources indisponibles | Coinbase et Kraken en erreur pour la même paire | Moteur en pause |

Chaque pause écrit le motif dans le journal, crée une alerte et notifie (Telegram si configuré). Elle n'est signalée qu'une fois.

## États du moteur

| État | Achats | Ventes et stop-loss | Collecte | Sortie de l'état |
|---|---|---|---|---|
| En marche | oui | oui | oui | — |
| En pause | **non** | oui | oui | Relance par un admin |
| Arrêt d'urgence | **non** (achats en attente annulés) | oui | oui | Relance par un admin |

Les sorties restent actives parce qu'elles réduisent le risque. Le droit d'acheter est revérifié avant chaque achat : un arrêt d'urgence prend effet même au milieu d'une itération.

## Commandes

Le panel et le serveur écrivent dans la table `commands` ; le moteur la lit **toutes les 5 secondes**.

| Commande | Admin | Utilisateur | Lecture seule |
|---|---|---|---|
| Arrêt d'urgence | oui | oui | non |
| Pause / relance du moteur | oui | non | non |
| Pause / reprise d'un portefeuille | tous | le sien seulement | non |

Ces droits sont imposés par la base (RLS) : la 2FA est exigée, l'auteur est forcé à l'utilisateur connecté, le statut ne peut pas être falsifié.

Sur le serveur : `nexus-engine stop` (arrêt d'urgence) et `nexus-engine resume` (relance) passent par la même file.

La reprise d'un portefeuille remet à zéro la référence de la journée ; sinon, la perte de la veille redéclencherait aussitôt la pause.

## Agents de surveillance

- **System Agent** (`monitoring/system_agent.py`) : scénarios 1, 2, 4 et 5.
- **Security Agent** (basique, `monitoring/supervisor.py`) : alerte à chaque changement de rôle ou de portefeuille (historique d'audit de la phase 3).

## Watchdog

Workflow `.github/workflows/watchdog.yml`, toutes les 10 minutes, indépendant du serveur : sans battement de cœur depuis 10 minutes, il crée une alerte, notifie et fait échouer le job (GitHub envoie alors un e-mail). Une seule alerte par heure.

**Désactivé** tant que la variable de dépôt `NEXUS_WATCHDOG_ENABLED` ne vaut pas `true` : le moteur ne tourne encore sur aucun serveur.

## Panel

- **Arrêt d'urgence** en haut de chaque page, avec une seule confirmation.
- **État du système** : état du moteur et son motif, pause ou relance, alertes, commandes récentes avec leur résultat.
- **Portefeuilles** : pause ou reprise de chaque portefeuille.

## Base de données

Migration `supabase/migrations/20261204090000_monitoring.sql` : tables `commands` et `alerts`, politique d'insertion des commandes, fonction `own_portfolio()`, état initial `engine.state = running`.

## Vérifications effectuées

| Vérification | Résultat |
|---|---|
| `pytest` moteur | 209 réussis, dont 5 scénarios, commandes, notifications, watchdog, règles d'accès aux commandes |
| Panel | 12 tests, construction OK |
| Arrêt d'urgence réel | 5,3 s ; relance réelle OK ; aucune erreur dans le journal du moteur |
| Jeton Telegram | Jamais journalisé, même en cas d'erreur réseau (test) |

## Configuration

| Variable | Rôle |
|---|---|
| `NEXUS_TELEGRAM_BOT_TOKEN`, `NEXUS_TELEGRAM_CHAT_ID` | Facultatives, ensemble. Sans elles, les alertes restent dans la base et le panel. |
| Variable de dépôt `NEXUS_WATCHDOG_ENABLED` | `true` pour activer le watchdog. |
| Secrets GitHub `NEXUS_TELEGRAM_BOT_TOKEN`, `NEXUS_TELEGRAM_CHAT_ID` | Facultatifs, pour les alertes du watchdog. |

## Choix effectués

- **Reprise manuelle pour toutes les pauses** : plus sûr qu'une reprise automatique ; les alertes préviennent.
- **Écart avec CoinGecko non bloquant** : un prix agrégé peut s'écarter légitimement ; seul un écart entre deux places de marché met en pause.
- **`nexus-engine check`** remplace `--once` dans le workflow Supabase : la vérification ne doit pas exécuter d'itération sur la base de production.
