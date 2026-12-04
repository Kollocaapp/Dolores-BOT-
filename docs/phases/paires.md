# Paires supplémentaires (4 décembre 2026)

Prise en charge de **SOL/EUR, XRP/EUR, ADA/EUR, LINK/EUR** en plus de BTC/EUR et ETH/EUR. Symboles vérifiés en ligne le 4 décembre : Coinbase `SOL-EUR`, `XRP-EUR`, `ADA-EUR`, `LINK-EUR` (statut online) ; Kraken `SOLEUR`, `XRPEUR`, `ADAEUR`, `LINKEUR` (online) ; CoinGecko `solana`, `ripple`, `cardano`, `chainlink` (non vérifiés, prix de référence seulement).

- **Rien n'est activé** : `NEXUS_PAIRS` reste `BTC/EUR,ETH/EUR`. Limite portée de 3 à 6 paires sur décision d'Andreas (4 décembre 2026, « oublie le cahier »).
- **Activer une 3e paire** : `NEXUS_PAIRS=BTC/EUR,ETH/EUR,SOL/EUR` côté moteur, `NEXT_PUBLIC_NEXUS_PAIRS` identique côté panel (Vercel), puis `nexus-engine backfill --pair SOL/EUR --interval 3600 --days 90` et un backtest avant de s'y fier. Volume de base : environ +2 900 lignes par jour par paire (quota Supabase gratuit à surveiller).
- Aucun paramètre de stratégie modifié ; aucune garantie de résultat.

## Sécurité (4 décembre 2026)
- `npm audit` : 2 failles (postcss <= 8.5.22, tirée par Next) corrigées par `overrides` postcss 8.5.34 ; 0 faille restante, tests et construction inchangés.
- En-têtes du panel : ajout de HSTS et de `Cross-Origin-Opener-Policy`. Pas de CSP stricte : elle demande un test navigateur complet (Supabase, WebSocket Coinbase).
- Conseiller Supabase : restent `app_role()` / `own_portfolio()` (acceptés, `securite-comptes.md`) et la protection des mots de passe compromis, à activer dans le tableau de bord Supabase.

## Constat du laboratoire (4 décembre 2026, 28 méthodes)
Sur les 90 derniers jours jamais vus, acheter et garder perd environ 10 % (BTC et ETH), le hasard environ 2 %, et le champion actuel (moyennes 20/50) 2,6 % (BTC) et 3,4 % (ETH), donc pire que le hasard. Seules les méthodes Turtle sont positives sur BTC, avec 1 ou 2 ordres seulement et 3 jours d'essai en avant : preuve insuffisante. Aucun changement de décision du robot tant qu'une méthode n'a pas tenu l'essai en avant (14 jours minimum).

## Nouvelles méthodes du laboratoire (4 décembre 2026)
Trois méthodes figées **avant** toute lecture de leurs résultats (durées rondes, aucun réglage sur le passé) : `momentum_30j` (en position si le prix est au-dessus de celui d'il y a 30 jours), `momentum_90j` (idem sur 90 jours), `regime_60j` (en position si le prix est au-dessus de sa moyenne de 60 jours). Elles ne décident rien : le champion reste moyennes 20/50. Le laboratoire (29 méthodes) les évalue au prochain cycle après déploiement du moteur ; une promotion exige toujours de battre le champion sur chaque tranche et le hasard, puis 14 jours d'essai en avant.

## Revue design et accessibilité (4 décembre 2026, règles Vercel web-interface-guidelines)
Corrigé : infobulle ⓘ décentrée (classe `-tranneutral-x-1/2` mal orthographiée) et fermeture par Échap ; lien « Aller au contenu » et cible `#contenu` ; navigations nommées et `aria-current="page"` ; anneau de focus visible global (`:focus-visible`) ; `touch-action: manipulation` ; `text-wrap: balance` et `scroll-margin-top` sur les titres ; `overscroll-behavior` (page en pointeur fin, fenêtre d'arrêt d'urgence) ; marge de zone sûre sous l'encoche ; `role="status"` / `role="alert"` sur chargement et erreurs ; `scope="col"` sur les tableaux. Déjà conformes : `lang`, `color-scheme: dark`, `theme-color`, `prefers-reduced-motion`, étiquettes et `autocomplete` des formulaires, zoom autorisé. Non fait : revue manuelle au lecteur d'écran, test de contraste mesuré.
