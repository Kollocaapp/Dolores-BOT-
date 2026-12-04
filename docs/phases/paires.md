# Paires supplémentaires (4 décembre 2026)

Prise en charge de **SOL/EUR, XRP/EUR, ADA/EUR, LINK/EUR** en plus de BTC/EUR et ETH/EUR. Symboles vérifiés en ligne le 4 décembre : Coinbase `SOL-EUR`, `XRP-EUR`, `ADA-EUR`, `LINK-EUR` (statut online) ; Kraken `SOLEUR`, `XRPEUR`, `ADAEUR`, `LINKEUR` (online) ; CoinGecko `solana`, `ripple`, `cardano`, `chainlink` (non vérifiés, prix de référence seulement).

- **Rien n'est activé** : `NEXUS_PAIRS` reste `BTC/EUR,ETH/EUR`. Le cahier (D2) limite la V1 à 3 paires : une seule paire de plus est donc possible tant que cette limite n'est pas levée par décision explicite.
- **Activer une 3e paire** : `NEXUS_PAIRS=BTC/EUR,ETH/EUR,SOL/EUR` côté moteur, `NEXT_PUBLIC_NEXUS_PAIRS` identique côté panel (Vercel), puis `nexus-engine backfill --pair SOL/EUR --interval 3600 --days 90` et un backtest avant de s'y fier. Volume de base : environ +2 900 lignes par jour par paire (quota Supabase gratuit à surveiller).
- Aucun paramètre de stratégie modifié ; aucune garantie de résultat.
