# Phase 8 — Mise en production (partie panel)

**Statut :** panel en ligne sur Vercel. **Moteur : toujours sans serveur** (Oracle bloqué par la carte bancaire), donc la phase 8 n'est pas terminée.

## Critère de passage (cahier, section 14)

| Critère | Résultat |
|---|---|
| Redémarrage automatique testé | **À faire** : il concerne le moteur, qui n'a pas encore de serveur. Le redémarrage automatique du conteneur est testé en local (phase 0). |
| Démarrage du compteur de 7 jours | **À faire**, dès que le moteur tourne sur une machine allumée en continu. |

## Panel sur Vercel

| Élément | Valeur |
|---|---|
| Adresse | https://nexus-panel-kolloca.vercel.app |
| Projet | `nexus-panel`, équipe Vercel « Kolloca » |
| Source | Dépôt `Kollocaapp/Dolores-BOT-`, dossier `web`, branche `main` |
| Déploiement | Automatique à chaque envoi : `main` en production, les autres branches en aperçu |
| Node | 22 (comme les tests) |
| Variables | `NEXT_PUBLIC_SUPABASE_URL` et `NEXT_PUBLIC_SUPABASE_ANON_KEY` (clé publique « publishable »), production et aperçu |
| Protection Vercel | Aperçus protégés par la connexion Vercel ; **production publique**, protégée par la connexion du panel (mot de passe, 2FA) et par les règles de la base |

Vérifié en ligne : page de connexion affichée, en-têtes de sécurité présents, connexion avec de fausses informations refusée par Supabase (message générique, aucune erreur dans le navigateur).

Aucune clé secrète n'est dans Vercel : ni le mot de passe de la base, ni la clé `service_role`.

## Points d'attention

- **Production publique :** l'adresse du panel est accessible à tout le monde, mais sans connexion avec 2FA, aucune donnée ne s'affiche et la base renvoie des résultats vides. La page de connexion est la seule chose visible.
- **Équipe « Kolloca » :** le cahier prévoit une infrastructure indépendante de Kolloca. Le projet `nexus-panel` est séparé des autres projets de l'équipe, mais partage son compte. À revoir si une équipe dédiée est créée.
- **Aperçus :** protégés par Vercel ; une personne sans accès à l'équipe ne peut pas les ouvrir.

## Reste à faire

1. **Serveur du moteur** : ordinateur allumé en continu, ou serveur payant ou Oracle quand une carte sera disponible.
2. **Réglages Supabase de la phase 3** et création des deux comptes, pour tester la connexion avec 2FA sur le panel en ligne.
3. **Test réel** : chaque utilisateur se connecte et active sa 2FA (critère de la phase 4).
