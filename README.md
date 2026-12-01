# NEXUS (Dolores-BOT-)

Robot d'analyse du marché des cryptomonnaies, **en simulation uniquement** : aucun fonds réel, aucune clé de trading, aucun ordre passé sur une plateforme. Il ne promet aucune rentabilité.

Il collecte les cours (Coinbase, Kraken, CoinGecko), décide sur des règles simples, simule deux portefeuilles fictifs avec frais et glissement, explique chaque décision, et se met en pause en cas d'anomalie. Un panel web installable sur téléphone permet de suivre et de piloter le robot.

| | |
|---|---|
| Panel | https://nexus-panel-kolloca.vercel.app (connexion avec 2FA obligatoire) |
| Cahier des charges | [`docs/NEXUS_cahier_des_charges_V1.1.md`](docs/NEXUS_cahier_des_charges_V1.1.md) |
| Avancement | [`docs/phases/README.md`](docs/phases/README.md) |
| Mise en ligne du moteur | [`docs/serveur.md`](docs/serveur.md) |
| Règles du projet | [`CLAUDE.md`](CLAUDE.md) |

## Comment c'est construit

```
engine/    Moteur Python : collecte, agents (Market, Risk, Portfolio…), simulation, surveillance
supabase/  Base PostgreSQL : migrations, règles d'accès (RLS), 2FA imposée par la base
web/       Panel Next.js installable (PWA), lecture seule, clé publique uniquement
infra/     Docker, déploiement serveur, sauvegardes chiffrées
docs/      Cahier des charges et journal de chaque phase
```

Le moteur n'accepte **aucune connexion entrante** : il écrit dans la base et lit une file de commandes. Le panel lit la base avec la session de l'utilisateur ; la base refuse toute lecture sans 2FA validée.

## Sécurité en bref

- Simulation seule : le moteur refuse de démarrer sinon.
- Aucun ordre hors de la chaîne Risk Agent → Portfolio Agent, imposée aussi par la base.
- Aucun secret dans le dépôt (détection à chaque pull request) ; sauvegardes quotidiennes chiffrées, restauration testée.
- Arrêt d'urgence sur chaque page du panel et sur le serveur.

## Développer

```bash
cd engine && pip install -e ".[dev]" && ruff check . && pytest      # moteur
cd web && npm ci && npm test && npm run build                      # panel
```

Chaque pull request exécute les tests, la construction, un cycle de sauvegarde/restauration et la détection de secrets.
