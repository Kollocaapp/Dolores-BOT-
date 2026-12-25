# Suivi de production (5 décembre 2026)

## Ce que le robot a fait (base de production, 5 décembre, 15 h 23 UTC)
- **Moteur sain** : battement de cœur à jour, 1 527 itérations, aucune erreur.
- **Aucun ordre depuis le départ, et c'était le bon choix** : depuis le 30 novembre, BTC perd 25,7 % et ETH 18,9 %. Les signaux sont à la vente et le filtre de tendance 200 h bloque les achats, donc le robot est resté en liquide (0 %), soit environ 25 points de mieux qu'acheter et garder.
- **Laboratoire figé depuis le 4 décembre, 13 h 17 UTC** (régression du 4 décembre). La famille « momentum » des nouvelles méthodes était refusée par la contrainte `lab_results_family_check`, et chaque cycle échouait à l'enregistrement. Les décisions du robot n'en dépendent pas.
- **Bilans quotidiens absents de la table `alerts` depuis le 2 décembre** : la source « report » est refusée. La notification partait, mais l'alerte n'était pas enregistrée.
- **Bruit sans gravité** : environ 80 écarts de prix par jour avec CoinGecko. La référence est environ 1 % plus basse, alors que Coinbase et Kraken concordent. C'est informatif seulement.
- **Pause du 3 décembre** : un écart Coinbase/Kraken de 1,063 % a déclenché la pause. Elle a été levée à la main après environ 2 h.

## Correctifs
- Migration `20261211090000_contraintes_lab_alertes.sql` : ajoute la famille `momentum` et les sources d'alerte `report` et `lab`. Elle est **à appliquer** par le workflow des migrations.
- Garde `engine/tests/test_contrats_sql.py`. Ce test rejoue les migrations dans l'ordre et vérifie que chaque valeur écrite par le code est autorisée par la dernière version de sa contrainte `check (... in (...))`. Les valeurs vérifiées sont :
  - les familles du laboratoire ;
  - les niveaux et sources d'alerte ;
  - les agents des messages ;
  - les types du journal ;
  - les événements de qualité.

  Avant la migration, le test échouait sur les deux cas ci-dessus.
- Panne du laboratoire visible : une alerte « lab » part après 2 cycles horaires en échec, puis une seule autre au retour à la normale. Une alerte impossible à enregistrer n'arrête jamais le moteur.
- Vérifié :
  - ruff et 226 tests unitaires ;
  - migrations sur une base neuve, rejouées deux fois sans effet ;
  - RLS ;
  - 295 tests d'intégration (1 écart dû à l'authentification locale en mode confiance) ;
  - un vrai cycle du laboratoire sur PostgreSQL local, qui enregistre 29 méthodes sur 29.
- Pas fait, décisions laissées à Andreas :
  - une tolérance distincte pour la référence CoinGecko ;
  - une reprise automatique quand Coinbase et Kraken se rejoignent après une pause pour écart.

## Refonte de la scène des agents (panel)
- **Disposition** : `web/lib/scene.ts`, géométrie pure et testée (aucune carte ne se chevauche ni ne touche le cœur, liaisons ancrées aux cartes).
  - Grand écran : les huit agents en anneau autour d'un réacteur.
  - Téléphone (moins de 640 px) : le cœur en haut, deux colonnes reliées par un bus de données.
  - À droite, lecture de haut en bas : Achat, Vente, Risque, Portefeuille.
- **Cartes** : de vrais boutons HTML (nom accessible, focus visible, `aria-pressed`) posés sur un SVG décoratif masqué aux lecteurs d'écran. Le texte tient sur deux lignes, avec des espaces insécables avant % et €.
- **Animations** : GSAP 3.15.1 et @gsap/react 2.1.2.
  - Licence « Standard no charge » de GSAP : usage gratuit, y compris commercial, sauf pour un outil concurrent de Webflow.
  - Coût : environ 20 ko compressés de plus pour le panel.
- **Ce que l'on voit** :
  - l'entrée de la scène ;
  - des paquets orientés qui suivent les liaisons et traversent le cœur ;
  - les cartes qui s'illuminent, avec un halo et un trait de lumière ;
  - une onde de choc et l'anneau de progression du cycle, coloré par phase ;
  - un compte à rebours jusqu'au prochain cycle ;
  - une console à six étapes, dont la narration est tapée à partir des vraies données ;
  - un paquet vers le cœur à chaque vrai message d'agent.

  Le dernier cycle est rejoué à l'ouverture. Quand le moteur est arrêté, l'aperçu en boucle est signalé comme tel.
- **Coût mesuré** (Chrome, mode développement, 20 s) :
  - fil principal : 228 ms/s, contre 298 avant ;
  - JavaScript : 64 ms/s, contre 208 avant, car React ne redessine plus la scène 30 fois par seconde.

  Les animations se mettent en pause hors écran. Avec `prefers-reduced-motion`, la scène reste fixe.
- **Vérifié** :
  - `tsc`, vitest (102 tests), `next build` ;
  - captures Playwright à 1440 px, 390 px, sur grand écran 1920 px et avec animations réduites, sans erreur dans la console.
- **Non vérifié** : Safari réel (le masque du trait de lumière a sa variante `-webkit-`) et lecteur d'écran.

## Mise à jour du 10 décembre 2026 : pause de sources et reprise automatique

- **Constat** : le moteur s'est mis en pause à 08 h 40 UTC, le 10 décembre, parce que Coinbase et Kraken étaient tous deux indisponibles pour BTC/EUR. Les sources sont revenues à 09 h 22, mais la pause ne se levait pas toute seule : un administrateur devait la relancer.
- **Cycle du laboratoire de 09 h manqué** : le laboratoire ne tourne qu'en marche (`_run_lab`). Une pause l'arrête donc aussi. Ce n'est pas une panne du laboratoire, et il n'a aucun effet sur les décisions. Comportement conservé.
- **Reprise automatique** :
  - une pause « données » (`sources_indisponibles`, `donnees_obsoletes`) porte le marqueur `engine.auto_resume = auto` ;
  - le superviseur la lève après 5 cycles sains d'affilée (≈ 5 min) : aucune source en erreur, aucune donnée obsolète, aucun écart ;
  - au plus 3 reprises par 24 h. Au-delà, une seule alerte et la pause reste manuelle ;
  - une pause pour écart de prix (`cours_incoherents`), erreurs répétées ou arrêt n'est jamais levée seule. Une telle cause qui s'ajoute à une pause « données » la rend manuelle ;
  - une relance par un administrateur efface le marqueur.
- **Limite** : la pause déjà en cours le 10 décembre n'a pas le marqueur (elle a été posée avant ce changement). Elle reste à relancer une fois à la main, depuis le panel.
- **Vérifié** : 7 tests dédiés (`engine/tests/test_reprise_auto.py`), la suite complète (303 réussis), la migration et la RLS sur une base PostgreSQL locale, et le test de l'état dans la base.
- **Décision à prendre** : étendre la reprise automatique aux pauses pour écart de prix, une fois que la tolérance CoinGecko et la règle de retour à la normale seront fixées.

## 16 décembre 2026 — tour de vérification et premières corrections

**Constat (lecture seule sur la production).**
- Valeur du portefeuille : 967,95 € (−3,2 %), stable depuis le 14 décembre 13 h, aucune position ouverte, aucun achat depuis.
- 4 positions fermées, toutes perdantes (≈ −32 € au total). Les 4 achats viennent de croisements à écart quasi nul (confiance 0,02 à 0,28, écart 0,01 à 0,14 %), 3 sorties sur croisement inverse, 1 sur stop-loss. Les frais (≈ 1,15 € par jambe, coût d'aller-retour ≈ 1,4 %) pèsent autant que les pertes.
- Laboratoire (dernier cycle, 2 paires × 30 variantes) : les méthodes à rotation lente (momentum 30 j, Turtle 20 j/55 j, régime 60 j) sont proches de zéro en test hors échantillon, les méthodes rapides perdent 8 à 10 %. Mais ces méthodes ne font que 1 à 6 trades : trop peu pour conclure. Pas de changement de stratégie en réel sur cette base.
- Moteur : état `running`, pas d'alerte ouverte.

**Défaut trouvé.** Le moteur applique le filtre de tendance 200 h (`NEXUS_SMA_TREND`), mais le laboratoire désignait comme « champion » la variante `sma_20_50` sans filtre. Le classement, la référence « hasard » (calée sur le rythme du champion) et la règle de promotion comparaient donc le mauvais robot. Corrigé : le champion est `sma_20_50_tendance`, avec un test qui compare ses paramètres à ceux du moteur.

**Nouvelle variante, figée avant lecture de ses résultats** : `sma_20_50_confirme` (20/50 + tendance 200 h + achat confirmé). Au moment d'un croisement l'écart est presque nul ; l'achat n'est pris que si, dans les 24 h qui suivent, l'écart atteint 0,25 %. Seuil et fenêtre posés a priori, jamais ajustés sur le passé. Elle ne pilote aucune décision : le laboratoire la jugera sur la fenêtre de 15 jours, et la promotion reste humaine.

**Non fait volontairement.** Aucun changement de la stratégie réelle, aucune migration, aucun déploiement.

## 22 décembre 2026 — pause silencieuse, habillage du panel

**Constat.** Moteur en pause depuis le 19 décembre 17 h 29 (écart de 1,406 % entre Coinbase et Kraken sur ETH/EUR). Aucun écart enregistré depuis le 20 décembre. Valeur : 975,70 €, aucune position ouverte.

**Défaut.** La pause de 16 h 23 (données obsolètes) annonçait une reprise automatique ; l'écart de prix de 17 h 29 l'a rendue manuelle sans alerte ni ligne au journal. Corrigé : le changement est journalisé et alerté. La règle ne change pas, la relance reste à un administrateur.

**Laboratoire.** Il continue désormais pendant une pause (il ne passe aucun ordre) et s'arrête avec l'arrêt d'urgence.

**Panel.** Bannière de pause ou d'arrêt avec bouton de relance, fond animé, cartes en verre, courbes animées, squelette de chargement, scène des agents chargée en différé (accueil : 229 → 194 kB au premier chargement).

## 22 décembre 2026 — changement de stratégie : cassure sur 20 jours

**Demande.** « Améliore les stratégies. »

**Méthode.** Bougies horaires publiques Binance BTC/EUR et ETH/EUR, 2020 à novembre 2026, moteur de simulation du projet (frais 0,6 %, glissement 0,1 %, position 20 %, stop 5 %). 36 méthodes comparées ; les 4 nouvelles (signaux quotidiens) ont été définies avant de voir les résultats.

| Méthode | Total BTC / ETH | Pire baisse |
|---|---|---|
| Ancienne : 20/50 + filtre 200 h | −55 % / −49 % | 56 % / 52 % |
| Nouvelle : cassure 20 j / 10 j (`turtle_20j`) | +49 % / +77 % | 15 % / 13 % |
| Acheter et garder (20 %) | +143 % / +179 % | 51 % / 69 % |

`turtle_20j` reste positive avec des frais doublés (+27 % / +49 %) et pour des durées voisines (10 à 40 jours). Sur 2024-2026 : +12 % / +14 %.

**Limites.** Choisie après comparaison de 36 méthodes (biais de sélection) ; `turtle_55j` et des méthodes quotidiennes font aussi bien ou mieux, mais avec une baisse plus forte. Données Binance, le moteur utilise Coinbase. Le passé ne garantit rien, et acheter et garder a rapporté davantage, avec bien plus de risque. Peu d'ordres : environ 4 à 5 allers-retours par an et par paire.

**Réglage.** `NEXUS_STRATEGY=cassure` (défaut) ; `moyennes` rétablit l'ancienne.

## 25 décembre 2026 — idée « chaîne de Markov » (vidéo), testée et écartée

4 états (monte, baisse, stagne, explose), probabilité de l'état suivant comptée sur le passé ; règles figées avant les résultats, mêmes données 2020-2026 et mêmes frais.

| Méthode | BTC | ETH |
|---|---|---|
| `turtle_20j` | +49 % | +77 % |
| Markov horaire, seuil 80 % | −96 % | −95 % |
| Markov quotidien, seuil 80 % | aucun trade | aucun trade |
| Markov quotidien, seuil 60 % / 40 % | 0 % / −6 % | −15 % / −21 % |
| `turtle_20j` + filtre Markov | +31 % | +59 % |

Non retenue. Le moteur n'est pas modifié. Il s'agit d'une version simple de l'idée, pas du code du créateur, qui n'est pas public.

## 25 décembre 2026 — le moteur ne voyait qu'une partie des heures

Une heure n'était retenue que si ses 60 minutes avaient des échanges ; Coinbase n'envoie rien pour une minute calme. Sur 52 h : 31 heures retenues sur BTC, 16 sur ETH, alors que 51 étaient exigées : souvent aucune décision, avec l'ancienne stratégie comme avec la nouvelle. Désormais : heure terminée, au moins 45 minutes dont une dans les 5 dernières (52 et 49 sur 52) ; en cassure, les trous sont comblés par les bougies horaires officielles.
