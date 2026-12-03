# Mémoire du projet NEXUS (point de reprise)

Dernière mise à jour : 2 décembre 2026. Le dépôt est public : aucune donnée personnelle, aucun secret ici.

## En une phrase
NEXUS est un robot d'analyse du marché crypto en **simulation uniquement** (fonds fictifs, prix réels). Il tourne en continu sur un serveur, écrit son état dans Supabase, et un panel web (PWA) le suit en direct.

## État au 2 décembre 2026
- **Phases 0 à 9 livrées** et en ligne. Phase 10 (IA locale) différée. **Phase 11 (validation) en cours**, ramenée à **2 semaines** sur décision d'Andreas (consignée dans `docs/phases/phase-labo.md`, PR #20).
- **Moteur** : Droplet DigitalOcean « NEXUSBOT » (Ubuntu 24.04, 1 Go, environ 6 $/mois, Amsterdam). Déployé sur `main` @ `247ce34`, en marche depuis le 1er décembre 2026 à 11 h 31 UTC (début du compteur de validation ; point d'étape vers le 15 décembre). Redémarre seul après un plantage, jamais après une pause ou un arrêt voulu.
- **Panel** : https://nexus-panel-kolloca.vercel.app — « bureau des agents » inspiré d'une vidéo de référence (cartes d'agents reliées au cœur, une ligne d'état en direct chacune), une carte par crypto avec les moyennes 20/50 h, valeur, positions, fil en direct, laboratoire, système ; page `/ecran` pour télé (paysage et portrait). Peu de texte : les explications sont derrière les ⓘ. Vérifié page par page avec les vraies données (instantané de la base) sur iPhone, ordinateur et 1080p.. Pastille « En direct » quand le moteur vit.
- **Base** : Supabase « NEXUS-BOT », RLS sur toutes les tables, 11 migrations appliquées (dernière : `20261209090000_lab_statistiques`).
- **Portefeuille** : un seul portefeuille fictif commun, `utilisateur-1` (1 000 €).
- **Ordres** : aucun depuis le démarrage. Normal : le robot n'achète que sur un **croisement des moyennes 20/50 heures** ; le dernier croisement (BTC, 9 h UTC le 1er décembre) a eu lieu avant son démarrage, et il n'achète jamais rétroactivement. Rythme attendu : environ 2 achats par paire et par semaine, avec de fortes variations ; il peut y avoir des semaines sans ordre.

## Ce que fait le robot
- Cycle d'une minute : prix de Coinbase, Kraken et CoinGecko (donnée de plus de 60 s refusée), signal sur les heures terminées, proposition (Achat/Vente), contrôle du Risque, exécution par le Portefeuille à l'ouverture de l'heure suivante, frais 0,6 % et glissement 0,1 % (environ 1,4 % par aller-retour), stop-loss 5 %, position 20 % du capital.
- Garde-fous : pause si perte journalière de 5 %, prix incohérents, données périmées ou erreurs répétées ; arrêt d'urgence depuis le panel (maintien 1,2 s). Aucun ordre hors chaîne Risque → Portefeuille.
- À chaque cycle il écrit une trace (`scan`, `cycle`) qui anime le panel avec les vraies valeurs ; traces purgées après 3 jours.
- **Bilan quotidien** après 7 h UTC pour la veille (ordres, gagnants et perdants, résultat, valeur, marché, pauses), avec notification ; le lundi, comparaison avec « acheter et garder ».
- **Alerte** si une source de prix est muette pendant 5 cycles (sans pause du moteur).

## Laboratoire (n'agit jamais sur le robot)
- 23 méthodes + 2 références (acheter et garder, hasard), recalculées chaque heure sur 180 jours : apprentissage, période jamais vue (3 tranches de 30 jours), essai en avant depuis le 1er décembre. Verdict publié seulement quand il change.
- Méthodes : moyennes (5/20, 10/30, 20/50 = champion, 24/72, 50/150, 10/50, 12/26, 30/90, 3/12), cassures (12/6, 24/12, 48/24, 72/24, 120/48 heures), Turtle 20 et 55 jours, RSI (14 et 7), MACD 12/26/9, Bollinger 20/2, et le champion avec gestion du risque (filtre de tendance 200 h, taille selon la volatilité, stop selon la volatilité).
- Mesures de solidité : part des 100 stratégies au hasard battues (seuil 90 %), résultat avec frais doublés, résultat par type de marché (hausse, baisse, plat).
- Premier résultat (BTC) : le filtre de tendance perd bien moins que le champion (-0,69 % contre -2,65 % par 30 jours, 96 % du hasard battu) mais perd quand même, et une partie de l'avantage vient de ce qu'il achète peu en marché baissier. Seul l'essai en avant tranchera.
- Une méthode n'est candidate à une promotion que si elle bat le champion sur chaque tranche, bat au moins 90 % des tirages au hasard et tient 14 jours en essai en avant. **La décision reste humaine.**
- Réserve honnête : plusieurs méthodes ont été ajoutées après une première lecture des résultats ; seul l'essai en avant compte. Sur la période jamais vue, presque toutes perdent (le marché a baissé), comme acheter et garder.

## Décisions d'Andreas à retenir
- Pas de bot « à la seconde », pas de 50 ou 60 cryptos, pas d'agents ajoutés pour « faire plus de transactions » : plus d'ordres = plus de frais et plus de hasard, et cela fausserait le test en cours. Toute nouvelle paire ou méthode passe d'abord par le laboratoire, figée avant lecture des résultats.
- Validation à 2 semaines (point d'étape, pas une preuve de rentabilité : peu d'ordres).
- Oracle Cloud écarté (risque de suspension pour inactivité) ; DigitalOcean choisi (Hetzner demandait une pièce d'identité).
- Dépôt rendu public pour pouvoir télécharger `setup.sh` depuis le serveur ; il peut être repassé en privé (Settings → Danger Zone), `setup.sh` ne serait alors plus téléchargeable.

## Règle de décision (depuis le 3 décembre 2026)
- **Filtre de tendance** ajouté : achat seulement si moyenne 20 h > 50 h ET cours > moyenne 200 h (`NEXUS_SMA_TREND`). Choisi après recherche et test au laboratoire (voir `docs/phases/phase-labo.md`). Pause pour cours incohérents : seulement si l'écart dure 3 cycles.

## Règle de décision (2 décembre 2026, toujours valable)
- Le robot **suit la tendance** des moyennes 20/50 h : courte au-dessus de la longue → achat ou position gardée ; en dessous → vente. Pas de rachat après un stop-loss dans la même tendance. Validation de 2 semaines comptée à partir de ce déploiement. Détails : `docs/phases/phase-labo.md`.
- Panel : graphiques de bougies déplaçables (glisser, molette ou pincement pour zoomer, double-clic pour revenir), bureau des agents animé (lumière sur les liaisons, comètes, cœur à la couleur de l'étape).

## Ce qui reste ouvert
- Notifications push : il faut générer une nouvelle paire de clés sur le serveur (`nexus-engine vapid`), mettre la clé publique dans Vercel (`NEXT_PUBLIC_VAPID_PUBLIC_KEY`) et la clé privée dans la configuration du moteur. Telegram : optionnel, non configuré.
- Andreas : test réel de la connexion avec 2FA, installation de la PWA sur iPhone et Android.
- Vers le 15 décembre : lire `nexus-engine report` et décider de la suite (phase 11, éventuelle phase 10).

## Procédures
- **Mise en ligne d'un changement** : PR → CI verte (4 contrôles) → fusion (accord d'Andreas) → si migration, workflow « Supabase » d'abord → puis workflow « Déploiement du moteur » (le panel se déploie seul sur Vercel).
- **Serveur** : `docs/serveur.md`. Secrets GitHub en place : `NEXUS_DEPLOY_HOST`, `NEXUS_DEPLOY_HOST_KEY`, `NEXUS_DEPLOY_SSH_KEY` ; variable `NEXUS_SERVER_ACTIVE=true` (active le watchdog et coupe la collecte provisoire). Clé privée de déploiement effacée du serveur.
- **Santé du serveur** : workflow toutes les 6 h (disque, mémoire, conteneur ; e-mail GitHub si problème). Premier passage réussi le 2 décembre. Test de reprise (plantage, redémarrage) : procédure dans `docs/serveur.md`, à faire par Andreas.
- Lancer lint et tests **avant** de pousser (`ruff check . && ruff format --check . && pytest`) : deux PR ont été ouvertes avant que le lint passe.

## Règles à garder en tête
- Simulation uniquement. Aucune clé de trading. Le laboratoire ne décide jamais.
- Migrations jamais modifiées une fois appliquées. Commits et documentation en français.
- Ne jamais coller de clé privée ou de mot de passe dans le chat. **Autorisation permanente d'Andreas (2 décembre 2026) : fusionner et déployer sans redemander**, une fois la CI verte, et le dire après coup. Restent soumis à son accord : toute action irréversible ou sur un compte externe (suppression de données, changement de visibilité du dépôt, paiement), et tout changement des décisions du robot pendant la validation. Andreas économise les tokens.
