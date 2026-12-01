# NEXUS — Cahier des charges V1.1

Date : 30 novembre 2026 · Remplace la V1.0 · Propriétaire : Andreas

> **Statut :** cadre validé pour démarrer la phase 0. Les valeurs chiffrées sont des **défauts proposés**, à confirmer (section 17). Rien dans ce document n'autorise un passage au trading réel.

---

## 0. Journal des corrections (V1.0 → V1.1)

| # | Problème dans la V1.0 | Correction en V1.1 |
|---|---|---|
| 1 | Les exigences de sécurité sont « obligatoires avant mise en ligne », mais la sécurité était en phase 8, après la mise en production (phase 7). | Sécurité et sauvegardes en phase 7, avant la mise en production (phase 8). |
| 2 | Le panel (phase 3) était développé avant l'authentification (phase 4). | Authentification et 2FA en phase 3 ; panel ensuite, déployé seulement après validation de l'authentification. |
| 3 | Les agents *Security* et *System*, marqués V1, n'apparaissaient dans aucune phase. | Ils sont dans la phase 6 (Surveillance). |
| 4 | Le *Strategy Agent* et le *Portfolio Agent* étaient mal rattachés au plan. | Strategy en phase 5, Portfolio en phase 5. |
| 5 | Une API FastAPI était prévue entre le panel et le moteur, ce qui impose un domaine et un HTTPS public sur le serveur. | Pas d'API en V1. Supabase sert de canal : le moteur pousse son état et lit une table `commands`. Aucune connexion entrante sur le serveur. |
| 6 | Binance était une source prévue, mais l'accès renvoie HTTP 451 (indisponible pour raisons légales) depuis l'environnement testé. | Binance est retirée. |
| 7 | TradingView était listé comme source, alors qu'il n'a pas d'API publique gratuite de données. | Retiré comme source. Les graphiques utilisent une bibliothèque open source. |
| 8 | Aucun canal d'alerte n'était défini, alors que la surveillance et la pause automatique en dépendent. | Canal V1 : Telegram (à confirmer). Push PWA en phase 9. |
| 9 | Les invitations (section 9) étaient en V1, mais la page de gestion des utilisateurs était en V2. | V1 : invitation via le tableau de bord Supabase. Page dédiée en V2. |
| 10 | La comparaison aux références (buy & hold, aléatoire) était exigée en V1, mais la page « Analyses et statistiques » était en V2. | Comparaison affichée dans le tableau de bord en V1 ; la page dédiée reste en V2. |
| 11 | L'activation des agents était un contrôle V1, mais la page « Agents intelligents » était en V2. | Activation dans les paramètres en V1 ; la page dédiée reste en V2. |
| 12 | Un portefeuille « par utilisateur » et « deux portefeuilles » étaient décrits sans règle claire. | Un portefeuille par utilisateur. Signaux communs, paramètres propres à chaque portefeuille. |
| 13 | Les phases n'avaient pas de critères mesurables pour la sécurité et la restauration. | Critères précisés en section 14. |
| 14 | *(Phase 1)* CoinGecko était la source principale de bougies, mais son offre gratuite donne un prix agrégé, sans bougies d'une minute avec volume. | Bougies : Coinbase (principale) et Kraken (secours, 720 dernières bougies seulement). CoinGecko devient le prix de référence du contrôle croisé. |
| 15 | *(Phase 3)* Le critère « connexion et 2FA testés avec les deux utilisateurs » suppose une page de connexion, qui fait partie du panel (phase 4). | Phase 3 : 2FA imposée par la base (aucune lecture sans session `aal2`), rôles, règles d'accès testées automatiquement. Le test de connexion réelle des deux utilisateurs devient le premier critère de la phase 4. |

---

## 1. Présentation

| Élément | Valeur |
|---|---|
| Nom | NEXUS (provisoire). Le dépôt s'appelle `Dolores-BOT-`. |
| Utilisateurs | 2 personnes en V1 : Andreas (administrateur) et un second utilisateur. Extensible sans changer l'architecture. |
| Disponibilité visée | 24 h/24, 7 j/7 |
| Plateformes | Navigateur (ordinateur), iPhone et Android via PWA |
| Devise | EUR |
| Budget initial | 0 à 20 € |
| Budget mensuel | 0 à 20 € |
| Mode | **Simulation uniquement.** Aucun fonds réel, aucune clé de trading. |
| Objectif | Analyser le marché en continu, simuler des décisions, surveiller les risques, expliquer chaque décision. |

Principes : fiabilité, sécurité, transparence, maîtrise des coûts. Le projet **ne promet aucune rentabilité**.

---

## 2. Périmètre

### 2.1 Inclus en V1

- Collecte des bougies (cours, volumes) depuis Coinbase (source principale) et Kraken (secours), avec contrôle croisé par le prix de référence CoinGecko.
- 2 paires : **BTC/EUR** et **ETH/EUR** (à confirmer). Une 3e paire reste possible.
- Backtest reproductible sur historique, comparé à buy & hold et à une stratégie aléatoire.
- Deux portefeuilles fictifs (un par utilisateur), avec frais et glissement simulés.
- Journal des décisions, avec explication en langage clair.
- Panel web : tableau de bord, marché, portefeuilles, opérations, état des serveurs, journaux techniques, centre de sécurité, paramètres.
- Deux comptes avec mot de passe fort et 2FA TOTP obligatoire.
- Agents V1 : NEXUS Core, Market, Strategy, Risk, Buy, Sell, Portfolio, Security (basique), System.
- Surveillance, pause automatique, arrêt d'urgence, alertes Telegram.
- Application installable (PWA).

### 2.2 Hors périmètre V1

- Trading réel et clés d'API avec droit de trading.
- Binance et TradingView comme sources de données.
- Plus de 3 paires.
- News Agent et analyse de l'actualité par Grok (V2).
- Report Agent (V2).
- Learning Agent (V3).
- Pages V2 du panel : Agents intelligents, Analyses et statistiques, Notifications, Gestion des utilisateurs.
- Applications natives iOS, Android ou bureau.
- Apprentissage automatique avancé.

---

## 3. Fonctionnement du moteur

Le moteur exécute une itération **toutes les 60 secondes** (défaut). Chaque itération suit ces étapes :

1. Récupération des cours, volumes et bougies.
2. Contrôle de qualité : valeurs manquantes, aberrantes, décalages horaires, données obsolètes (plus de 60 secondes).
3. Analyse technique par le Market Agent.
4. Comparaison des stratégies par le Strategy Agent.
5. Consolidation des analyses par le NEXUS Core.
6. Évaluation des risques et veto éventuel par le Risk Agent.
7. Décisions simulées par les Buy et Sell Agents, avec explication.
8. Mise à jour des deux portefeuilles (frais et glissement inclus).
9. Enregistrement de chaque opération et de sa justification.
10. Surveillance continue : anomalie détectée → pause automatique et alerte.

**Règles :**
- **Idempotence :** chaque ordre simulé a une clé unique `(itération, paire, action, portefeuille)`, enforcée par une contrainte en base. Relancer une itération ne crée jamais un doublon.
- **Délai :** une donnée de plus de 60 secondes n'est jamais utilisée pour une décision.
- **Exécution :** un ordre est simulé au prix de la **bougie suivante**, jamais au prix ayant déclenché le signal.
- **Reprise :** l'état du moteur est stocké en base ; un redémarrage reprend sans perte.
- **Santé :** le moteur écrit un battement de cœur (heartbeat) à chaque itération.

---

## 4. Agents

Chaque agent a un rôle unique et des entrées/sorties définies. Les agents sont des modules du moteur (pas des services séparés). Ils échangent des messages JSON validés, et chaque message est journalisé.

| Agent | Rôle | Entrées | Sorties | Version | Phase |
|---|---|---|---|---|---|
| NEXUS Core | Coordination et ordre des étapes | Statut des agents | Cycle d'itération validé | V1 | 5 |
| Market Agent | Analyse technique | Prix, volumes, historiques | Signaux par paire avec score de confiance | V1 | 5 |
| Strategy Agent | Comparaison des stratégies et références | Résultats des portefeuilles | Classement, écarts vs buy & hold et aléatoire | V1 | 5 |
| Risk Agent | Surveillance des risques et veto | Positions, signaux, limites | Autorisation ou refus, avec motif | V1 | 5 |
| Buy Agent | Achats simulés | Signaux validés par le Risk Agent | Ordres simulés | V1 | 5 |
| Sell Agent | Ventes simulées | Positions ouvertes, signaux de sortie | Ordres simulés | V1 | 5 |
| Portfolio Agent | Gestion des portefeuilles fictifs | Ordres exécutés, cours | Soldes, valeurs, gains et pertes | V1 | 5 |
| System Agent | Surveillance du moteur et du serveur | Ressources, latence, heartbeat | Alertes, état | V1 | 6 |
| Security Agent | Surveillance de base | Journaux d'accès, erreurs répétées | Alertes | V1 (basique) | 6 |
| News Agent | Analyse de l'actualité | Flux d'actualités | Résumé et sentiment par paire | V2 | — |
| Report Agent | Rapports périodiques | Données consolidées | Rapports | V2 | — |
| Learning Agent | Évaluation des décisions passées | Historique et résultats | Rapports d'évaluation | V3 | — |

**Règle absolue :** aucun agent ne passe d'ordre directement. Tout ordre passe par le **Risk Agent**, puis par le **Portfolio Agent**.

---

## 5. Données de marché

| Source | Usage | Accès | Statut |
|---|---|---|---|
| Coinbase | **Source principale des bougies** (1 min à 1 jour, historique long) | Public, sans clé | Utilisé (phase 1) |
| Kraken | Bougies de secours et contrôle croisé (720 dernières bougies seulement) | Public, sans clé | Utilisé (phase 1) |
| CoinGecko | Prix agrégé de référence pour le contrôle croisé | Sans clé ; clé démo gratuite facultative | Utilisé (phase 1). Quotas à surveiller. |
| Binance | — | — | **Retirée** (HTTP 451 depuis l'environnement testé) |
| TradingView | — | — | **Retiré** (pas d'API publique gratuite de données) |

### Données stockées
- Prix, volume, horodatage, bougies (ouverture, plus haut, plus bas, clôture) par paire et par intervalle.
- Intervalle de décision : 1 minute. Backtest : bougies d'une heure sur 90 jours par défaut.
- Les deux sources de bougies sont stockées ; le choix de la source (principale, ou secours si elle manque) se fait à la lecture.
- Volume estimé : environ 5 800 lignes par jour pour 2 paires et 2 sources en bougies d'une minute (à surveiller face au quota gratuit de Supabase).
- Le cache local limite les appels aux API.

### Règles de repli
- Source indisponible plus de **5 minutes** : bascule sur la source de secours.
- Écart de prix supérieur à **1 %** (défaut, configurable) entre deux sources : alerte.
- Valeur aberrante, manquante ou obsolète : **jamais utilisée** pour une décision.

---

## 6. Simulation et portefeuilles fictifs

Chaque utilisateur dispose d'un **portefeuille fictif** : solde, historique et statistiques propres. Les **signaux sont communs** ; les **paramètres** (capital, seuils, stop-loss) sont propres à chaque portefeuille.

| Paramètre | Défaut proposé | Modifiable |
|---|---|---|
| Capital fictif | 1 000 € | Oui |
| Frais de transaction | 0,6 % par ordre (à valider sur les grilles publiques) | Oui |
| Glissement de prix | 0,1 % | Oui |
| Taille maximale par position | 20 % du portefeuille | Oui |
| Stop-loss | Obligatoire sur chaque position, 5 % par défaut | Oui |
| Perte journalière maximale | 5 % du portefeuille → pause jusqu'à reprise manuelle | Oui |

### Règles
- Chaque décision enregistre : signal, agents consultés, avis du Risk Agent, prix, frais, glissement, motif.
- Les performances sont comparées à deux références : **buy & hold** et **stratégie aléatoire** (graine fixe, donc reproductible).
- **Reproductibilité :** un backtest relancé sur les mêmes données (snapshot haché) donne exactement le même résultat.

---

## 7. Intelligence artificielle

Le cœur du moteur utilise des **règles Python**, sans IA générative. Les modèles sont des compléments optionnels.

| Outil | Rôle | Exécution | Obligatoire en V1 |
|---|---|---|---|
| Règles Python | Indicateurs, décisions de base | Serveur | Oui |
| Qwen via Ollama | Raisonnement sur résumés de marché | Serveur | Non, phase 10, conditionné au matériel |
| DeepSeek via Ollama | Analyse complémentaire | Serveur | Non, phase 10 |
| Grok | Analyse facultative de l'actualité | API payante | Non (V2) |
| Claude Code | Développement et maintenance | Poste de développement | Non, n'est pas utilisé par le moteur |

**Contrôles :**
- Toute réponse d'IA respecte un schéma JSON. Une réponse invalide est rejetée et journalisée.
- Une IA ne passe jamais d'ordre : sa sortie n'est qu'un **signal** soumis au Risk Agent.
- Délai maximal par appel. Au-delà, le moteur continue avec les règles seules.
- Aucune clé, phrase de récupération ou donnée personnelle n'est envoyée à un modèle.

---

## 8. Panel administrateur

**Style :** moderne, professionnel, minimaliste, responsive (inspiration Vercel, Linear, Supabase).
**Stack :** Next.js, TypeScript, Tailwind CSS, shadcn/ui, Motion, hébergé sur Vercel. Données lues dans Supabase (RLS, Realtime).

### 8.1 Pages

| Page | Contenu | Version |
|---|---|---|
| Tableau de bord | Valeur des portefeuilles, gains et pertes, comparaison aux références, état du robot | V1 |
| Marché | Cours, graphiques interactifs, historique | V1 |
| Portefeuilles | Soldes, positions, valeur, historique | V1 |
| Opérations | Ordres simulés, explication de chaque décision | V1 |
| État des serveurs | Disponibilité, ressources, latence, heartbeat | V1 |
| Journaux techniques | Erreurs et événements | V1 |
| Centre de sécurité | Connexions, alertes, état de la 2FA | V1 |
| Paramètres | Capital, seuils, frais, activation de chaque agent | V1 |
| Agents intelligents | Activité détaillée par agent | V2 |
| Analyses et statistiques | Comparaisons détaillées | V2 |
| Notifications | Préférences d'alertes | V2 |
| Gestion des utilisateurs | Invitations, rôles | V2 |

### 8.2 Contrôles

- **Pilotage du moteur :** démarrer, mettre en pause, reprendre, arrêter. Chaque action écrit une ligne dans la table `commands` ; le moteur la lit toutes les 5 secondes.
- **Arrêt d'urgence :** bouton accessible depuis chaque page, sans confirmation multiple. Il doit prendre effet en moins de 10 secondes. Une commande locale `nexus stop` existe aussi sur le serveur.
- Consulter les erreurs.

### 8.3 Exigences d'interface

- Chaque décision est affichée avec son explication en langage clair.
- Chaque graphique indique l'horodatage et la source des données.
- Aucun contenu sensible affiché sans authentification.

---

## 9. Comptes et espace partagé

| Rôle | Droits |
|---|---|
| Administrateur | Tous les droits, dont la gestion des utilisateurs et le contrôle du moteur |
| Utilisateur | Consultation de tout, pilotage de son propre portefeuille, consultation des erreurs |
| Lecture seule | Consultation uniquement |

### Fonctionnalités
- Mot de passe de **12 caractères minimum**.
- **2FA TOTP obligatoire** pour tous les comptes.
- **Invitation en V1 :** l'administrateur crée le compte depuis le tableau de bord Supabase (lien d'invitation à usage unique, valable 48 heures). L'interface d'invitation arrive en V2.
- Rôles stockés en base et appliqués par RLS.
- Statistiques communes et individuelles, en temps réel.
- Historique des actions par utilisateur (table d'audit).
- Alertes envoyées aux deux utilisateurs.

Le système doit permettre d'ajouter des utilisateurs plus tard sans changement d'architecture.

---

## 10. Sécurité

Les exigences de cette section sont **obligatoires avant la mise en production (phase 8)**.

### 10.1 Secrets et accès
- Aucune clé, phrase de récupération ou mot de passe dans le dépôt.
- Secrets stockés dans les variables d'environnement, GitHub Secrets ou un fichier `.env` de droits `600` sur le serveur (jamais versionné).
- `.gitignore` configuré dès le premier commit : `.env`, clés, sauvegardes, dumps.
- **Détection de secrets :** `gitleaks` exécuté en CI à chaque pull request. Ne pas dépendre de la fonction native GitHub, qui peut exiger une offre payante sur dépôt privé (à vérifier).
- Clés d'API publiques en lecture seule. **Aucune clé avec droit de trading en V1.**
- 2FA obligatoire pour tous les comptes.

### 10.2 Données et communications
- HTTPS partout (Vercel, Supabase). Le moteur n'accepte **aucune connexion entrante**.
- **Row Level Security** activée sur toutes les tables, avec tests automatisés des règles par rôle.
- Limitation des tentatives de connexion et des requêtes par IP et par compte (configuration Supabase et Vercel, à vérifier).

### 10.3 Contrôle du moteur
- Arrêt d'urgence : bouton dans le panel et commande locale.
- Idempotence : contrainte d'unicité en base (section 3).
- **Pause automatique** déclenchée par :
  1. Cours incohérents (écart supérieur au seuil entre sources) ;
  2. Erreurs répétées : 5 consécutives (défaut) ;
  3. Perte journalière maximale atteinte ;
  4. Données obsolètes pendant plus de 5 minutes ;
  5. Source principale et source de secours indisponibles en même temps.
- Une pause déclenchée par la perte journalière ne se lève que **manuellement** par un administrateur.
- Journaux d'activité conservés **90 jours** (à valider).

### 10.4 Sauvegardes et tests
- **Export quotidien** de la base (`pg_dump`) vers un stockage **hors du serveur et hors Supabase** (fournisseur à choisir, voir section 18).
- Test de restauration **au moins une fois par mois**.
- Tests automatisés sur la logique de décision, les frais, la pause automatique et les règles RLS.

---

## 11. Infrastructure et hébergement

Infrastructure indépendante de Kolloca. Les offres gratuites ne garantissent ni disponibilité permanente ni puissance suffisante pour des modèles d'IA.

| Composant | Solution | Limite connue | Repli |
|---|---|---|---|
| Panel web | Vercel | Conditions du plan gratuit à vérifier | Serveur VPS |
| Base et authentification | Supabase, région UE | Projets gratuits pouvant être mis en pause après inactivité (à vérifier). Pas de sauvegarde automatique incluse sur le plan gratuit (à vérifier). | PostgreSQL auto-hébergé |
| Moteur | Oracle Cloud Always Free, région européenne | Instances inactives susceptibles d'être récupérées (à vérifier) | VPS payant 5 à 20 €/mois. Ordinateur personnel exclu (pas 24 h/24). |
| Code et CI | GitHub privé | Minutes CI du plan gratuit | — |
| Sauvegardes | Stockage objet externe (fournisseur à choisir) | Gratuit ou quasi gratuit selon volume (à vérifier) | — |
| Alertes | Bot Telegram | Dépendance à un service tiers | E-mail |

### Fonctionnement attendu
- Le moteur tourne dans un conteneur **Docker** avec `restart: unless-stopped`.
- L'état du moteur est en base : reprise après panne sans perte.
- **Heartbeat** écrit à chaque itération.
- **Watchdog externe** : une tâche planifiée (GitHub Actions ou cron Vercel, indépendante d'Oracle) vérifie le heartbeat toutes les 10 minutes. Sans signal pendant **10 minutes**, elle envoie une alerte Telegram.
- Déploiement du moteur par GitHub Actions (SSH ou runner dédié), pas de modification manuelle sur le serveur.

---

## 12. Stack technique et dépôt

| Couche | Technologie | Rôle |
|---|---|---|
| Interface | Next.js, TypeScript, Tailwind CSS, shadcn/ui, Motion | Panel administrateur |
| Moteur | Python | Collecte, analyse, décisions, simulation |
| Base, auth, temps réel | PostgreSQL via Supabase (Auth TOTP, RLS, Realtime) | Stockage, authentification, canal moteur ↔ panel |
| IA locale (optionnelle) | Ollama | Qwen, DeepSeek |
| Conteneurs | Docker | Moteur |
| Mobile | PWA | Installation sur iPhone, Android, ordinateur |
| Alertes | Telegram Bot API | Notifications critiques |

> Supabase Realtime remplace un WebSocket sur mesure. FastAPI n'est **pas** utilisée en V1.

### Organisation du dépôt `Kollocaapp/Dolores-BOT-` (privé)

```
/web        Panel Next.js
/engine     Moteur Python (collecte, agents, simulation, tests)
/supabase   Schéma SQL, migrations, politiques RLS, tests RLS
/infra      Docker, déploiement, scripts de sauvegarde, watchdog
/docs       Cahier des charges et journal par phase
```

- Branche `main` protégée : toute modification passe par une pull request.
- CI à chaque pull request : tests moteur, build et lint du panel, `gitleaks`.
- `.env.example` documenté, sans valeurs réelles.
- Une entrée de documentation par phase terminée, dans `/docs`.

---

## 13. Budget

| Poste | Coût estimé | Condition |
|---|---|---|
| Développement avec Claude Code | Selon l'abonnement existant | Déjà en place |
| GitHub privé | 0 € | Plan gratuit suffisant |
| Vercel | 0 € | Conditions du plan gratuit respectées |
| Supabase | 0 € | Limites du plan gratuit respectées |
| Ollama | 0 € | Hors matériel et électricité |
| Données publiques (CoinGecko, Coinbase, Kraken) | 0 € | Pas de clé payante requise |
| Serveur Oracle Always Free | 0 € | Conditions respectées |
| Stockage des sauvegardes | 0 € à quelques € | Selon fournisseur et volume (à vérifier) |
| Telegram | 0 € | — |
| Serveur payant (facultatif) | 5 à 20 €/mois | Si les solutions gratuites ne suffisent pas |
| Nom de domaine (facultatif) | 10 à 20 €/an | Non requis en V1 |
| Grok (V2, facultatif) | Non chiffré | Tarification à vérifier |

**Investissement minimum pour développer le projet : 0 €.**
Le capital fictif est librement configurable. Aucun capital réel minimum ne garantit la rentabilité.

---

## 14. Phases de développement

Chaque phase a un critère de passage. **Une phase ne démarre qu'après validation de la précédente.**

| Phase | Contenu | Critère de passage |
|---|---|---|
| **0. Fondations** | Dépôt, arborescence, `.gitignore`, `.env.example`, CI (tests, gitleaks), projet Supabase vide, Docker de base | CI verte sur une pull request de test ; base accessible ; tests vides passent |
| **1. Données et backtest** | Collecte Coinbase, Kraken, référence CoinGecko ; stockage ; contrôle qualité ; backtest d'une stratégie simple ; références buy & hold et aléatoire | Backtest reproductible (même résultat sur même snapshot) ; comparaison produite |
| **2. Simulation** | Deux portefeuilles, frais, glissement, journal, boucle 60 s, idempotence | Un cycle complet tourne **7 jours** sans erreur ; 100 % des décisions journalisées |
| **3. Comptes** | Supabase Auth, mot de passe 12 caractères, 2FA TOTP imposée par la base, rôles, RLS | Tests automatisés : sans 2FA ou sans compte, aucune donnée lisible ; aucune écriture possible ; rôles modifiables par un admin seulement, et tracés |
| **4. Panel minimal** | Page de connexion avec 2FA, puis pages V1 du panel, en local | Les deux utilisateurs se connectent avec 2FA ; données affichées identiques au journal (test automatisé de cohérence) |
| **5. Agents décisionnels** | NEXUS Core, Market, Strategy, Risk, Buy, Sell, Portfolio | Chaque décision est expliquée et journalisée ; test : aucun ordre hors chaîne Risk → Portfolio |
| **6. Surveillance** | System Agent, Security Agent (basique), pause automatique, arrêt d'urgence (panel et serveur), alertes Telegram, watchdog | **Les 5 scénarios** de pause sont déclenchés en test ; arrêt d'urgence effectif en moins de 10 s |
| **7. Sécurité et sauvegardes** | Scan `gitleaks`, export quotidien, test de restauration, limitation des requêtes | Restauration réussie sur une base de test ; aucun secret détecté |
| **8. Mise en production** | Panel sur Vercel, moteur sur Oracle (ou repli), déploiement GitHub Actions | Redémarrage automatique testé (arrêt du conteneur et redémarrage de la machine) ; démarrage du compteur de 7 jours |
| **9. PWA et notifications** | Installation PWA, notifications push | Installation testée sur iPhone et Android |
| **10. IA locale** *(optionnelle)* | Qwen et DeepSeek via Ollama, validation des schémas, délais maximaux | Sorties invalides rejetées ; moteur fonctionnel avec IA désactivée. **Phase reportée si le matériel est insuffisant.** |
| **11. Validation** | Simulation prolongée, analyse des performances | Au moins **2 semaines** de simulation analysées, comparées aux références (décision du 1er décembre 2026, initialement 3 mois) |

### Délais indicatifs
- Phases 0 à 2 : 2 à 4 semaines.
- Phases 3 à 6 : 4 à 8 semaines.
- Phases 7 à 11 : 2 à 4 mois, dont la validation sur la durée.

Ces délais dépendent du temps disponible.

---

## 15. Critères de réussite de la V1

La V1 est réussie si **tous** ces critères sont atteints. **Aucun** ne porte sur la rentabilité.

- [ ] Le moteur fonctionne **7 jours consécutifs** sans intervention humaine.
- [ ] La disponibilité du moteur atteint **99 %** sur le mois, hors maintenance annoncée.
- [ ] **100 %** des décisions simulées ont une explication et un journal complet.
- [ ] Un backtest relancé sur les mêmes données donne **exactement** le même résultat.
- [ ] Les performances sont comparées à buy & hold et à une stratégie aléatoire sur au moins **2 semaines** (décision du 1er décembre 2026, initialement 3 mois).
- [ ] La pause automatique est déclenchée dans les **5 scénarios** d'anomalie testés.
- [ ] Une restauration de sauvegarde est réussie.
- [ ] Aucun secret n'est présent dans le dépôt, vérifié par `gitleaks`.
- [ ] Un délai maximal de **60 secondes** entre un cours réel et son utilisation est respecté.
- [ ] Les deux utilisateurs se connectent avec 2FA et voient les **mêmes données**.

*Les seuils chiffrés sont proposés et restent à valider.*

---

## 16. Risques

| Risque | Probabilité | Impact | Mesure d'atténuation |
|---|---|---|---|
| Stratégie peu performante ou perte en simulation | Élevée | Faible (fictif) | Comparaison systématique avec buy & hold et aléatoire |
| Surapprentissage sur l'historique | Élevée | Élevé | Période de test séparée du réglage ; Learning Agent absent de la V1 |
| Quotas ou restrictions des API | Moyenne | Moyen | Cache local, source de secours, limitation des appels |
| Restriction géographique d'une source | Moyenne | Moyen | Sources testées avant développement (Binance déjà écartée) |
| Récupération de l'instance Oracle gratuite | Moyenne | Élevé | Repli VPS payant, sauvegardes externes hors serveur |
| Mise en pause d'un projet Supabase gratuit | Moyenne | Élevé | Activité continue du moteur ; repli PostgreSQL auto-hébergé |
| Absence de sauvegarde automatique (plan gratuit) | Élevée | Élevé | Export quotidien `pg_dump` vers un stockage externe (phase 7) |
| Fuite de secrets | Faible | Élevé | Clés en lecture seule, `gitleaks` en CI, rotation des clés |
| Puissance insuffisante pour les modèles locaux | Moyenne | Moyen | IA optionnelle ; moteur fonctionnel sans IA |
| Dépassement des délais | Élevée | Moyen | Phases courtes avec critères de passage |
| Mauvaise interprétation des résultats simulés | Moyenne | Élevé | Affichage des frais, du glissement et des références |
| Passage au réel sans cadre juridique | Faible | Élevé | Hors périmètre V1 ; statut fiscal et juridique à étudier avant toute évolution |
| Dépendance à un service (Claude Code, Vercel, Supabase, Telegram) | Moyenne | Moyen | Code versionné sur GitHub, sauvegardes régulières, replis documentés |

---

## 17. Décisions à trancher

Pour chaque point, le **défaut proposé** permet de démarrer la phase 0 sans attendre. Il peut être modifié à tout moment avant la phase concernée.

| # | Sujet | Défaut proposé | Phase | Statut |
|---|---|---|---|---|
| D1 | Nom du projet | NEXUS (provisoire) | — | **Ouvert** |
| D2 | Paires en V1 | BTC/EUR, ETH/EUR | 1 | Proposé |
| D3 | Devise de référence | EUR | 1 | Proposé |
| D4 | Stratégie de référence testée en premier | Croisement de moyennes mobiles 20/50 sur bougies d'une heure (point de départ, aucune optimisation) | 1 | Proposé |
| D5 | Fréquence d'itération | 60 secondes | 2 | Proposé |
| D6 | Paramètres de simulation (capital, frais, glissement, positions, stop-loss, perte max.) | Valeurs de la section 6 | 2 | Proposé |
| D7 | Sources de données | Bougies Coinbase (principale) et Kraken (secours) ; prix de référence CoinGecko | 1 | Appliqué |
| D8 | Matériel pour l'IA locale | Aucun : phase 10 reportée | 10 | Appliqué |
| D9 | Grok | Reporté en V2 | — | Proposé |
| D10 | Langue de l'interface | Français seul en V1 | 4 | Proposé |
| D11 | Conservation des données | Journaux 90 jours ; historique de marché conservé ; suppression de compte sur demande (conformité RGPD à vérifier) | 7 | **Ouvert** |
| D12 | Hébergement du moteur | **Serveur cloud (VPS) choisi par Andreas le 1er décembre 2026** ; fournisseur à confirmer. Oracle écarté (carte bancaire). | 8 | Appliqué |
| D13 | Canal d'alerte | Telegram | 6 | Proposé |
| D14 | Fournisseur de stockage des sauvegardes | Artefacts GitHub chiffrés, 30 jours (gratuit, sans carte) | 7 | Appliqué |
| D15 | Gestion des comptes Vercel, Supabase, Oracle, GitHub | Andreas (administrateur) | 0 | **Ouvert** |
| D16 | Création du second compte utilisateur | Par l'administrateur, lien d'invitation 48 h | 3 | Proposé |

---

## 18. Connexions et accès nécessaires

| Service | Besoin | Quand | Comment je reçois l'accès | Statut |
|---|---|---|---|---|
| GitHub | Pousser sur la branche de travail ; protéger `main` | Phase 0 | Accès déjà en place. La protection de `main` se configure dans les réglages du dépôt (action de ton côté). | Lecture OK, écriture sur branche de travail |
| CoinGecko | Clé API démo gratuite | Phase 1 | Créée sur leur site, saisie dans le formulaire sécurisé. Jamais dans le chat. | À créer |
| Coinbase, Kraken | Données publiques | Phase 1 | Aucune clé | Joignables (testé) |
| Supabase | Projet région UE, clés et mot de passe de base | Phase 0 | Projet créé par toi ; clés via variables d'environnement ou GitHub Secrets | À créer |
| Telegram | Bot d'alerte, identifiant du chat | Phase 6 | Token via formulaire sécurisé ; identifiant de chat fourni par toi | Décision D13 |
| Vercel | Projet pointant sur `/web` | Phase 8 | Compte relié à GitHub ; aucun token nécessaire | À créer |
| Oracle Cloud | Compte, instance Always Free, clé SSH publique | Phase 8 | Compte créé par toi ; adresse IP et utilisateur fournis pour le déploiement | Plus tard |
| Stockage des sauvegardes | Bucket externe, clés d'accès | Phase 7 | Choix du fournisseur (D14), clés via formulaire sécurisé | **Ouvert** |
| Domaine | Non requis en V1 | — | — | Facultatif |
| Ollama | Matériel à confirmer | Phase 10 | — | Reporté |
| TOTP | Une appli d'authentification par utilisateur | Phase 3 | Chaque utilisateur sur son téléphone | À faire |

**Aucune clé de trading n'est requise en V1.**

---

## 19. Glossaire

- **Heartbeat :** signal régulier envoyé par le moteur pour prouver qu'il tourne.
- **Idempotence :** une opération rejouée ne produit pas d'effet supplémentaire.
- **RLS (Row Level Security) :** règles d'accès appliquées ligne par ligne dans la base.
- **Buy & hold :** acheter au départ et conserver ; référence de performance.
- **Glissement (slippage) :** écart entre le prix attendu et le prix d'exécution.
- **Veto :** refus d'un ordre par le Risk Agent.
