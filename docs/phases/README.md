# État d'avancement (1er décembre 2026)

> **Mise à jour du 5 décembre 2026** : le moteur tourne en production. Ce qu'il a fait, les correctifs et la refonte de la scène des agents sont dans `suivi-production.md`.

| Phase | Contenu | État |
|---|---|---|
| 0 | Fondations | Validée |
| 1 | Données et backtest | Validée |
| 2 | Simulation | Code livré ; **test de 7 jours en attente du serveur** |
| 3 | Comptes, 2FA, rôles | Livrée ; deux comptes administrateurs créés |
| 4 | Panel | Livrée et en ligne ; test de connexion 2FA réel à faire par les deux utilisateurs |
| 5 | Agents décisionnels | Validée |
| 6 | Surveillance | Validée (5 scénarios de pause, arrêt d'urgence mesuré à 5,3 s) |
| 7 | Sécurité et sauvegardes | Validée (sauvegarde et restauration réelles réussies) |
| 8 | Mise en production | Panel en ligne ; **moteur : kit prêt, en attente du serveur** (`docs/serveur.md`) |
| 9 | PWA et notifications | Livrée ; **installation iPhone et Android à tester sur tes appareils** |
| 10 | IA locale | **Reportée** : optionnelle, demande un matériel puissant que tu n'as pas |
| 11 | Validation (3 mois) | À lancer dès que le moteur tourne ; `nexus-engine report` mesure l'avancement |

## Ce qui reste à faire

1. **Serveur du moteur** : suivre `docs/serveur.md`. C'est le seul vrai blocage.
2. **Test de connexion 2FA** par les deux utilisateurs sur le panel.
3. **Installation du PWA** sur un iPhone et un Android.
4. **Notifications** : une fois le serveur prêt, générer la paire de clés sur le serveur et l'ajouter (`docs/phases/phase-9.md`).
5. **3 mois de simulation**, puis analyse des performances.
