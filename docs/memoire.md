# Mémoire du projet NEXUS (point de reprise)

Dernière mise à jour : 3 décembre 2026. Le dépôt est public : aucune donnée personnelle, aucun secret ici.

## En une phrase
NEXUS est un robot d'analyse du marché crypto en **simulation uniquement** (fonds fictifs, prix réels). Il tourne en continu sur un serveur, écrit son état dans Supabase, et un panel web (PWA) le suit en direct.

## État au 3 décembre 2026
- **Phases 0 à 9 livrées** et en ligne. Phase 10 (IA locale) différée. **Phase 11 (validation) en cours**, ramenée à **2 semaines** sur décision d'Andreas ; le compteur **repart du 3 décembre 2026, 13 h 22 UTC** (changement de règle de décision). Point d'étape vers le 17 décembre.
- **Moteur** : Droplet DigitalOcean « NEXUSBOT » (Ubuntu 24.04, 1 Go, environ 6 $/mois, Amsterdam). Déployé sur `main` @ `4878755`, en marche. Redémarre seul après un plantage, jamais après une pause ou un arrêt voulu (relance par un administrateur : bouton du panel ou commande `resume_engine`).
- **Panel** : https://nexus-panel-kolloca.vercel.app (Vercel). Voir « Panel » plus bas.
- **Base** : Supabase « NEXUS-BOT », RLS sur toutes les tables, 11 migrations appliquées (dernière : `20261209090000_lab_statistiques`).
- **Portefeuille** : un seul portefeuille fictif commun, `utilisateur-1` (1 000 €). Compte unique partagé (administrateur, 2FA).
- **Ordres** : aucun à ce jour. Normal : depuis le démarrage le marché baisse (BTC de 55 000 à 48 000 € le 3 décembre) et la règle reste en liquide dans ce cas.

## Règle de décision du robot (depuis le 3 décembre 2026)
- **Achat** : moyenne 20 h au-dessus de la 50 h (tendance haussière, pas seulement l'instant du croisement) **et** cours au-dessus de sa moyenne des 200 dernières heures (filtre de tendance, `NEXUS_SMA_TREND`, calculé sur la table horaire). Sans 200 heures d'historique : aucun achat.
- **Vente** : moyenne 20 h sous la 50 h. Pas de rachat après un stop-loss dans la même tendance.
- Inchangé : 20 % du capital par position, stop-loss 5 %, pause à 5 % de perte du jour, exécution à l'ouverture de l'heure suivante, frais 0,6 % et glissement 0,1 % (environ 1,4 % par aller-retour), chaîne Risque → Portefeuille obligatoire.
- Historique des décisions (2 et 3 décembre), raisons et chiffres : `docs/phases/phase-labo.md`.

## Ce que fait le robot
- Cycle d'une minute : prix de Coinbase, Kraken et CoinGecko (donnée de plus de 60 s refusée), signal sur les heures terminées, proposition, contrôle du Risque, exécution par le Portefeuille.
- Garde-fous : pause si perte du jour de 5 %, données périmées, erreurs répétées, ou **cours incohérents entre Coinbase et Kraken pendant 3 cycles consécutifs** (depuis le 3 décembre : un à-coup d'une minute pendant une chute avait bloqué le robot deux heures). Arrêt d'urgence depuis le panel (maintien 1,2 s).
- Trace à chaque cycle (`scan`, `cycle`) qui anime le panel avec les vraies valeurs ; purgée après 3 jours.
- **Bilan quotidien** après 7 h UTC pour la veille ; le lundi, comparaison avec « acheter et garder ». **Alerte** si une source de prix est muette 5 cycles.

## Laboratoire (n'agit jamais sur le robot)
- 26 méthodes + 2 références (acheter et garder, hasard), recalculées chaque heure sur 180 jours : apprentissage, période jamais vue (3 tranches de 30 jours), essai en avant. Mesures : part des 100 tirages au hasard battus (seuil 90 %), frais doublés, résultat par type de marché.
- Méthodes : moyennes (dont 20/50), cassures, Turtle 20 et 55 jours, RSI, MACD, Bollinger, gestion du risque (filtre 200 h, taille et stop selon la volatilité), et depuis la recherche du 3 décembre : **ensemble de tendances** (5 horizons qui votent) et **stop suiveur chandelier**.
- Résultat de la recherche (BTC, 90 jours jamais vus, marché en forte baisse) : aucune méthode ne gagne ; les plus solides sont celles qui tradent le moins (Turtle 20 j −0,03 %/30 j, filtre de tendance −0,74 %, robot 20/50 seul −2,88 %, acheter et garder −10,6 %). L'ensemble de tendances, bien étayé sur données journalières, ne bat pas le 20/50 en horaire. D'où le passage du robot au filtre de tendance.
- Promotion d'une méthode : jamais automatique, décision d'Andreas.

## Panel
- **Salle de contrôle** façon « Agent Desk » (inspirée d'une vidéo de référence) : en-tête avec solde fictif et variation 24 h ; **bureau des agents** (8 cartes reliées au cœur, une ligne d'état en direct chacune, lumière qui circule sur les liaisons, comètes, cœur à la couleur de l'étape) ; **cartes par crypto en bougies horaires interactives** (glisser, molette ou pincement pour zoomer, détail au survol, double-clic ou ↺ pour revenir ; 400 h d'historique) avec les moyennes 20/50 ; positions, solde 24 h, fil en direct, laboratoire, système.
- Page **`/ecran`** pour télé ou second écran (paysage et portrait). Peu de texte : explications derrière les ⓘ. Palette noire, gris, vert.
- Pages : Laboratoire, Marché, Portefeuilles, Opérations, État du système, Journaux (rapport gains/pertes et pauses), Sécurité, Paramètres.

## Décisions d'Andreas à retenir
- Pas de bot « à la seconde », pas de dizaines de cryptos, pas d'agents ajoutés pour « faire plus de transactions » : plus d'ordres = plus de frais et plus de hasard. Toute méthode passe d'abord par le laboratoire, figée avant lecture des résultats.
- Le robot suit la tendance avec filtre 200 h (3 décembre). Validation à 2 semaines : point d'étape, pas une preuve de rentabilité.
- Serveur DigitalOcean (Oracle écarté : risque de suspension ; Hetzner : pièce d'identité demandée).
- Dépôt public (pour télécharger `setup.sh` depuis le serveur) ; peut être repassé en privé (Settings → Danger Zone).

## Ce qui reste ouvert
- **CI des PR** : GitHub ne lance plus la CI sur les pull requests depuis la PR #31 (elle tourne bien sur `main` après fusion). À vérifier dans Settings → Actions → General ; en attendant, lint et tests sont passés en local avant chaque fusion.
- Notifications push : générer une paire VAPID sur le serveur (`nexus-engine vapid`), clé publique dans Vercel (`NEXT_PUBLIC_VAPID_PUBLIC_KEY`), clé privée dans la configuration du moteur. Telegram : optionnel.
- Andreas : test de reprise du serveur (`docs/serveur.md`), installation de la PWA, connexion 2FA sur un autre appareil.
- Vers le 17 décembre : rapport de validation (`nexus-engine report`) et suite (phase 11, éventuelle phase 10).

## Procédures
- **Mise en ligne** : branche → lint et tests en local → PR → fusion → si migration, workflow « Supabase » d'abord → workflow « Déploiement du moteur » (le panel se déploie seul sur Vercel).
- **Serveur** : `docs/serveur.md`. Secrets GitHub : `NEXUS_DEPLOY_HOST`, `NEXUS_DEPLOY_HOST_KEY`, `NEXUS_DEPLOY_SSH_KEY`, `NEXUS_SUPABASE_DB_URL`, `NEXUS_BACKUP_PASSPHRASE` ; variable `NEXUS_SERVER_ACTIVE=true` (watchdog actif). Workflow « Santé du serveur » toutes les 6 h.
- Vérification visuelle : rejouer chaque page avec un instantané des vraies données (Playwright, sans toucher au vrai projet) sur iPhone, ordinateur et 1080p.
- Base locale de test : PostgreSQL 16 sur le port 5433 (redémarrer avec `pg_ctl` après un redémarrage de la machine).

## Règles à garder en tête
- Simulation uniquement. Aucune clé de trading. Le laboratoire ne décide jamais.
- Migrations jamais modifiées une fois appliquées. Commits et documentation en français.
- Ne jamais coller de clé privée ou de mot de passe dans le chat. **Autorisation permanente d'Andreas : fusionner et déployer sans redemander**, puis le dire. Restent soumis à son accord : action irréversible ou sur un compte externe (suppression de données, visibilité du dépôt, paiement) et tout changement de la règle de décision du robot. Andreas économise les tokens.
