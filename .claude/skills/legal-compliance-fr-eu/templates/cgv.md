<!--
  CGV — Conditions Générales de Vente — modèle FR, réutilisable SaaS B2C par abonnement.
  SOURCES OFFICIELLES (URL + article) :
  - C. conso art. L111-1 — information précontractuelle générale (caractéristiques, prix, identité) :
    https://www.legifrance.gouv.fr/codes/article_lc/LEGIARTI000044142438
  - C. conso art. L221-5 — information précontractuelle des contrats à distance :
    https://www.legifrance.gouv.fr/codes/id/LEGISCTA000032226878/
  - C. conso art. L221-18 — délai de rétractation de 14 jours :
    https://www.legifrance.gouv.fr/codes/article_lc/LEGIARTI000032226842
  - C. conso art. L221-21 (mod. ordonnance n°2026-2, en vigueur 19/06/2026) — fonctionnalité de
    rétractation en ligne obligatoire pour les contrats conclus via une interface en ligne.
  - C. conso art. L221-28 — exceptions au droit de rétractation (13°, contenu numérique) :
    https://www.legifrance.gouv.fr/codes/article_lc/LEGIARTI000044563170
  - C. conso art. L612-1 / L616-1 / R616-1 — médiation de la consommation :
    L612-1 : https://www.legifrance.gouv.fr/codes/article_lc/LEGIARTI000032224805
    L616-1 : https://www.legifrance.gouv.fr/codes/article_lc/LEGIARTI000032224762
    R616-1 : https://www.legifrance.gouv.fr/codes/article_lc/LEGIARTI000032808378
  - Merchant of Record (ex. Lemon Squeezy, Paddle…) ; source du MoR retenu = {{VENDEUR_MOR_SOURCE_URL}}
    (ex. https://docs.lemonsqueezy.com/help/payments/merchant-of-record)
  ⚠️ Le rôle MoR ({{VENDEUR_MOR}}) déplace une partie des obligations « vendeur » sur le MoR — voir
  ../references/merchant-of-record.md. Ces CGV sont rédigées en « miroir » et renvoient au MoR comme vendeur légal.
  ⚠️ SANS Merchant of Record (l'éditeur vend en DIRECT, ex. Stripe) : remplacer chaque {{VENDEUR_MOR}}
  par {{EDITEUR_NOM}}, SUPPRIMER le bloc « Vendeur (Merchant of Record) » de l'Article 1, et c'est
  l'éditeur qui recueille le renoncement (Art. 6) et fournit le bouton de rétractation L221-21.
  ⚠️ B2B / mixte : conserver l'Article 6 bis ({{CLAUSE_B2B}}) ; site strictement B2C : le supprimer.
  ⚠️ FAIRE VALIDER PAR UN JURISTE AVANT MISE EN LIGNE. Remplir les {{PLACEHOLDERS}}.
-->

# Conditions Générales de Vente (CGV)

_Dernière mise à jour : {{DATE_MAJ}}_

## Article 1 — Objet et identité

Les présentes CGV régissent la souscription aux abonnements payants du service **{{SITE_NOM}}**
({{SITE_URL}}), édité par **{{EDITEUR_NOM}}**, {{EDITEUR_ADRESSE}} — contact : {{EMAIL_CONTACT}}.

> **Vendeur (Merchant of Record).** Les abonnements sont vendus via **{{VENDEUR_MOR}}**, qui agit en
> qualité de **Merchant of Record** : {{VENDEUR_MOR}} est le **vendeur légal** au moment du paiement,
> collecte et reverse la **TVA** applicable et émet la **facture** au client. Le contrat de vente est
> conclu entre le client et {{VENDEUR_MOR}} ; {{EDITEUR_NOM}} fournit le service applicatif.
> Source : {{VENDEUR_MOR_SOURCE_URL}}.
> `[interprétation — répartition des obligations vendeur/éditeur à confirmer par un juriste, voir ../references/merchant-of-record.md]`

## Article 2 — Caractéristiques essentielles (information précontractuelle, art. L111-1 & L221-5)

{{SITE_NOM}} propose les offres suivantes (caractéristiques essentielles du service numérique) :

- **Premium** : {{DESCRIPTION_PREMIUM}} — **{{PRIX_PREMIUM_MENSUEL}} TTC / mois** ou
  **{{PRIX_PREMIUM_ANNUEL}} TTC / an**.
- **Pro (B2B)** : {{DESCRIPTION_PRO}} — **{{PRIX_PRO}} TTC / mois**.

Les prix sont indiqués **toutes taxes comprises (TTC)**. La TVA applicable est déterminée et collectée
par {{VENDEUR_MOR}} en fonction du pays du client. _(Pour les offres libellées en USD, le montant exact
en euros dépend du taux de change appliqué au paiement.)_

## Article 3 — Commande et paiement

La souscription s'effectue en ligne via la page de paiement {{VENDEUR_MOR}}. Le paiement est exigible à
la commande. Les moyens de paiement acceptés sont ceux proposés par {{VENDEUR_MOR}}. La commande est
confirmée par un e-mail récapitulatif et une facture émise par {{VENDEUR_MOR}}.

## Article 4 — Durée, renouvellement et résiliation

- L'abonnement est conclu pour la période choisie (mensuelle ou annuelle) et se **renouvelle
  automatiquement** par tacite reconduction pour des périodes identiques, sauf résiliation.
- **Résiliation :** le client peut résilier à tout moment depuis son espace client (ou via
  {{VENDEUR_MOR}} / {{EMAIL_CONTACT}}). La résiliation prend effet **à la fin de la période en cours** ; les
  fonctionnalités premium restent actives jusqu'à cette date. Aucun remboursement au prorata sauf
  disposition légale impérative ou geste commercial.
- {{À_VÉRIFIER : si une **reconduction tacite** d'un contrat d'au moins 12 mois est proposée à des
  consommateurs, les obligations d'information de l'art. L215-1 du C. conso s'appliquent (rappel du
  droit de ne pas reconduire). À confirmer selon la durée des offres.}} `[à confirmer]`

## Article 5 — Période d'essai (le cas échéant)

{{DESCRIPTION_ESSAI : ex. « essai gratuit de 30 jours, sans engagement, résiliable à tout moment
avant le terme pour éviter toute facturation ».}} `[à adapter]`

## Article 6 — Droit de rétractation (art. L221-18) et renoncement (art. L221-28)

Pour les contrats conclus à distance, le consommateur dispose en principe d'un délai de **quatorze
(14) jours** pour se rétracter sans motif (art. L221-18 du Code de la consommation).

> **Renoncement pour contenu/service numérique à exécution immédiate (art. L221-28, 13°).** Le service
> {{SITE_NOM}} étant un **contenu numérique fourni sans support matériel**, dont l'exécution commence
> **immédiatement** après la souscription, le client, en cochant la case prévue au paiement :
> 1. **consent expressément** à ce que l'exécution commence **avant la fin du délai de 14 jours**, et
> 2. **reconnaît expressément perdre son droit de rétractation** dès le début de l'exécution.
>
> Voir la clause exacte et le formulaire-type dans [clause-retractation.md](./clause-retractation.md).
> Source verbatim L221-28 : https://www.legifrance.gouv.fr/codes/article_lc/LEGIARTI000044563170

> **⚠️ Effectivité.** Cette perte du droit de rétractation **n'est valable que si la case de
> consentement exprès + renoncement est réellement présentée et cochée au checkout ({{VENDEUR_MOR}}).**
> À défaut, le délai de 14 jours s'applique malgré l'accès au service. **Le propriétaire doit vérifier
> la configuration du checkout {{VENDEUR_MOR}}.** `[interprétation — à confirmer]`

**Fonctionnalité de rétractation en ligne (art. L221-21, depuis le 19/06/2026).** Lorsqu'un droit de
rétractation s'applique, une fonctionnalité gratuite et clairement identifiable permettant de l'exercer
est mise à disposition pendant tout le délai de 14 jours. Le bouton est identifié, de manière lisible,
par les mots **« renoncer au contrat ici »** ou une formule analogue dénuée d'ambiguïté (modalités et
libellé fixés par l'art. D221-5, décret n°2026-3). {{VENDEUR_RETRACTATION_RESP}} `[à confirmer]`
<!-- {{VENDEUR_RETRACTATION_RESP}} : indiquer qui fournit la fonctionnalité — l'éditeur ou le MoR ({{VENDEUR_MOR}}). -->

<!-- {{CLAUSE_B2B}} — REPÈRE DE BLOC (pas une valeur à remplir) : CONSERVER cet article pour un site
B2B/mixte ; le SUPPRIMER en entier pour un site strictement B2C. -->
## Article 6 bis — Clientèle professionnelle (B2B)

_(À conserver si le service s'adresse, même en partie, à des acheteurs professionnels ; supprimer pour
un site strictement B2C. ⚠️ Même un vendeur qui se déclare « B2B pur » mais vend en **self-serve** doit
conserver ce bloc : l'exception L221-3 reste possible — voir ../references/b2b-vs-b2c.md.)_

Le droit de rétractation de 14 jours (art. L221-18) est une protection réservée au **consommateur** et
ne s'applique pas, en principe, aux contrats conclus entre professionnels (art. liminaire et L221-3 du
Code de la consommation, *a contrario*).

**Par exception (art. L221-3),** un client professionnel en bénéficie néanmoins lorsque **les deux
conditions cumulatives** sont réunies : (i) l'objet du contrat **n'entre pas dans le champ de son
activité principale**, et (ii) il emploie **cinq salariés ou moins**. Dans ce seul cas, il dispose de
14 jours pour se rétracter, sauf renonciation expresse (art. L221-28 — voir Article 6).

En souscrivant, le Client professionnel déclare agir dans le cadre de son activité professionnelle.
{{À_VÉRIFIER : recueillir au paiement la qualité professionnelle (raison sociale + SIRET/TVA) afin de
pouvoir se prévaloir du régime B2B.}}

> Source : C. conso art. L221-3 (https://www.legifrance.gouv.fr/codes/article_lc/LEGIARTI000032226882).
> `[interprétation — l'application de L221-3 aux contrats purement à distance (vs hors établissement) est
> débattue ; à confirmer par un juriste — voir ../references/b2b-vs-b2c.md]`

## Article 7 — Garanties

{{SITE_NOM}} est fourni « en l'état ». Les garanties légales de conformité et des vices cachés
prévues par le droit applicable demeurent, dans la mesure où elles s'appliquent à un service/contenu
numérique. Aucune garantie n'est donnée quant à un résultat spécifique (ex. suppression exhaustive de
tout type de métadonnée ou marquage).

## Article 8 — Médiation de la consommation (art. L612-1, L616-1, R616-1)

Conformément à l'article L612-1 du Code de la consommation, « **tout consommateur a le droit de
recourir gratuitement à un médiateur de la consommation** » en vue de la résolution amiable d'un
litige, après réclamation écrite préalable auprès de {{EDITEUR_NOM}} ({{EMAIL_CONTACT}}).

Le médiateur compétent est :

- **{{MEDIATEUR_NOM}}**
- Adresse : {{MEDIATEUR_ADRESSE}}
- Site internet : {{MEDIATEUR_SITE}}

> Source L612-1 : https://www.legifrance.gouv.fr/codes/article_lc/LEGIARTI000032224805 —
> source L616-1 : https://www.legifrance.gouv.fr/codes/article_lc/LEGIARTI000032224762 —
> obligation d'information R616-1 : https://www.legifrance.gouv.fr/codes/article_lc/LEGIARTI000032808378
> `[interprétation — selon la répartition MoR, l'obligation peut peser sur {{VENDEUR_MOR}} ; à trancher.]`

Plateforme européenne de règlement en ligne des litiges (RLL) : https://ec.europa.eu/consumers/odr

## Article 9 — Responsabilité

La responsabilité de {{EDITEUR_NOM}} ne saurait être engagée pour les dommages indirects ou pour une
mauvaise utilisation du service. Aucune clause ne déroge aux dispositions impératives protégeant le
consommateur.

## Article 10 — Droit applicable et langue

Les présentes CGV sont régies par le **droit français**. La langue du contrat est le **français**.
Les dispositions impératives du pays de résidence du consommateur dans l'UE restent applicables.

## Article 11 — Contact

{{EMAIL_CONTACT}} — {{EDITEUR_ADRESSE}}.
