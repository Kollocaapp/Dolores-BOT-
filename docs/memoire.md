# Mémoire du projet NEXUS (point de reprise)

Dernière mise à jour : 1er décembre 2026.

## État
- Phases 0 à 9 livrées et fusionnées. Phase 10 (IA locale) différée. Phase 11 (validation sur 3 mois) attend un moteur qui tourne.
- Ajout hors phases : refonte du panel « salle de contrôle » + **Laboratoire d'entraînement** (voir `docs/phases/phase-labo.md`). Migration `20261207090000_lab.sql`.
- Panel en ligne sur Vercel, base Supabase `NEXUS-BOT` (RLS partout, 2FA imposée par la base). Aucun secret dans le dépôt.

## Décisions du 1er décembre 2026
- Un seul compte partagé (admin, 2FA active) ; l'autre compte est supprimé.
- Un seul portefeuille fictif commun : `utilisateur-1` (le portefeuille 2 et ses données sont supprimés, configuration par défaut mise à jour).
- Panel : constellation animée en direct (agents en orbite, Marché qui va chercher les prix chez Coinbase, Kraken et CoinGecko, paquets de données dans l'ordre réel de la chaîne). Sans moteur actif, l'animation est marquée « Aperçu ».

- Animations 100 % branchées sur le moteur : messages « scan » et « cycle » écrits à chaque cycle (voir `docs/phases/phase-labo.md`). Journaux : rapport des achats gagnants/perdants et des pauses. Arrêt d'urgence : maintenir 1,2 s pour confirmer.
- Palette : fond noir, gris neutres, vert en accent.

## État au 1er décembre 2026, 12 h UTC (dernière mise à jour)
- Serveur : Droplet DigitalOcean « NEXUSBOT » (Ubuntu 24.04, 1 Go, 6 $/mois, Amsterdam 3). Moteur déployé sur `main` @ 282fb23, en marche, signal de vie confirmé, état `running`.
- Secrets GitHub en place : NEXUS_DEPLOY_HOST, NEXUS_DEPLOY_HOST_KEY, NEXUS_DEPLOY_SSH_KEY. Variable NEXUS_SERVER_ACTIVE=true. Clé privée de déploiement effacée du serveur.
- Dépôt rendu public par Andreas (nécessaire au téléchargement de setup.sh). Aucun secret dans le dépôt (gitleaks vert).
- Panel en direct : https://nexus-panel-kolloca.vercel.app (pastille « En direct »).
- Compte unique partagé (admin, 2FA) ; un seul portefeuille fictif (utilisateur-1).
- Laboratoire : 14 méthodes (7 variantes figées ajoutées, PR #19). Premier cycle de la nouvelle version attendu à 12 h UTC.
- Validation (phase 11) ramenée à **2 semaines** sur décision d'Andreas (PR #20), consignée dans docs/phases/phase-labo.md ; cahier et rapport moteur à jour.
- Aucun ordre encore : le robot n'achète que sur croisement des moyennes 20/50 (pas de croisement à 10 h UTC).
- Prochaine étape : vérifier le laboratoire après le cycle de 12 h, puis lire `nexus-engine report` après 2 semaines de fonctionnement continu (noter la date de début).

## Améliorations du 1er décembre 2026 (soir)
- Bilan quotidien (7 h UTC), verdict du labo non répété, alerte de source muette (5 cycles), 4 méthodes publiées de plus (Turtle, MACD, Bollinger), frais par trade affichés.
- Migration 20261208090000_lab_familles à appliquer (workflow Supabase) AVANT le déploiement du moteur.
- Le robot n'a passé aucun ordre depuis son démarrage (11 h 31 UTC) : normal, aucun croisement depuis. Le croisement de 9 h (BTC) a eu lieu avant son démarrage.

## Points de vigilance
- Ne jamais coller de clé privée ou de mot de passe dans le chat ; les captures montrant la clé ont été effacées.
- Dépôt public : Andreas peut le repasser en privé (Settings → Danger Zone). setup.sh n'est alors plus téléchargeable depuis le serveur.
- Oracle Cloud écarté : risque de suspension pour inactivité.
- Les variantes ajoutées le 1er décembre ont été choisies après une première lecture des résultats : seul l'essai en avant compte.

## À faire demain (2 décembre 2026)
1. Louer le serveur cloud puis suivre `docs/serveur.md` : `infra/server/setup.sh`, 3 secrets GitHub (`NEXUS_DEPLOY_HOST`, `NEXUS_DEPLOY_HOST_KEY`, `NEXUS_DEPLOY_SSH_KEY`), workflow « Déploiement du moteur », puis variable de dépôt `NEXUS_SERVER_ACTIVE=true`.
2. Générer une nouvelle paire VAPID sur le serveur (`nexus-engine vapid`), mettre la clé publique dans Vercel (`NEXT_PUBLIC_VAPID_PUBLIC_KEY`), la clé privée dans l'environnement du moteur.
3. Vérifier le premier cycle du laboratoire (une heure après le démarrage) et la page Laboratoire.
4. Telegram : optionnel, non configuré.

## À faire par Andreas
- Test réel de la connexion avec 2FA sur les deux comptes admin.
- Installer la PWA sur iPhone et Android.

## Règles à garder en tête
- Simulation uniquement. Aucun ordre hors chaîne Risque → Portefeuille.
- Le laboratoire ne modifie jamais les décisions : promotion = décision humaine.
- Migrations jamais modifiées une fois appliquées. Commits en français.
- Ne pas fusionner sans accord d'Andreas ; Andreas économise les tokens.
