# Phase 1 — Données et backtest

**Date :** 30 novembre 2026 · **Statut :** validée (PR #2 fusionnée, migrations, collecte et backtest réussis sur Supabase)

## Critère de passage (cahier, section 14)

| Critère | Résultat |
|---|---|
| Backtest reproductible (même résultat sur même snapshot) | Validé sur données réelles : deux exécutions sur 2 160 bougies BTC/EUR donnent le même `result_hash`. Testé aussi en automatique (données synthétiques et aller-retour par la base). |
| Comparaison avec buy & hold | Validée, plus une référence aléatoire sur 100 graines. |

À confirmer sur Supabase après fusion : migration appliquée, puis workflows « Collecte » et « Backtest ».

## Ce qui a été livré

| Élément | Emplacement |
|---|---|
| Clients Coinbase, Kraken, CoinGecko (lecture seule, sans clé) | `engine/src/nexus_engine/market/sources.py` |
| Contrôle de qualité | `engine/src/nexus_engine/market/quality.py` |
| Collecte à chaque itération et chargement d'historique | `engine/src/nexus_engine/market/collector.py` |
| Accès base (bougies, anomalies, backtests) | `engine/src/nexus_engine/repository.py` |
| Simulation, stratégies, rapport | `engine/src/nexus_engine/backtest/` |
| Tables `candles`, `data_quality_events`, `backtest_runs` (RLS) | `supabase/migrations/20261130200000_market_data.sql` |
| Commandes `run`, `backfill`, `backtest` | `nexus-engine` |
| Collecte horaire vers Supabase | `.github/workflows/collect.yml` |
| Backtest à la demande vers Supabase, rapport lisible | `.github/workflows/backtest.yml` |

## Sources de données : adaptation du cahier

Vérification des API réelles avant développement :

| Source | Constat | Rôle retenu |
|---|---|---|
| Coinbase | Bougies 1 min à 1 jour, historique long, 300 par requête | **Source principale** des bougies |
| Kraken | Bougies, mais seulement les 720 plus récentes | Secours et contrôle croisé |
| CoinGecko | Prix agrégé, sans bougies d'une minute avec volume sur l'offre gratuite | **Prix de référence** du contrôle croisé |

Le cahier V1.1 est mis à jour en conséquence (section 0, ligne 14 ; section 5 ; décisions D4 et D7).

## Règles appliquées

- **Bougies terminées uniquement :** une bougie en cours n'est jamais stockée.
- **Aucune donnée douteuse :** prix incohérents, heure non alignée, doublons ou saut de plus de 20 % entre deux clôtures sont rejetés et tracés dans `data_quality_events`. Les mêmes règles sont aussi imposées par la base.
- **Idempotence :** relancer une collecte ou un historique n'ajoute aucun doublon (clé primaire et `on conflict do nothing`).
- **Contrôle croisé :** écart de plus de 1 % entre Coinbase et Kraken, ou avec CoinGecko, enregistré comme anomalie.
- **Fraîcheur :** règle des 60 secondes codée (`is_fresh`) pour les décisions des phases suivantes ; une source en retard de plus de 2 intervalles est signalée.
- **Pas de biais d'anticipation :** signal à la clôture d'une bougie, exécution à l'ouverture de la suivante. Un test vérifie que modifier le futur ne change aucun signal passé.
- **Frais et glissement** sur chaque ordre, **20 %** du capital par position, **stop-loss 5 %** (sortie à l'ouverture si le marché ouvre déjà en dessous).
- **Calculs exacts :** `Decimal` dans un contexte fixe, aucun flottant dans les montants. Les données reçues en JSON sont lues directement en `Decimal`.

## Premier résultat réel (BTC/EUR, 1 h, 1er sept. → 30 nov. 2026)

Croisement de moyennes mobiles 20/50, paramètres du cahier (1 000 €, frais 0,6 %, glissement 0,1 %, 20 % par position, stop-loss 5 %).

| | Stratégie | Buy & hold | Aléatoire (médiane, 100 graines) |
|---|---|---|---|
| Rendement | −8,04 % | −21,21 % | −6,16 % |
| Perte maximale | 8,43 % | 34,29 % | — |
| Opérations | 25 | 1 | — |
| Frais payés | 57,95 € | 10,76 € | — |

**Lecture honnête :** sur une période baissière, la stratégie perd moins que le buy & hold, surtout parce qu'elle n'engage que 20 % du capital. Elle fait **moins bien que la médiane aléatoire** : elle ne bat le hasard que dans 17 cas sur 100. Les frais (58 € sur 25 allers-retours) pèsent lourd. Rien ne justifie d'aller plus loin avec cette stratégie en l'état. Ce n'est qu'un point de départ pour valider la chaîne.

Mise en garde : 90 jours d'une seule paire ne suffisent pas à juger une stratégie. Les réglages ne seront ajustés que sur une période distincte de celle utilisée pour l'évaluation, pour éviter le surapprentissage (cahier, section 16).

## Vérifications effectuées

| Vérification | Résultat |
|---|---|
| `ruff check`, `ruff format --check` | OK |
| `pytest` | 112 réussis, dont 11 sur une vraie base |
| Migrations appliquées deux fois | 2 puis 0 : idempotent |
| Contrôle RLS | 4 tables, toutes protégées |
| Collecte réelle (Coinbase, Kraken, CoinGecko) | 9 bougies par série, aucune anomalie, écart entre sources d'environ 0,02 % |
| Historique réel 90 jours | 2 160 bougies en 3 s ; relance : 0 ajoutée |
| Backtest réel exécuté deux fois | `result_hash` identiques |
| Image Docker | Garde-fou OK (code 2), collecte réelle depuis le conteneur OK |

## Choix effectués

- **Stratégie de référence (D4) :** croisement de moyennes 20/50 sur bougies d'une heure. Classique, lisible, sans optimisation. Modifiable via `--fast` et `--slow`.
- **Référence aléatoire équitable :** même taille de position, mêmes frais, même stop-loss, et même fréquence d'entrée moyenne que la stratégie testée.
- **Buy & hold à 100 % du capital**, conforme à la définition usuelle ; le rapport rappelle la différence d'exposition.
- **Collecte horaire par GitHub Actions** en attendant le serveur permanent (phase 8). Gratuite sur le quota du plan gratuit (environ 1 min par passage). Elle ne fait pas le contrôle croisé Kraken/CoinGecko, réservé à la boucle du moteur.
- **Journal HTTP réduit aux avertissements**, pour ne pas noyer les journaux du moteur.

## Points d'attention

- **Volume de données :** environ 5 800 bougies d'une minute par jour pour 2 paires et 2 sources dans la boucle du moteur. Taille à surveiller face au quota gratuit de Supabase.
- **Quotas des API publiques :** à surveiller. Une clé démo CoinGecko gratuite peut être ajoutée (`NEXUS_COINGECKO_API_KEY`), elle reste facultative.

## Reste à faire de ton côté

1. Fusionner la pull request de la phase 1.
2. Lancer **Actions → Supabase (migrations et RLS)** pour créer les nouvelles tables.
3. Lancer **Actions → Collecte des cours (Supabase)** une fois à la main, puis elle tournera toutes les heures.
4. Lancer **Actions → Backtest (Supabase)** et lire le rapport dans le résumé du workflow.

## Suite

Phase 2 — Simulation : deux portefeuilles fictifs, frais, glissement, journal, boucle de 60 secondes, idempotence des ordres. Critère : 7 jours sans erreur. Elle nécessitera une machine allumée en continu.
