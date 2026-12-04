# Performance et fiabilité, sans effet sur les résultats (4 décembre 2026)

Demande : rendre le moteur et le panel plus rapides et plus économes **sans changer aucune décision, aucun ordre, aucun prix ni aucun chiffre affiché**. Aucun paramètre de stratégie n'a été touché.

## Mesure

Banc local : le vrai superviseur (collecte, System Agent, NEXUS Core, Security Agent, battement de cœur) contre PostgreSQL 16 avec toutes les migrations, derrière un proxy qui ajoute 15 ms de latence dans chaque sens (aller-retour de 30 ms, ordre de grandeur Europe ↔ Supabase). Sources de prix factices répondant en 150 ms (CoinGecko : 200 ms). Instructions SQL comptées dans le journal de PostgreSQL. Médiane de 5 itérations.

| | Avant | Après |
|---|---|---|
| Durée d'une itération | 3,53 s | **1,51 s** (−57 %) |
| Instructions SQL par itération | 84 | **35** |
| Lecture de la fraîcheur des minutes | parcours de toute la table | 4 lectures d'index |

La durée réelle en production dépend de la latence du serveur vers Supabase ; elle n'a pas été mesurée ici (journaux du serveur non accessibles).

## Ce qui a changé

1. **Lectures en un aller-retour.** 56 des 84 instructions étaient des `BEGIN`/`COMMIT` autour de lectures d'une seule requête. Ces 24 lectures passent en autocommit (`PostgresStore._read`) : une instruction seule voit un seul instantané, résultat identique. Les lectures de plusieurs requêtes (`daily_stats`) et toutes les écritures restent en transaction. Le ping d'une connexion inactive passe aussi de 3 allers-retours à 1. La lecture des commandes (toutes les 5 s) passe de 6 allers-retours à 2.
2. **Collecte en parallèle.** Un fil par source (ses paires l'une après l'autre, comme avant, pour ne jamais solliciter une plateforme deux fois à la fois) et un pour CoinGecko. Les réponses sont traitées dans l'ordre d'origine : mêmes contrôles, mêmes anomalies, dans le même ordre. Seule différence : le prix de référence CoinGecko est demandé en même temps que les bougies, et non une fraction de seconde après.
3. **Une seule écriture par collecte.** Bougies de toutes les séries en une instruction, puis anomalies, dans une seule transaction (`save_collection`). Même contenu écrit. Si une source lève une erreur inattendue (autre qu'une `SourceError`), rien n'est écrit pour cette itération ; les 10 dernières minutes sont relues à la suivante, sans perte.
4. **Fraîcheur des minutes.** `latest_minute_times` lit `max(open_time)` par série sur la clé primaire au lieu d'un `group by` sur toute la table. Même résultat ; coût constant au lieu de croître d'environ 5 800 lignes par jour.
5. **Politiques RLS** (migration `20261210090000_rls_initplan.sql`) : `auth.uid()` devient `(select auth.uid())` dans 5 politiques, comme le recommande le conseiller Supabase. Mêmes règles, calculées une fois par requête au lieu d'une fois par ligne.
6. **Panel.**
   - Les chiffres de la salle de contrôle sont calculés une fois par chargement, et non plus à chaque seconde et à chaque cours reçu en direct.
   - Le rafraîchissement se met en pause quand l'onglet est caché, recharge dès son retour, et ne lance jamais deux chargements à la fois.
   - Les résultats du laboratoire et le dernier backtest (au plus une mise à jour par heure) sont relus au plus une fois par minute : une nouveauté peut apparaître jusqu'à 60 s plus tard, sans que les valeurs changent.

## Vérification

- Moteur : ruff, 287 tests dont l'intégration sur PostgreSQL (7 nouveaux : parallélisme réel mais un seul appel à la fois par source, ordre des anomalies, écriture unique, erreurs inattendues, comptes de l'insertion groupée, lectures sans transaction, ping).
- Base : migrations rejouées sur une base neuve, deux fois (idempotence), contrôle RLS, tests RLS.
- Panel : 86 tests (6 nouveaux sur le rafraîchissement et le cache), typage, construction.

## Ce qui n'a pas été fait, et pourquoi

- **Archivage des anciennes lignes.** Aucune donnée de stats n'est supprimée aujourd'hui : seules les traces d'animation (`scan`, `cycle`, 3 jours) et les abonnements push expirés le sont, et les bougies sont toutes conservées. Un archivage dans la même base ne libère aucun espace, et les requêtes chaudes lisent désormais l'index, donc la taille de la table ne les ralentit plus. À reprendre avec la décision D11 (conservation des données), par exemple un export chiffré hors base puis une purge, quand le volume le justifiera (base : 27 Mo le 4 décembre).
- **Index sur 4 clés étrangères** (conseiller, niveau INFO) : utiles seulement pour supprimer un portefeuille ou une position, ce qui n'arrive pas. Un index de plus sur `agent_messages` ralentirait chaque écriture.
- **Fonctions `app_role()` et `own_portfolio()`** signalées par le conseiller de sécurité : elles sont appelées par les politiques RLS avec le rôle de l'utilisateur. Leur retirer le droit d'exécution casserait ces politiques. La bonne correction serait de les déplacer dans un schéma non exposé par l'API : changement de sécurité, hors de cette intervention.

## Mise en production

Rien n'est déployé. Ordre recommandé :

1. Workflow **Supabase (migrations et RLS)** pour la migration.
2. Workflow **Déploiement du moteur**.
3. Mise à jour du panel par son déploiement habituel.

Un déploiement redémarre le moteur : à placer en dehors d'une période de test à ne pas interrompre.
