# Laboratoire d'entraînement et refonte du panel

Demande d'Andreas (1er décembre 2026) : un panel plus vivant et plus détaillé, avec de petites explications, et un système qui « s'entraîne tout le temps », en restant en simulation.

## Ce qui est livré

**Laboratoire (moteur, `engine/src/nexus_engine/lab/`)**
- 8 stratégies candidates fixées à l'avance : moyennes 5/20, 10/30, 20/50 (champion), 24/72, 50/150, cassure 24/12 et 72/24, RSI 14.
- Un cycle par heure (et `nexus-engine lab` à la demande) : historique horaire Coinbase tenu à jour sur 180 jours, puis évaluation.
- Évaluation : 90 jours « d'apprentissage », 90 jours jamais vus en 3 tranches de 30 jours, et un essai en avant depuis le démarrage du labo (`system_info.lab.start`). Frais, glissement et stop-loss identiques au backtest. Références : acheter et garder, hasard (médiane de 20 graines).
- Résultats dans `public.lab_results` (RLS : lecture après 2FA, aucune écriture utilisateur). Compteurs `lab.cycles`, `lab.sims`, `lab.last_run`.
- Agent **Learning** : publie un verdict dans `agent_messages`. Une promotion est *candidate* seulement si la méthode bat le champion sur chaque tranche, bat le hasard et tient 14 jours en essai en avant.
- Garde-fous : le laboratoire ne modifie **jamais** les décisions ni les paramètres du robot (promotion = décision humaine). Il ne tourne pas si le moteur est en pause ou arrêté, et une panne du labo est journalisée sans gêner le moteur.

**Panel**
- Thème sombre « salle de contrôle », cartes en verre, chiffres animés.
- Constellation : le cœur et 7 agents animés (traits en mouvement, anneau quand un agent publie, onde à chaque cycle), appui sur un agent pour son explication ; respecte `prefers-reduced-motion`.
- Cours Coinbase en direct (WebSocket dans le navigateur, affichage seul) ; courbes d'équité ; fil d'activité ; compteurs.
- Page **Laboratoire** : classement, apprentissage contre jamais vu, écart (mémorisation du passé), essai en avant, baisse max, courbes, verdict, explications.
- ⓘ partout (`web/lib/explain.ts`).

## Honnêteté
Premier cycle sur données réelles (BTC et ETH, 1er décembre 2026) : toutes les méthodes perdent sur les 90 derniers jours, comme le buy & hold. Le laboratoire le montre tel quel.

## Migration
`20261207090000_lab.sql` (agent `learning`, table `lab_results`).
