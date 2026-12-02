# Mettre le moteur en ligne sur un serveur cloud

Guide pour le jour J. Le déploiement est prêt et testé : image Docker durcie, pare-feu, déploiement depuis GitHub. Il manque seulement le serveur.

## 0. Test à blanc, avant le serveur (déjà possible)

Le workflow **Test à blanc du moteur (Supabase)** fait tourner le vrai moteur 75 secondes contre ta vraie base depuis GitHub, et mesure la durée des itérations et la latence de la base : https://github.com/Kollocaapp/Dolores-BOT-/actions/workflows/preflight.yml (*Run workflow*). Une itération doit rester bien sous 60 s ; le moteur journalise un avertissement « itération lente » au-delà de 45 s.

Premier essai (1er décembre) : une itération prenait **44,9 s**, car chaque opération ouvrait une nouvelle connexion (1,2 s chacune depuis GitHub, aux États-Unis). Le moteur réutilise maintenant une connexion par thread, avec reconnexion automatique.

## 1. Choisir le serveur

| Critère | Valeur |
|---|---|
| Système | **Ubuntu 24.04** (ou 22.04) |
| Taille | 1 processeur, **1 à 2 Go de mémoire**, 10 Go de disque. Le moteur consomme peu (limite posée : 512 Mo). |
| Lieu | Europe |
| Type | **VPS classique** (pas de service « serverless » ni de conteneur géré) : le moteur doit tourner en continu |
| Processeur | Intel/AMD ou ARM : sans importance, l'image est construite sur le serveur |
| Prix | Environ 4 à 6 € par mois chez les hébergeurs courants. Reste dans le budget du cahier (0 à 20 €/mois). |

À la création : **ajoute ta clé SSH si le fournisseur le propose** (plus sûr qu'un mot de passe). Sinon, note le mot de passe root. Garde l'**adresse IP** du serveur.

## 2. Préparer le serveur (une seule fois, environ 3 minutes)

Ouvre la **console web** du fournisseur (ou connecte-toi en SSH), connecté en `root`, puis lance le script `infra/server/setup.sh` du dépôt :

```bash
sudo bash setup.sh
```

Le script installe Docker, ferme le pare-feu (seul le SSH reste ouvert), active la protection contre les attaques par force brute et les mises à jour de sécurité automatiques, règle l'heure en UTC, et crée un utilisateur `deploy` avec sa propre clé de déploiement.

À la fin, il affiche **trois valeurs** à copier dans les secrets GitHub.

## 3. Créer les secrets GitHub

Pour chacun : https://github.com/Kollocaapp/Dolores-BOT-/settings/secrets/actions/new

| Nom du secret | Valeur |
|---|---|
| `NEXUS_DEPLOY_HOST` | l'adresse du serveur affichée par le script |
| `NEXUS_DEPLOY_HOST_KEY` | la ligne « ssh-ed25519 … » affichée par le script (empêche l'usurpation du serveur) |
| `NEXUS_DEPLOY_SSH_KEY` | le bloc affiché par le script, lignes `BEGIN` et `END` comprises |

Puis, **sur le serveur**, efface la clé privée : `shred -u /root/nexus_deploy_key`. Elle ne doit vivre que dans GitHub.

Secrets facultatifs, à ajouter plus tard : `NEXUS_TELEGRAM_BOT_TOKEN` et `NEXUS_TELEGRAM_CHAT_ID` (alertes Telegram), `NEXUS_VAPID_PRIVATE_KEY` (notifications push, voir `docs/phases/phase-9.md`), `NEXUS_COINGECKO_API_KEY`.

## 4. Déployer

1. Ouvre https://github.com/Kollocaapp/Dolores-BOT-/actions/workflows/deploy.yml
2. **Run workflow**, puis le bouton vert.

Le déploiement envoie le code, construit l'image sur le serveur, écrit la configuration à partir de tes secrets (le fichier `.env` n'est lisible que par l'utilisateur `deploy`), démarre le moteur et **vérifie qu'il écrit son battement de cœur**. Compte 3 à 6 minutes.

## 5. Activer la surveillance et couper la collecte provisoire

Ajoute une **variable de dépôt** (pas un secret) : https://github.com/Kollocaapp/Dolores-BOT-/settings/variables/actions/new
- Nom : `NEXUS_SERVER_ACTIVE`
- Valeur : `true`

Effet : la collecte horaire provisoire de GitHub s'arrête (le serveur collecte lui-même), et le **watchdog** démarre : toutes les 10 minutes, il alerte si le moteur se tait.

## 6. Vérifier

- Le panel https://nexus-panel-kolloca.vercel.app affiche « En marche » dans *État du système*, et les cours se rafraîchissent.
- Le compteur des 7 jours démarre : **ne touche plus à rien**, sauf incident.
- `nexus-engine report` donne l'avancement des critères de la V1 (voir plus bas).

## Au quotidien

| Action | Comment |
|---|---|
| Arrêt d'urgence | Bouton rouge du panel, ou `docker compose exec engine nexus-engine stop` sur le serveur |
| Relancer après une pause | *État du système → Relancer le moteur* (administrateur) |
| Mettre à jour le moteur | Relancer le workflow *Déploiement du moteur* |
| Revenir à la version précédente | Relancer le workflow sur l'ancien commit, ou sur le serveur : `cd /opt/nexus && NEXUS_IMAGE_TAG=<ancien> docker compose up -d` |
| Voir les journaux | `cd /opt/nexus && docker compose logs --tail 100 engine` |
| Rapport de validation | `docker compose exec engine nexus-engine report --days 30` |

## Santé du serveur (automatique)

Le workflow **Santé du serveur** (toutes les 6 heures, actif avec `NEXUS_SERVER_ACTIVE=true`) se connecte au serveur avec la clé de déploiement et vérifie le disque (seuil 85 %), la mémoire (seuil 90 %) et l'état du conteneur du moteur. Il ne modifie rien. En cas de problème, le job échoue et GitHub envoie un e-mail. On peut aussi le lancer à la main : https://github.com/Kollocaapp/Dolores-BOT-/actions/workflows/server-health.yml

## Test de reprise (à faire une fois)

Critère de la phase 8 : le moteur doit repartir seul. À faire depuis la console DigitalOcean (Access → Launch Droplet Console), connecté en `root` :

1. **Plantage du moteur** : `docker kill $(docker ps -q --filter name=engine)`. Attendre 1 minute : `docker ps` doit montrer le moteur de nouveau « Up » (redémarrage automatique). Le panel repasse « En direct ».
2. **Redémarrage du serveur** : `reboot`. Attendre 2 à 3 minutes, sans rien faire. Le moteur doit repartir tout seul ; le panel doit montrer un nouveau signal de vie.
3. Noter le résultat (date, durée de l'interruption) dans `docs/phases/phase-8.md`.

Pendant ces tests, aucun ordre n'est perdu : un ordre en attente est exécuté au prochain cycle ou annulé avec une explication dans le journal.

## Sécurité du serveur

- **Aucun port ouvert** à part le SSH : le moteur n'accepte aucune connexion entrante.
- Conteneur sans privilèges : utilisateur non root, système de fichiers en lecture seule, aucun droit Linux, mémoire limitée à 512 Mo (testé).
- Clé de déploiement limitée à la connexion : ni redirection de port, ni terminal.
- Aucune clé de trading : le moteur ne peut pas passer d'ordre réel.
- Les sauvegardes de la base sont faites par GitHub, pas par le serveur : si le serveur est perdu, rien n'est perdu.

## Si ça échoue

Envoie-moi le message d'erreur du workflow ou la dernière ligne affichée par le script : je corrige. Les erreurs les plus probables : un secret mal recopié (espace en trop), ou un pare-feu du fournisseur qui bloque le port SSH (à ouvrir dans le tableau de bord du fournisseur).
