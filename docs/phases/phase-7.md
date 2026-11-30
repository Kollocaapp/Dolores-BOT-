# Phase 7 — Sécurité et sauvegardes

**Statut :** livrée et testée. **Deux étapes de ton côté** pour activer les sauvegardes (secret et premier lancement).

## Critère de passage (cahier, section 14)

| Critère | Résultat |
|---|---|
| Restauration réussie sur une base de test | Validé : cycle complet sauvegarde chiffrée → restauration dans une base vide → comparaison table par table à la source (6 migrations, 15 tables avec RLS, mêmes nombres de lignes). Rejoué **à chaque pull request** par la CI. Le test sur la vraie sauvegarde de Supabase se fait après ton premier lancement (voir plus bas). |
| Aucun secret détecté | Validé : gitleaks sur tout l'historique et les fichiers, à chaque pull request. |

## Sauvegardes

| Élément | Choix |
|---|---|
| Fréquence | Tous les jours à 03:17 UTC (`.github/workflows/backup.yml`) |
| Contenu | Schémas `public` et `nexus_meta`, format `pg_dump` personnalisé |
| Chiffrement | AES-256 (openssl, PBKDF2, 600 000 itérations), jamais écrit en clair sur le disque |
| Stockage | Artefact du dépôt privé GitHub, conservé **30 jours** (gratuit, sans carte) |
| Exclus | Mots de passe des comptes (schéma `auth`) et table `profiles` : les rôles se rattribuent par le SQL de `docs/phases/phase-3.md` |
| Garde-fous | Une sauvegarde de moins de 1 Ko est rejetée ; une restauration refuse toute base cible non vide |

**Décision D14 (stockage des sauvegardes) :** artefacts GitHub chiffrés. Solution gratuite et sans nouveau compte. Limite : 30 jours de recul et dépendance à GitHub. Un stockage externe pourra s'ajouter plus tard.

## Test de restauration mensuel

`.github/workflows/restore-test.yml`, le 1er de chaque mois : télécharge la dernière sauvegarde, la restaure dans une base vide et vérifie migrations, RLS et tables. Une sauvegarde jamais restaurée n'est pas une sauvegarde.

## Ce que tu fais

1. **Créer le secret `NEXUS_BACKUP_PASSPHRASE`** : https://github.com/Kollocaapp/Dolores-BOT-/settings/secrets/actions → *New repository secret*. Valeur : une phrase **d'au moins 20 caractères**, par exemple 5 ou 6 mots sans lien entre eux. **Garde-en une copie dans un gestionnaire de mots de passe : sans elle, les sauvegardes sont illisibles.** Ne la mets pas dans le chat.
2. **Lancer une première fois** : Actions → *Sauvegarde quotidienne (Supabase)* → *Run workflow*. Puis, quand elle a réussi : Actions → *Test de restauration (mensuel)* → *Run workflow* pour valider la restauration de ta vraie base.

## Réglages de sécurité Supabase (à faire dans le tableau de bord)

| Réglage | Où | Valeur |
|---|---|---|
| Inscriptions publiques | Authentication → Sign In / Providers | **Désactivées** |
| Longueur du mot de passe | Authentication → paramètres des mots de passe | **12** minimum |
| Limitation des connexions | Authentication → Rate Limits | Valeurs par défaut conservées ou réduites ; ne jamais les augmenter |
| 2FA par application | Authentication → Multi-Factor | **TOTP activé** |
| Clés API | Project Settings → API | Seule la clé publique (« anon » / « publishable ») sert au panel ; la clé `service_role` (« secret ») ne quitte jamais Supabase |

## Rotation des clés

| Secret | Quand | Comment |
|---|---|---|
| Mot de passe de la base | Si fuite, ou chaque année | Supabase → Project Settings → Database → Reset password, puis mettre à jour `NEXUS_SUPABASE_DB_URL` |
| `NEXUS_BACKUP_PASSPHRASE` | Si fuite | Changer le secret : les anciennes sauvegardes restent lisibles avec l'ancienne phrase, **la conserver** |
| Jeton Telegram | Si fuite | BotFather → révoquer et recréer, puis mettre à jour le secret |
| Clé CoinGecko | Si fuite | Régénérer sur leur site |

## Ce qui protège déjà le projet

- Aucun secret dans le dépôt : gitleaks (historique et fichiers) à chaque pull request ; `.gitignore` dès le premier commit.
- Clés d'API de marché en lecture seule, aucune clé de trading.
- RLS sur toutes les tables, avec au moins une politique, vérifiée par la CI ; 2FA imposée par la base.
- En-têtes de sécurité sur le panel ; message de connexion générique.
- Le moteur n'accepte aucune connexion entrante.
- Arrêt d'urgence, pauses automatiques, alertes (phase 6).

## Vérifications effectuées

| Vérification | Résultat |
|---|---|
| Sauvegarde chiffrée | Fichier illisible sans la phrase ; mauvaise phrase refusée |
| Restauration dans une base vide | 6/6 migrations, 15 tables, lignes identiques à la source |
| Écart introduit volontairement (ligne supprimée, ligne ajoutée) | Détecté, code d'erreur |
| Base cible non vide | Restauration refusée |
| Moteur, panel | 209 et 12 tests réussis |

## Limites connues

- **Poids du quota gratuit** : les sauvegardes quotidiennes s'accumulent (environ 175 Ko aujourd'hui, grossissant avec les bougies). À surveiller face aux 500 Mo de stockage gratuit de GitHub.
- **Comptes** : les comptes Supabase Auth ne sont pas dans la sauvegarde ; Supabase les conserve, et les rôles se rattribuent.
- **Version de PostgreSQL** : le client 17 est installé en CI ; si Supabase passe à une version plus récente, ajuster le workflow.
