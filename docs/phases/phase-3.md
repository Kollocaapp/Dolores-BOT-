# Phase 3 — Comptes, 2FA et rôles

**Statut :** côté base livré et testé (162 tests). Démarrée **avant la validation de la phase 2**, à la demande d'Andreas : le test de 7 jours attend un hôte permanent, et la phase 3 n'en dépend pas.

## Critère de passage (cahier V1.1, section 14, ligne mise à jour)

| Critère | Résultat |
|---|---|
| Sans 2FA ou sans compte, aucune donnée lisible | Validé par test |
| Aucune écriture possible par les utilisateurs dans les tables du moteur | Validé par test (y compris `TRUNCATE`, qui contourne la RLS) |
| Rôles modifiables par un admin seulement, avec la 2FA, et tracés | Validé par test |
| Connexion réelle des deux utilisateurs avec 2FA | **Reporté en début de phase 4** : il faut la page de connexion du panel pour activer la 2FA (voir cahier, section 0, ligne 15) |

## Ce qui a été livré

| Élément | Emplacement |
|---|---|
| Profils et rôles (`admin`, `user`, `readonly`), historique d'audit | `supabase/migrations/20261202090000_accounts.sql` |
| Profil `readonly` créé automatiquement à chaque nouveau compte, y compris pour les comptes déjà existants | même migration |
| Politiques RLS sur les 12 tables | même migration |
| Contrôle renforcé : chaque table doit avoir la RLS **et** au moins une politique | `supabase/scripts/check_rls.sh` |
| Simulation de Supabase pour la base locale et la CI (jamais sur le vrai projet) | `supabase/tests/supabase_shim.sql` |
| Tests des règles d'accès | `engine/tests/test_rls_integration.py` |

## Règles d'accès

| Qui | Lecture | Écriture |
|---|---|---|
| Visiteur non connecté | Rien (aucun droit) | Rien |
| Connecté **sans** 2FA validée | Rien | Rien |
| Connecté avec 2FA, sans profil | Rien | Rien |
| Compte neuf (rôle `pending`), même avec 2FA | Rien, pas même son profil | Rien |
| `readonly` ou `user` avec 2FA | Toutes les données du moteur, son propre profil | Rien |
| `admin` avec 2FA | Tout, dont tous les profils et l'historique d'audit | Rôle et portefeuille des profils uniquement |
| Moteur (propriétaire des tables) | Tout | Tout |

La 2FA est vérifiée **par la base** : chaque lecture exige le niveau `aal2` dans le jeton de session. Même un panel mal codé ne pourrait pas contourner cette règle.

Les rôles `user` et `readonly` ont aujourd'hui les mêmes droits, car il n'existe encore aucune action utilisateur. La différence apparaîtra avec les commandes du panel (phases 4 et 6) : un `user` pilotera son propre portefeuille.

## Ce que tu fais dans Supabase

Les emplacements exacts dans l'interface peuvent changer : cherche les intitulés indiqués.

1. **Appliquer la migration** : après fusion, lance **Actions → Supabase (migrations et RLS)**. Si l'étape « Appliquer les migrations » échoue, envoie-moi le message d'erreur : Supabase peut restreindre les déclencheurs sur `auth.users`.
2. **Fermer les inscriptions publiques** : *Authentication → Sign In / Providers*, désactiver **Allow new users to sign up**. Seul un admin crée des comptes.
3. **Mot de passe de 12 caractères minimum** : *Authentication*, réglages des mots de passe (**Minimum password length** : 12).
4. **2FA par application (TOTP)** : *Authentication → Multi-Factor*, vérifier que **TOTP** est activé.
5. **Créer les deux comptes** : *Authentication → Users → Add user → Create new user*. Chaque personne choisit son mot de passe ; ne l'envoie jamais dans le chat.
6. **Attribuer les rôles** : dans *SQL Editor*, remplace les deux adresses puis exécute :

```sql
update public.profiles p
set role = 'admin', portfolio_id = 'utilisateur-1'
from auth.users u
where u.id = p.user_id and u.email = 'ADRESSE_ADMIN';

update public.profiles p
set role = 'user', portfolio_id = 'utilisateur-2'
from auth.users u
where u.id = p.user_id and u.email = 'ADRESSE_DEUXIEME_UTILISATEUR';
```

La 2FA s'activera depuis la page de connexion du panel (phase 4). D'ici là, les comptes existent mais ne voient aucune donnée, ce qui est le comportement voulu.

## Vérifications effectuées

| Vérification | Résultat |
|---|---|
| `ruff check`, `ruff format --check` | OK |
| `pytest` | 162 réussis, dont 16 sur les règles d'accès |
| 4 migrations sur base neuve, deux fois | Idempotent |
| Contrôle RLS renforcé | 12 tables, toutes avec RLS et politique |
| Profil créé pour un compte antérieur à la migration | `readonly` |
| Moteur réel avec les nouvelles règles | Aucune erreur |

## Choix effectués

- **2FA imposée par la base** plutôt que par le panel seul.
- **Rôle par défaut `pending`** (depuis la migration `20261205090000`) : un compte nouvellement créé ne voit rien tant qu'un admin ne lui a pas attribué un rôle. Avant, le rôle par défaut était `readonly`, qui lit tout : avec les inscriptions publiques ouvertes, n'importe qui pouvait lire les données après avoir activé sa propre 2FA.
- **Seules deux colonnes modifiables** (`role`, `portfolio_id`), et par un admin uniquement.
- **`TRUNCATE` retiré explicitement** : il n'est pas filtré par la RLS.
- **Pas d'adresse e-mail copiée dans `profiles`** : elle reste dans `auth.users`, pour limiter les données personnelles (RGPD).

## Points ouverts

- **Invitations par lien (48 h)** : elles redirigent vers le site, donc elles arrivent avec le panel. Supabase peut plafonner la durée du lien à moins de 48 h (à vérifier).
- **Dernier admin** : rien n'empêche encore un admin de retirer son propre rôle. À traiter avec la gestion des utilisateurs (V2).
- **Phase 2** : le test de 7 jours reste à faire dès qu'un hôte permanent est disponible.
