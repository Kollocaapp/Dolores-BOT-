# Merchant of Record (Lemon Squeezy, Paddle…) — répartition des obligations

> Sources : Lemon Squeezy MoR (https://docs.lemonsqueezy.com/help/payments/merchant-of-record) ;
> LCEN art. 1-1 (rédaction issue de la loi SREN n°2024-449) ; RGPD ; C. conso. Les lignes `[interpr.]`
> sont des lectures à faire confirmer par un juriste.

## Fait sourcé
Un **Merchant of Record** (MoR) est le **revendeur légal** du produit. Au checkout, le contrat de vente
est conclu **entre le client final et le MoR**, pas avec l'éditeur du site. Le MoR collecte/remet la
**TVA**, émet la **facture**, gère **remboursements et chargebacks**.

## Répartition probable des obligations `[interprétation — à confirmer]`
| Obligation | Probablement portée par | Raisonnement |
|---|---|---|
| TVA, facturation conforme | **MoR** | Le MoR est le vendeur légal et remet la TVA (doc fournisseur). |
| Vendeur au sens C. conso (contrat, garanties) | **MoR** `[interpr.]` | Le client achète au MoR, partie contractante au checkout. |
| Rétractation L221-28 + case de renoncement | **À configurer côté MoR** `[interpr.]` | C'est le vendeur (MoR) qui recueille le consentement exprès + renoncement. **Vérifier la case au checkout.** |
| Bouton de rétractation en ligne (L221-21, 19/06/2026) | **MoR** si vendeur `[interpr.]` | Obligation pesant sur le pro qui conclut le contrat via l'interface. Vérifier que le MoR la fournit. |
| Mentions légales du **site** (LCEN art. 1-1) | **Éditeur du site** | La LCEN vise l'éditeur du service en ligne, distinct du vendeur. |
| RGPD (compte, email, analytics) | **Éditeur** (responsable de traitement) | Les données collectées par le site sont traitées par l'éditeur. |
| Cookies/traceurs sur le site | **Éditeur** | Le dépôt a lieu sur le domaine de l'éditeur. |
| Médiation de la consommation (L612-1) | **Incertitude** `[interpr.]` | Si le MoR est le vendeur, l'obligation peut peser sur lui ; mais l'éditeur reste prestataire → prudence. |

## Sans Merchant of Record : l'éditeur EST le vendeur (ex. Stripe en direct)
Un simple **prestataire de paiement** (Stripe, PayPal Checkout standard…) n'est **pas** un MoR : il
encaisse pour le compte de l'éditeur, qui reste le **vendeur légal**. Dans ce cas, **toute la colonne
« MoR » du tableau retombe sur l'éditeur** : contrat de vente, TVA et facturation, garanties,
recueil du **renoncement** (L221-28) au checkout, **bouton de rétractation en ligne** (L221-21),
**médiation** (L612-1). Côté templates : remplacer chaque `{{VENDEUR_MOR}}` par `{{EDITEUR_NOM}}` et
**supprimer** le bloc « Vendeur (Merchant of Record) » des CGV et des mentions légales. Vérifier le
statut réel du prestataire : Stripe propose aussi « Merchant of Record » via certains montages — c'est
le **rôle contractuel effectif** qui tranche, pas le nom de l'outil. `[interprétation — à confirmer]`

## Règle d'honnêteté épistémique
La frontière exacte **MoR ⇆ éditeur en droit français** n'est tranchée par **aucun texte unique** ; les
CGU du MoR règlent la relation MoR↔éditeur, pas l'opposabilité au consommateur français. **À faire
trancher par un juriste.** Approche pragmatique retenue dans `templates/cgv.md` : des CGV « miroir » qui
**renvoient explicitement au MoR comme vendeur** (clause MoR), tout en publiant les mentions légales et
la conformité RGPD côté éditeur.
