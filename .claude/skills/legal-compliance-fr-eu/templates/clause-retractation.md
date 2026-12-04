<!--
  CLAUSE DE RENONCEMENT (L221-28) + FORMULAIRE-TYPE DE RÉTRACTATION (annexe R221-1).
  SOURCES OFFICIELLES (URL + article) :
  - C. conso art. L221-18 — délai de rétractation de 14 jours :
    https://www.legifrance.gouv.fr/codes/article_lc/LEGIARTI000032226842
  - C. conso art. L221-28 — exceptions au droit de rétractation (1° service exécuté ; 13° contenu
    numérique sans support matériel) — TEXTE VERBATIM ci-dessous :
    https://www.legifrance.gouv.fr/codes/article_lc/LEGIARTI000044563170
  - Annexe à l'article R221-1 — modèle de formulaire de rétractation (entrée en vigueur 28/05/2022,
    décret n°2022-424) — TEXTE VERBATIM ci-dessous :
    https://www.legifrance.gouv.fr/codes/article_lc/LEGIARTI000032887061
  - C. conso art. L221-21 (mod. ordonnance n°2026-2, en vigueur 19/06/2026) — fonctionnalité de
    rétractation en ligne obligatoire.
  ⚠️ La case de consentement DOIT être présentée et cochée AU CHECKOUT ({{VENDEUR_MOR}}) pour que le
  renoncement soit valable. À défaut, le délai de 14 jours s'applique. FAIRE VALIDER PAR UN JURISTE.
-->

# Rétractation : clause de renoncement exprès + formulaire-type

## A. Texte légal verbatim — Code de la consommation, art. L221-28

Le droit de rétractation ne peut être exercé pour les contrats :

> **1°** « De fourniture de services pleinement exécutés avant la fin du délai de rétractation et, si
> le contrat soumet le consommateur à une obligation de payer, dont l'exécution a commencé avec son
> accord préalable et exprès […]. »

> **13°** « De fourniture d'un contenu numérique sans support matériel dont l'exécution a commencé
> avant la fin du délai de rétractation et, si le contrat soumet le consommateur à une obligation de
> payer, lorsque :
> a) Il a donné préalablement son consentement exprès pour que l'exécution du contrat commence avant
> l'expiration du délai de rétractation ; et
> b) Il a reconnu qu'il perdra son droit de rétractation […]. »

_Source verbatim : https://www.legifrance.gouv.fr/codes/article_lc/LEGIARTI000044563170_

## B. Clause de consentement exprès à insérer AU PAIEMENT (case à cocher)

> Cette case doit être **décochée par défaut**, distincte de l'acceptation des CGV, et **réellement
> présentée** sur la page de paiement {{VENDEUR_MOR}}. `[interprétation — vérifier la config {{VENDEUR_MOR}}]`

**Modèle de libellé de la case (FR) :**

> ☐ Je demande expressément que l'exécution de mon abonnement à **{{SITE_NOM}}** (contenu/service
> numérique) commence **immédiatement**, avant la fin du délai légal de rétractation de 14 jours, et
> **je reconnais que je perdrai mon droit de rétractation** dès le début de cette exécution
> (art. L221-28, 13° du Code de la consommation).

**Model checkbox wording (EN):**

> ☐ I expressly request that performance of my **{{SITE_NOM}}** subscription (digital
> content/service) begin **immediately**, before the end of the 14-day withdrawal period, and **I
> acknowledge that I will lose my right of withdrawal** once performance begins (art. L221-28, 13° of
> the French Consumer Code).

## C. Information sur le droit de rétractation (à fournir, art. L221-5 / L221-18)

> Vous disposez d'un délai de **14 jours** à compter de la conclusion du contrat pour exercer votre
> droit de rétractation, **sauf** si vous avez expressément demandé l'exécution immédiate et renoncé à
> ce droit (section B ci-dessus). Pour vous rétracter, vous pouvez utiliser le formulaire-type
> ci-dessous (section D) ou toute déclaration dénuée d'ambiguïté, adressée à : {{EDITEUR_NOM}},
> {{EDITEUR_ADRESSE}}, {{EMAIL_CONTACT}}.

**Fonctionnalité de rétractation en ligne (art. L221-21, depuis le 19/06/2026) :** lorsque le droit de
rétractation s'applique, une fonctionnalité gratuite et clairement identifiable permettant de
l'exercer est mise à disposition pendant tout le délai. Le bouton est identifié, de manière lisible,
par les mots **« renoncer au contrat ici »** ou une formule analogue dénuée d'ambiguïté (modalités et
libellé fixés par l'art. D221-5, décret n°2026-3). {{VENDEUR_RETRACTATION_RESP}}
`[à confirmer]`
<!-- {{VENDEUR_RETRACTATION_RESP}} : indiquer qui fournit la fonctionnalité — l'éditeur ou le MoR ({{VENDEUR_MOR}}). -->

## D. Formulaire-type de rétractation — verbatim (annexe à l'art. R221-1)

> _(À compléter et renvoyer uniquement si vous souhaitez vous rétracter du contrat, et seulement si le
> renoncement de la section B n'a pas été exercé.)_

---

À l'attention de [le professionnel insère ici son nom, son adresse géographique et, lorsqu'ils sont
disponibles, son numéro de télécopieur et son adresse électronique] :
**{{EDITEUR_NOM}} — {{EDITEUR_ADRESSE}} — {{EMAIL_CONTACT}}**

Je/nous (*) vous notifie/notifions (*) par la présente ma/notre (*) rétractation du contrat portant
sur la vente du bien (*)/pour la prestation de services (*) ci-dessous :

Commandé le (*)/reçu le (*) : __________

Nom du (des) consommateur(s) : __________

Adresse du (des) consommateur(s) : __________

Signature du (des) consommateur(s) (uniquement en cas de notification du présent formulaire sur
papier) : __________

Date : __________

(*) Rayez la mention inutile.

---

_Source verbatim du modèle : https://www.legifrance.gouv.fr/codes/article_lc/LEGIARTI000032887061
(annexe à l'art. R221-1, en vigueur depuis le 28/05/2022)._

## E. Note Merchant of Record

Le vendeur légal au sens du Code de la consommation étant **{{VENDEUR_MOR}}** (Merchant of Record), c'est
**à lui** qu'incombe en pratique le recueil du consentement/renoncement au checkout et, le cas échéant,
le remboursement. **Vérifier que le checkout {{VENDEUR_MOR}} implémente bien la case de la section B et la
fonctionnalité de la section C.** `[interprétation — répartition à confirmer, voir ../references/merchant-of-record.md]`
