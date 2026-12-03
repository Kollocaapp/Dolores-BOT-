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

## Animations en direct sur de vraies données (1er décembre 2026)
- Le moteur publie deux messages par cycle dans `agent_messages` : « scan » (agent Marché : prix reçu de chaque source, âge de la donnée, sources en panne, cours de référence CoinGecko, anomalies) et « cycle » (Cœur : signal et moyennes par paire, décisions, refus, exécutions, valeur et pause du portefeuille). Aucune migration : la table existait.
- Les traces ne servent qu'à voir : purgées après 3 jours (`prune_traces`, une fois par heure). Une panne de trace n'interrompt jamais un cycle.
- Panel : un cycle animé démarre à chaque nouveau message « cycle » réellement écrit. Les paquets, les prix affichés sur chaque source, les phrases de chaque étape (monospace vert) viennent de ces messages. Une source en panne ou trop ancienne passe en rouge ; le Risque ou le Portefeuille passent en pointillés rouges si les achats sont suspendus ou le portefeuille en pause.
- La chorégraphie (durée des étapes) reste dessinée à l'avance ; seul son contenu est réel. Sans moteur actif, l'animation est marquée « Aperçu ».

## Journaux : rapport et arrêt d'urgence
- Journaux : onglet « Rapport » (résultat total, gagnants, perdants, taux de réussite, frais, meilleure et pire vente, tous les achats avec gain ou perte, pauses du portefeuille et du moteur, période 7 j / 30 j / tout) et onglet « Événements ».
- Arrêt d'urgence : bouton discret, fenêtre de confirmation où il faut maintenir le bouton rouge 1,2 s (Échap ou Annuler pour quitter). Même commande qu'avant (`emergency_stop`).

## Stratégies ajoutées au laboratoire (1er décembre 2026)
Sept variantes figées avant toute lecture de leurs résultats, ce qui porte le laboratoire à 14 méthodes :
- moyennes 10/50, 12/26, 30/90 heures ;
- cassures 48/24 h et 120/48 h ;
- RSI 7 (25/75).
Elles sont évaluées de la même façon que les autres (apprentissage, jamais vu, essai en avant). Elles ne décident rien : le champion reste moyennes 20/50, et aucune promotion n'est automatique.
Réserve honnête : ces variantes ont été choisies après avoir vu les premiers résultats du laboratoire. Leur score sur la période « jamais vue » ne vaut donc pas une preuve : seul l'essai en avant, depuis aujourd'hui, compte vraiment.

## Décision : période de validation ramenée à 2 semaines (1er décembre 2026)
Décision d'Andreas, consignée ici comme le veut la règle du projet. Le critère de comparaison de la phase 11 passe de 3 mois à **2 semaines** (`MIN_COMPARISON_DAYS = 14`, cahier sections 14 et tableau des phases mises à jour).
Réserve : 2 semaines donnent peu de croisements de moyennes, donc peu d'ordres. Le résultat est un point d'étape, il ne prouve pas la rentabilité. Le rapport `nexus-engine report` indique d'ailleurs « indicatif » pour une fenêtre inférieure à 30 jours sur la disponibilité.

## Méthodes plus réactives (1er décembre 2026, après demande d'accélérer)
Deux variantes ajoutées : moyennes 3/12 heures et cassure 12/6 heures (le laboratoire compte 16 méthodes, références comprises). Elles sont figées ici, avant toute lecture de leurs résultats. Elles ne décident rien et le robot n'est pas modifié : la décision reste à l'heure, comme le prévoit le cahier. Le coût des frais (environ 1,4 % par aller-retour) s'applique à chacune.

## Améliorations 1 et 2 (1er décembre 2026)
**Lisibilité et fiabilité**
- Le verdict du laboratoire n'est publié que lorsqu'il change (plus de répétition à chaque heure).
- Bilan quotidien publié chaque matin après 7 h UTC pour la veille (ordres, gagnants et perdants, résultat, valeur du portefeuille, marché, pauses, refus, erreurs), avec une notification. Le lundi, comparaison de la semaine avec « acheter et garder ». Chiffres lus en base, rien d'estimé.
- Alerte quand une source de prix ne répond plus pendant 5 cycles (une alerte, puis une au retour). Une source seule en panne ne met pas le moteur en pause.
- Une panne du bilan ou du laboratoire ne gêne jamais le moteur.

**Évaluation**
- Quatre méthodes publiées ajoutées au laboratoire, figées avant toute lecture de leurs résultats : Turtle 20 jours (480/240 h), Turtle 55 jours (1320/480 h), MACD 12/26/9, Bollinger 20 (2 écarts-types). Le laboratoire compte 20 méthodes plus les deux références.
- Le coût moyen des frais par trade est affiché dans le laboratoire.
- Migration `20261208090000_lab_familles.sql` (familles macd et bollinger). À appliquer avant le déploiement du moteur.

Le robot et ses décisions ne changent pas.

## Solidité des mesures et gestion du risque (2 décembre 2026)
**Mesure statistique**
- Chaque méthode est comparée à **100** stratégies au hasard (au même rythme d'achats que le champion) sur la période jamais vue. La part des tirages battus est affichée ; **sous 90 %, le résultat peut s'expliquer par la chance**. La règle de promotion exige désormais d'en battre au moins 90 % (au lieu de la seule médiane).
- **Frais doublés** : même test avec frais et glissement doublés, pour repérer les méthodes qui ne tiennent que grâce à des frais bas.
- **Types de marché** : chaque tranche de 30 jours est classée en hausse (plus de 5 %), baisse (moins de 5 %) ou plat ; le résultat de la méthode est affiché pour chacune.
- Migration `20261209090000_lab_statistiques.sql` (colonnes `random_beaten_pct`, `cost_stress_pct`, `regimes`).

**Gestion du risque, dans le laboratoire uniquement** (le robot ne change pas pendant la validation)
- 20/50 + filtre de tendance (achat seulement au-dessus de la moyenne 200 h).
- 20/50 + taille selon la volatilité (au plus 20 % du capital, réduite quand le marché est agité).
- 20/50 + stop selon la volatilité (3 fois la variation horaire moyenne, entre 2 et 10 %).
Figées avant toute lecture de leurs résultats. Le laboratoire compte 23 méthodes et 2 références.

**Premier résultat, avec une réserve** (base locale, données réelles, 2 décembre) : sur BTC, le filtre de tendance perd nettement moins que le champion sur la période jamais vue (-0,69 % contre -2,65 % par 30 jours) et bat 96 % des tirages au hasard. Mais il perd quand même, et il achète beaucoup moins dans un marché qui baisse : une partie de l'avantage vient de là, car le hasard est tiré au rythme du champion. Ce n'est pas une preuve qu'il gagnerait dans un marché en hausse ; seul l'essai en avant le dira.

**Robustesse du serveur**
- Workflow « Santé du serveur » toutes les 6 heures : disque, mémoire, état du conteneur ; e-mail de GitHub en cas de problème. Lecture seule.
- Procédure du test de reprise (plantage et redémarrage) dans `docs/serveur.md`.

**Non fait, volontairement**
- Écart acheteur-vendeur réel (carnet d'ordres) : il faudrait collecter ces données en direct pendant plusieurs semaines avant de pouvoir les utiliser ; le test « frais doublés » couvre ce risque en attendant.
- Nouvelles sources de prix : trois sont déjà croisées (Coinbase, Kraken, CoinGecko).
- Nouvelles paires et apprentissage automatique : après la validation, comme décidé.

## Décision : le robot suit la tendance (2 décembre 2026)
Décision d'Andreas (« il faut qu'il prenne les sous dans le portefeuille »), consignée ici comme le veut la règle du projet.
- **Avant** : achat seulement à l'heure exacte du croisement haussier des moyennes 20/50 h. Démarré en pleine tendance haussière, le robot avait raté le croisement et restait en liquide.
- **Maintenant** : moyenne 20 h au-dessus de la 50 h → achat (ou position conservée) ; en dessous → vente. Même stratégie et mêmes positions qu'avant, sauf au démarrage ou après une pause, où le robot n'attend plus un nouveau croisement.
- **Garde-fou** : après un stop-loss, pas de rachat dans la même tendance (il faut une nouvelle tendance haussière), pour éviter d'acheter et de revendre en boucle.
- Inchangé : chaîne Risque → Portefeuille, taille 20 %, stop-loss 5 %, pause à 5 % de perte du jour, exécution à l'ouverture de l'heure suivante, frais et glissement.
- **Validation** : le compteur de 2 semaines repart du déploiement de cette règle (2 décembre 2026), puisque la règle de décision change.

## Pause pour cours incohérents : écart persistant exigé (3 décembre 2026)
Le 3 décembre à 10 h 14 UTC, pendant une chute rapide (BTC de 55 000 à 48 000 €), Coinbase et Kraken ont affiché pendant une seule minute des clôtures écartées de 1,06 %. La règle mettait le moteur en pause dès un seul écart au-dessus du seuil de 1 %, et la pause demande une relance manuelle : le robot est resté bloqué près de deux heures.
Désormais, la pause n'a lieu que si l'écart entre deux places de marché dure **3 cycles consécutifs** (environ 3 minutes). Le seuil de 1 % est inchangé ; une vraie panne ou un vrai décrochage d'une source reste détecté.

## Recherche de méthodes plus performantes (3 décembre 2026)
Recherche sur internet et GitHub (études sur le « time-series momentum » en crypto, stratégies Freqtrade, guides ATR). Trois pistes sérieuses retenues et ajoutées au laboratoire, figées avant lecture des résultats :
- **Ensemble de tendances** : 5 horizons (1, 2, 4, 7, 14 jours) votent ; achat à 3 votes sur 5, mise proportionnelle aux votes.
- **Stop suiveur « chandelier »** : vente si le prix retombe de 3 fois sa variation horaire moyenne sous son plus haut depuis l'achat (appliqué à l'ensemble et au champion).
Premier résultat sur 90 jours jamais vus (données réelles, base locale, marché en forte baisse : acheter et garder −10,6 %/30 j sur BTC) :
| Méthode (BTC) | par 30 j | baisse max | hasard battu |
|---|---|---|---|
| Turtle 20 jours | −0,03 % | 1,5 % | 100 % |
| 20/50 + filtre de tendance | −0,74 % | 2,9 % | 99 % |
| 20/50 + stop suiveur | −2,22 % | 6,2 % | 47 % |
| Ensemble de tendances | −2,60 % | 7,4 % | 30 % |
| Robot actuel (20/50) | −2,88 % | 8,7 % | 22 % |
Aucune méthode ne gagne dans ce marché ; celles qui perdent le moins sont celles qui tradent le moins. L'ensemble, très étudié sur des données journalières, ne fait pas mieux que le champion sur des bougies horaires. Rien n'est promu automatiquement : décision d'Andreas.

## Décision : filtre de tendance 200 h sur le robot (3 décembre 2026)
Décision d'Andreas après la recherche ci-dessus : le robot passe en « 20/50 + filtre de tendance », la méthode la plus solide du laboratoire sur la période jamais vue (−0,74 % par 30 jours contre −2,88 %, baisse maximale 2,9 % contre 8,7 %, 99 % des tirages au hasard battus, sur BTC).
- Achat seulement si la moyenne 20 h est au-dessus de la 50 h **et** le cours au-dessus de sa moyenne des 200 dernières heures (calculée sur la table horaire). Sans 200 heures d'historique : aucun achat.
- Ventes, stop-loss, pause, taille et frais inchangés.
- Conséquence assumée : moins d'achats encore ; le robot reste en liquide dans les marchés baissiers.
- Paramètre `NEXUS_SMA_TREND` (200 par défaut), publié dans le panel. Le compteur de validation repart de ce déploiement.
