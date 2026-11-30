# Mise en service des comptes (état du 1er décembre 2026)

## Constaté sur le projet Supabase NEXUS-BOT

| Point | État |
|---|---|
| Migrations appliquées | 6 sur 6 (la 7e, `pending_accounts`, arrive avec la PR de correction) |
| Comptes existants | 0 |
| Inscriptions publiques | **Ouvertes** (`disable_signup = false`) : à fermer, voir ci-dessous |
| Avertissements de sécurité Supabase | 2, acceptés : `app_role()` et `own_portfolio()` sont appelables par un utilisateur connecté, mais ne renvoient que son propre rôle ou portefeuille ; les règles d'accès en ont besoin |

## Ce que fait la base, quoi qu'il arrive

Un compte neuf est `pending` : aucune lecture, aucune commande. Même si les inscriptions restent ouvertes, un inconnu ne peut rien voir.

## Ce que toi seul peux faire (tableau de bord Supabase, projet NEXUS-BOT)

Ces réglages ne sont pas modifiables depuis les outils de Claude.

1. **Fermer les inscriptions** : *Authentication → Sign In / Providers* → désactiver **Allow new users to sign up**. Enregistrer.
2. **Mot de passe de 12 caractères minimum** : *Authentication → Sign In / Providers → Email* (ou *Password security*) → **Minimum password length : 12**.
3. **2FA par application** : *Authentication → Multi-Factor* → vérifier que **TOTP** est activé.
4. **Créer les deux comptes** : *Authentication → Users → Add user → Create new user*, avec la case **Auto Confirm User** cochée. Chaque personne choisit son mot de passe (12 caractères ou plus), qui ne passe jamais par le chat ni par Claude.
5. **Prévenir Claude** une fois les deux comptes créés : il lit les adresses, te demande qui est l'administrateur, attribue les rôles et les portefeuilles, puis vérifie qu'aucun compte n'est resté `pending`.

## Ensuite, sur le panel (https://nexus-panel-kolloca.vercel.app)

Chaque personne se connecte, scanne le QR code avec une application d'authentification, et saisit son code. C'est le test de connexion réelle de la phase 4.
