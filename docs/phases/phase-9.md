# Phase 9 — PWA et notifications

**Statut :** livrée et testée dans un navigateur de test. **Le critère de passage, l'installation sur un vrai iPhone et un vrai Android, reste à faire par toi.**

## Critère de passage (cahier, section 14)

| Critère | Résultat |
|---|---|
| Installation testée sur iPhone et Android | **À faire sur tes appareils** (guide ci-dessous). Validé en navigateur : Chrome ne signale aucune erreur d'installabilité. |

## Ce qui est livré

| Élément | Emplacement |
|---|---|
| Manifeste (nom, icônes, mode application, couleurs) | `web/public/manifest.webmanifest` |
| Icônes 192, 512, « maskable » et icône Apple | `web/public/icons/` |
| Service worker : installation, hors connexion, notifications | `web/public/sw.js` |
| Page « Pas de connexion » | `web/public/offline.html` |
| Activation des notifications dans **Sécurité** | `web/components/PushSettings.tsx`, `web/lib/push.ts` |
| Envoi des alertes en notification | `engine/src/nexus_engine/monitoring/push.py` |
| Abonnements des appareils (RLS) | `supabase/migrations/20261206090000_push.sql` |
| Génération des clés | `nexus-engine vapid` |

## Sécurité

- **Aucune donnée en cache** : le service worker ne conserve que l'interface et la page hors connexion. Les données (Supabase) ne sont jamais interceptées ni stockées sur l'appareil.
- **Abonnements** : la base n'accepte que ceux d'un compte avec rôle et 2FA validée ; chacun ne voit et ne supprime que les siens. Un compte `pending` ne peut pas s'abonner.
- **Liens des notifications** : un lien qui ne mène pas vers le panel est remplacé par la page d'état, à la réception et au clic.
- **Clés** : la clé publique VAPID est dans Vercel. La clé **privée** reste secrète, uniquement côté moteur, et n'est jamais journalisée (testé), de même que les points d'accès des appareils.

## Notifications : ce qui est envoyé

Chaque alerte du moteur : pause ou arrêt, perte journalière, sources en panne, changement de rôle. Les notifications partent en même temps que Telegram, s'il est configuré. Un canal en panne n'empêche pas l'autre. Un abonnement expiré est supprimé automatiquement.

## Installer l'application sur ton appareil

**iPhone (Safari obligatoire)**
1. Ouvre https://nexus-panel-kolloca.vercel.app dans **Safari**.
2. Appuie sur **Partager**, puis **Sur l'écran d'accueil**, puis **Ajouter**.
3. Ouvre NEXUS **depuis l'icône** de l'écran d'accueil (pas depuis Safari).
4. Connecte-toi, puis *Sécurité → Notifications → Activer sur cet appareil*, et autorise.

Sur iPhone, les notifications n'existent que pour l'application installée (iOS 16.4 ou plus récent).

**Android (Chrome)**
1. Ouvre le panel dans **Chrome**.
2. Menu ⋮, puis **Installer l'application** (ou **Ajouter à l'écran d'accueil**).
3. Ouvre NEXUS depuis l'icône, connecte-toi, puis *Sécurité → Notifications → Activer*.

## Pour que les notifications arrivent réellement

1. **Un serveur pour le moteur** : c'est lui qui envoie. Sans lui, rien ne part.
2. **La clé privée** (`NEXUS_VAPID_PRIVATE_KEY`) dans la configuration du moteur, avec celle des autres secrets.

## Vérifications effectuées

| Vérification | Résultat |
|---|---|
| Chrome : erreurs d'installabilité | Aucune |
| Service worker | Activé, portée sur tout le site |
| Hors connexion | Page d'explication affichée |
| Contenu du cache | Interface seulement, aucune donnée |
| Notifications (code du service worker exécuté en test) | Titre et texte tronqués, lien piégé remplacé, message brut accepté |
| Abonnements en base | 4 tests : abonnement propre, falsification refusée, compte `pending` refusé, suppression des siens seulement |
| Moteur | 226 tests ; panel : 22 tests, construction OK |

## Non testé

- **Installation sur un vrai iPhone et un vrai Android.**
- **Réception d'une vraie notification** : elle demande un service de notification réel, des appareils réels et le moteur en marche. Le code d'envoi et celui de réception sont testés séparément, mais pas de bout en bout.
