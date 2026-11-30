# Phase 5 — Agents décisionnels

**Statut :** livrée et testée (180 tests moteur, 11 tests panel).

## Critère de passage (cahier, section 14)

| Critère | Résultat |
|---|---|
| Chaque décision est expliquée et journalisée | Validé : chaque proposition examinée produit une explication en clair dans `journal` (`decision` si autorisée, `veto` si refusée, avec le motif de chaque vérification) et des messages JSON dans `agent_messages`. |
| Aucun ordre hors de la chaîne Risk → Portfolio | Validé à trois niveaux : le Portfolio Agent refuse toute approbation forgée ou destinée à un autre ordre (test) ; la base refuse un ordre en attente ou exécuté sans approbation du risque (contrainte testée) ; le scénario complet suit la chaîne attendue (test). |

## Les agents

| Agent | Rôle | Fichier |
|---|---|---|
| NEXUS Core | Ordre des étapes, contexte de chaque portefeuille | `engine/src/nexus_engine/agents/core.py` |
| Market Agent | Signal par paire (croisement des moyennes) et score de confiance de 0 à 1 | `agents/market.py` |
| Buy / Sell Agents | Proposition d'ordre à partir d'un signal | `agents/orders.py` |
| Risk Agent | Autorisation ou veto, motif de chaque vérification, pause sur perte journalière | `agents/risk.py` |
| Portfolio Agent | Seul agent qui modifie les portefeuilles ; exige une approbation scellée | `agents/portfolio_agent.py` |
| Strategy Agent | Classement des portefeuilles et écart au buy & hold, une fois par heure | `agents/strategy.py` |

Agents de la V1 traités en phase 6 : System Agent et Security Agent (surveillance).

## Chaîne d'une décision

1. **Market Agent** : sur la dernière heure terminée, croisement des moyennes 20/50 heures. Confiance = écart entre les moyennes rapporté à 0,5 % (plafonnée à 1).
2. **Buy / Sell Agent** : propose un achat (sans position ni achat en attente) ou une vente (avec position, sans vente en attente).
3. **Risk Agent** examine la proposition :

| Vérification | Achat | Vente | Refus |
|---|---|---|---|
| Données de moins de 60 s | oui | oui | passager : réexaminé à l'itération suivante |
| Stop-loss configuré | oui | oui | définitif |
| Portefeuille actif (pas en pause) | oui | — | définitif |
| Une seule position par paire | oui | — | définitif |
| Capital suffisant (minimum 10 €, 20 % de l'équité au plus) | oui | — | définitif |
| Perte journalière sous la limite | oui | — | définitif |
| Position à vendre | — | oui | définitif |

4. **Portfolio Agent** enregistre l'ordre : en attente avec l'heure d'approbation, ou rejeté avec le motif. Un refus définitif n'est enregistré qu'une fois.
5. À l'ouverture de l'heure suivante, le **Risk Agent revérifie**, puis le Portfolio Agent exécute. Une vente ne dépend pas de la fraîcheur des données : elle réduit le risque.

Le **stop-loss** est fixé à l'entrée, dans les limites du Risk Agent : il s'exécute ensuite sans nouvelle approbation.

## Base de données

Migration `supabase/migrations/20261203090000_agents.sql` :
- `orders.risk_approved_at`, obligatoire pour un ordre en attente ou exécuté ; nouveau statut `rejected` ;
- type de journal `veto` ;
- table `agent_messages` (JSON), protégée comme les autres (lecture après 2FA, aucune écriture utilisateur).

## Panel

- Opérations : refus du risque affichés avec leur motif, ordres « Refusé ».
- Journaux : filtre « Refus du risque ».

## Vérifications effectuées

| Vérification | Résultat |
|---|---|
| `ruff`, `pytest` moteur | 180 réussis |
| `npm test`, `npm run build` panel | 11 réussis, construction OK |
| 5 migrations sur base neuve | OK, 13 tables avec RLS et politique |
| Moteur réel, 40 secondes | Aucune erreur ; comparaison du Strategy Agent publiée |

## Choix effectués

- **Refus passager ou définitif** : seule l'ancienneté des données est passagère ; tout autre refus est enregistré une fois, ce qui évite d'encombrer le journal à chaque minute.
- **Sceau d'approbation** : une approbation n'est valide que si elle vient de l'instance du Risk Agent du moteur et porte sur le bon ordre.
- **Strategy Agent indicatif** : le buy & hold y est calculé sans frais depuis la création du portefeuille. La comparaison rigoureuse reste celle du backtest.
- **Messages JSON limités aux décisions** : pas de message pour les signaux « rien à faire », pour ménager le quota de Supabase.
- **Compatibilité** : `nexus_engine.portfolio.trader.Trader` reste un alias du NEXUS Core.
