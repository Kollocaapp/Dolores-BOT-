# Phase 2 — Simulation

**Statut :** code livré et testé en local (146 tests, dont 14 sur PostgreSQL). **Critère de passage non atteint** : le cycle de 7 jours exige un hôte allumé en continu (voir plus bas).

## Critère de passage (cahier, section 14)

| Critère | Résultat |
|---|---|
| Un cycle complet tourne **7 jours** sans erreur | **À faire.** Lancé 100 secondes en local sans erreur (8 itérations). Les 7 jours demandent un hôte permanent : ordinateur allumé ou serveur Oracle, non disponible pour l'instant. |
| 100 % des décisions journalisées | Validé par test : chaque décision, exécution, stop-loss et pause produit une ligne de journal dans la même transaction que l'écriture. |

## Ce qui a été livré

| Élément | Emplacement |
|---|---|
| Deux portefeuilles fictifs (un par utilisateur), frais, glissement, stop-loss, perte journalière | `engine/src/nexus_engine/portfolio/` |
| Calculs purs (achat, vente, stop, équité), en `Decimal` | `portfolio/ledger.py` |
| Décisions et exécutions, par heure terminée | `portfolio/trader.py` |
| Écritures atomiques (tout ou rien), idempotence | `portfolio/repository.py` |
| Agrégation minute → heure (une heure n'est complète qu'avec ses 60 minutes) | `market/aggregate.py` |
| Tables `portfolios`, `positions`, `orders`, `journal`, `equity_snapshots`, `heartbeats` (RLS) | `supabase/migrations/20261201100000_portfolio.sql` |
| Boucle : collecte, portefeuilles, battement de cœur, préchauffage au démarrage | `engine/src/nexus_engine/main.py` |

## Fonctionnement d'une itération (toutes les 60 secondes)

1. Collecte des bougies (Coinbase, Kraken) et contrôle de qualité.
2. Pour chaque portefeuille :
   1. exécution des ordres en attente à l'**ouverture de l'heure suivante** (jamais au prix qui a déclenché le signal) ;
   2. stop-loss vérifié **minute par minute** depuis l'ouverture de la position ;
   3. valorisation, contrôle de la **perte journalière** (pause si elle dépasse 5 %), instantané d'équité ;
   4. nouvelles décisions sur la **dernière heure terminée**.
3. Battement de cœur écrit dans `heartbeats`.

## Règles appliquées

- **Clé unique par décision** : `portefeuille|paire|sens|heure`. Relancer une itération ne crée jamais de doublon (test).
- **Exécution atomique** : l'écriture de l'ordre, de la position, du solde et du journal se fait en une transaction. Un ordre déjà exécuté ne peut pas l'être une seconde fois (test).
- **Une position par paire et par portefeuille**, contrainte imposée par la base.
- **Stop-loss obligatoire**, toujours sous le prix d'entrée (contrainte en base).
- **Capital** : 20 % de l'équité par position, minimum 10 €.
- **Pause** : déclenchée par une perte journalière de 5 % (paramètre). Elle bloque les **achats** ; les **ventes et stops restent actifs**. Elle ne se lève qu'à la main (`update public.portfolios set paused = false ...`), jusqu'au panel de la phase 4.
- **Prix non fiable** : si le prix d'ouverture d'une heure manque, l'ordre est annulé après une heure, avec une ligne au journal.
- **Pas d'ordre hors chaîne** : les décisions passent par `Trader`. Le Risk Agent (phase 5) viendra ajouter son veto ; en phase 2, les limites de risque (taille, stop-loss, perte journalière) sont codées directement dans le trader.

## Paramètres (variables d'environnement)

| Variable | Défaut | Rôle |
|---|---|---|
| `NEXUS_PORTFOLIOS` | `utilisateur-1,utilisateur-2` | Un portefeuille par identifiant, 5 maximum |
| `NEXUS_CAPITAL` | `1000` | Capital initial, en € |
| `NEXUS_FEE_PCT` | `0.6` | Frais par ordre, en % |
| `NEXUS_SLIPPAGE_PCT` | `0.1` | Glissement, en % |
| `NEXUS_POSITION_PCT` | `20` | Part de l'équité engagée par position, en % |
| `NEXUS_STOP_LOSS_PCT` | `5` | Stop-loss, en % sous le prix d'entrée |
| `NEXUS_DAILY_LOSS_PCT` | `5` | Perte journalière qui déclenche la pause, en % |
| `NEXUS_SMA_FAST` / `NEXUS_SMA_SLOW` | `20` / `50` | Moyennes mobiles, en heures (même stratégie que le backtest) |

## Vérifications effectuées

| Vérification | Résultat |
|---|---|
| `ruff check`, `ruff format --check` | OK |
| `pytest` | 146 réussis : calculs, agrégation, trader (scénarios complets), configuration, base |
| Migration sur base neuve, puis contrôle RLS | 3 migrations, 10 tables protégées |
| Moteur réel, 100 secondes, API publiques | 8 itérations, 0 erreur, préchauffage de 3 170 minutes par paire, instantanés et battement de cœur écrits |

**Aucun ordre n'a été exécuté pendant ce test de 100 secondes**, car la moyenne courte ne croisait pas. Le cycle achat → stop → vente est couvert par les tests de scénarios, pas par des données réelles.

## Choix effectués

- **Stratégie identique au backtest** (moyennes 20/50 heures). Elle a fait moins bien que le hasard en phase 1 : la phase 2 teste la **mécanique**, pas la rentabilité.
- **Décision à l'heure, pas à la minute** : le cahier prévoit une itération toutes les minutes, mais la stratégie travaille sur des heures. Les stops, eux, sont vérifiés à la minute.
- **Source unique pour les décisions** : Coinbase. Kraken reste stocké pour le contrôle croisé.
- **Préchauffage à chaque démarrage** : ~3 200 minutes par paire pour calculer les moyennes, sans doublon.
- **Trois limites de risque codées dans le trader**, en attendant le Risk Agent de la phase 5.

## Reste à faire

1. **Hôte permanent** pour le test de 7 jours : ordinateur allumé en continu, ou serveur (Oracle, à créer une fois la carte bancaire disponible).
2. Une fois le test lancé, vérifier `heartbeats` (une ligne `ok` mise à jour chaque minute) et le journal (`journal` : aucune ligne `error`).
3. Fusionner la pull request de la phase 2 puis lancer les migrations Supabase.

## Suite

Phase 3 — Comptes, 2FA et rôles : authentification Supabase, 2FA TOTP, tests RLS avec les deux utilisateurs. Phase 4 ensuite, avec le panel.
