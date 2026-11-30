# Phase 4 — Panel minimal

**Statut :** panel livré, testé et construit. **Critère de connexion réelle non encore vérifié** : il faut le panel en ligne et les comptes créés dans Supabase.

## Critère de passage (cahier V1.1, section 14)

| Critère | Résultat |
|---|---|
| Les deux utilisateurs se connectent avec 2FA | **À faire** : panel en ligne (Vercel) et réglages Supabase de la phase 3 nécessaires. Le parcours connexion → activation 2FA → code est codé et vérifié dans un navigateur avec une session simulée. |
| Données affichées identiques au journal | Validé par test automatisé : les valeurs affichées sont celles écrites par le moteur, sans recalcul ni reformulation. |

## Ce qui a été livré

| Élément | Emplacement |
|---|---|
| Connexion, activation de la 2FA (QR code), code à chaque connexion | `web/components/AuthGate.tsx`, `web/lib/auth.tsx` |
| 8 pages V1 en lecture seule, rafraîchies toutes les 30 s | `web/app/` |
| Lectures Supabase (toutes filtrées par la RLS) | `web/lib/data.ts` |
| Fonctions de présentation pures, testées | `web/lib/views.ts`, `web/lib/views.test.ts` |
| En-têtes de sécurité (pas d'intégration dans un cadre, pas de détection de type) | `web/next.config.ts` |
| Paramètres réels du moteur publiés au démarrage | `engine/src/nexus_engine/main.py` (`engine_parameters`) |
| Job CI du panel : tests et construction | `.github/workflows/ci.yml` |

## Pages

| Page | Contenu |
|---|---|
| Tableau de bord | État du robot, derniers cours, valeur et résultat des portefeuilles, dernières décisions, dernier backtest |
| Marché | Cours des 72 dernières heures, variation, plus haut et plus bas, source et horodatage |
| Portefeuilles | Capital, valeur, résultat, positions ouvertes (avec stop-loss) et fermées |
| Opérations | Explication de chaque décision, ordres simulés avec prix et frais |
| État du système | Battement de cœur, fraîcheur des cours par source, anomalies de données |
| Journaux | Tous les événements, filtres erreurs, pauses, démarrages |
| Sécurité | Compte, rôle, 2FA ; historique des changements de rôle pour l'admin |
| Paramètres | Valeurs réellement utilisées par le moteur |

## Sécurité

- **Aucun secret dans le panel** : seule la clé publique (« anon ») est utilisée. Elle est faite pour le navigateur ; la protection repose sur la RLS et la 2FA imposées par la base (phase 3).
- **Sans 2FA validée, aucune donnée** : le panel n'affiche que l'écran de connexion, et la base renverrait de toute façon des résultats vides.
- **Message d'erreur générique** à la connexion : il ne révèle pas si une adresse existe.
- **Mot de passe de 12 caractères** exigé par le formulaire (et à régler dans Supabase).

## Vérifications effectuées

| Vérification | Résultat |
|---|---|
| Typage TypeScript strict | OK |
| `npm test` | 11 tests de cohérence réussis |
| `npm run build` | OK, 8 pages, environ 175 ko de JavaScript par page |
| Navigateur, écran d'iPhone, session 2FA simulée | Les 8 pages s'affichent, aucune erreur |
| Session sans 2FA | Seul l'écran de code s'affiche |
| Sans session | Seul l'écran de connexion s'affiche |
| En-têtes de sécurité | Présents |
| Moteur (paramètres publiés) | 164 tests réussis |

## Choix effectués

- **Lecture côté navigateur** avec la session de l'utilisateur, plutôt qu'un serveur intermédiaire : aucune clé privée à protéger, la RLS fait foi.
- **Rafraîchissement toutes les 30 secondes** au lieu de Supabase Realtime, plus simple et suffisant pour cette phase.
- **Composants écrits à la main avec Tailwind** plutôt que shadcn/ui et Motion : peu de composants, aucune animation nécessaire.
- **Graphique en SVG simple**, sans bibliothèque.
- **Bouton d'arrêt d'urgence absent** : il demande la table `commands` lue par le moteur, prévue en phase 6.

## Reste à faire

1. **Réglages Supabase de la phase 3** : fermer les inscriptions, mot de passe de 12 caractères, TOTP, créer les deux comptes, attribuer les rôles (voir `docs/phases/phase-3.md`).
2. **Mettre le panel en ligne** pour le tester depuis un téléphone (Vercel, gratuit). Le cahier prévoit la mise en ligne en phase 8 ; la proposer dès maintenant est un écart à valider.
3. **Test réel** : chaque utilisateur se connecte, active la 2FA, et vérifie que les données s'affichent.
