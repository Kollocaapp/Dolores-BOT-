<!--
  MENTIONS LÉGALES — modèle FR, réutilisable SaaS B2C.
  SOURCES OFFICIELLES (URL + article) :
  - LCEN (loi n°2004-575 du 21 juin 2004) art. 1-1 (rédaction issue de la loi SREN n°2024-449) —
    identification éditeur/hébergeur ; sanctions art. 1-2 :
    https://www.legifrance.gouv.fr/loda/id/JORFTEXT000000801164
  - Service-public.fr F31228 — mentions obligatoires d'un site marchand (EI vs société) :
    https://entreprendre.service-public.gouv.fr/vosdroits/F31228
  - C. conso art. L111-1 — information sur l'identité et coordonnées du professionnel :
    https://www.legifrance.gouv.fr/codes/article_lc/LEGIARTI000044142438
  - C. conso art. L616-1 / R616-1 — médiateur de la consommation (renvoi vers CGV) :
    https://www.legifrance.gouv.fr/codes/article_lc/LEGIARTI000032808378
  NOTE pseudonymat : LCEN art. 1-1 (II) autorise un éditeur NON professionnel à ne publier que
  l'hébergeur. Un professionnel qui vend des abonnements doit publier son identité complète
  [interprétation — à confirmer par un juriste]. Remplir les {{PLACEHOLDERS}}.
  ➜ ÉDITEUR NON PROFESSIONNEL (blog/site perso non monétisé) : utiliser plutôt
  `mentions-legales-non-pro.md`. Les sections 5 (Médiation) et 6 (Vente) ci-dessous ne s'appliquent
  QU'À un site qui vend — les supprimer sinon.
  NOTE sanctions : le défaut d'identification est puni (LCEN art. 1-2) jusqu'à 1 an d'emprisonnement +
  75 000 € d'amende (375 000 € pour une personne morale).
  ⚠️ FAIRE VALIDER PAR UN JURISTE AVANT MISE EN LIGNE.
-->

# Mentions légales

_Dernière mise à jour : {{DATE_MAJ}}_

Conformément à l'article 1-1 de la loi n°2004-575 du 21 juin 2004 pour la confiance dans l'économie
numérique (LCEN, rédaction issue de la loi SREN n°2024-449), il est précisé aux utilisateurs du site
**{{SITE_NOM}}** ({{SITE_URL}}) l'identité des différents intervenants dans le cadre de sa réalisation
et de son suivi.

## 1. Éditeur du site

Le site **{{SITE_NOM}}** est édité par :

- **Nom / Raison sociale :** {{EDITEUR_NOM}}
- **Statut :** {{EDITEUR_STATUT}} _(ex. : Entrepreneur individuel — mention « EI » obligatoire ;
  auto-entrepreneur ; SAS ; etc. — source : service-public.fr F31228)_
- **Adresse :** {{EDITEUR_ADRESSE}}
- **Adresse e-mail :** {{EMAIL_CONTACT}}
- **Téléphone :** {{TELEPHONE}}
- **Numéro d'immatriculation (SIRET / RCS) :** {{SIRET}} / {{RCS}}
- **Capital social :** {{CAPITAL}} _(sociétés uniquement — mention obligatoire ; supprimer la ligne pour
  une entreprise individuelle)_
- **Numéro de TVA intracommunautaire :** {{TVA_INTRA}}
  _(ou, si franchise en base : « TVA non applicable, art. 293 B du CGI »)_
- **Directeur de la publication :** {{DIRECTEUR_PUBLICATION}}

> _Rappel LCEN art. 1-1 :_ un éditeur exerçant à titre **professionnel** doit publier ces
> informations d'identification. Le pseudonymat de l'art. 1-1 (II) est réservé aux éditeurs
> **non professionnels** — ce qui n'est probablement pas le cas d'un service vendant des abonnements.
> `[interprétation — à confirmer]`

## 2. Hébergement

Le site est hébergé par le(s) prestataire(s) suivant(s) _(un seul hébergeur suffit ; en ajouter si la
stack en compte plusieurs — front/API et back-end/base de données)_ :

- **Hébergeur :** {{HEBERGEUR_NOM}}
  - Adresse : {{HEBERGEUR_ADRESSE}}
  - Téléphone : {{HEBERGEUR_TEL}}
- _(le cas échéant)_ **Hébergeur (back-end / base de données) :** {{HEBERGEUR_BACKEND_NOM}}
  - Adresse : {{HEBERGEUR_BACKEND_ADRESSE}}

_(Le nom, l'adresse et le téléphone de chaque hébergeur sont obligatoires (LCEN art. 1-1). Si non
communiqués : `[À FOURNIR : hébergeur — nom/adresse/téléphone]`. Exemples fréquents à vérifier selon
votre stack : Vercel Inc., Supabase, OVHcloud, Scaleway, GitHub Inc. — adapter, ne pas présumer.)_

## 3. Propriété intellectuelle

L'ensemble des contenus présents sur le site {{SITE_NOM}} (textes, images, logos, code, marque) est,
sauf mention contraire, la propriété de {{EDITEUR_NOM}} ou de ses partenaires. Toute reproduction non
autorisée est interdite.

## 4. Données personnelles

Le traitement des données personnelles est décrit dans la
[Politique de confidentialité](./politique-confidentialite.md), conformément au RGPD.

## 5. Médiation de la consommation _(uniquement si le site vend — supprimer sinon)_

Conformément aux articles L616-1 et R616-1 du Code de la consommation, les informations relatives au
médiateur de la consommation figurent dans les [Conditions Générales de Vente](./cgv.md).
Médiateur compétent : **{{MEDIATEUR_NOM}}** — {{MEDIATEUR_SITE}}.
`[interprétation — sous Merchant of Record, l'obligation de médiation peut peser sur le vendeur (MoR)
plutôt que sur l'éditeur ; à trancher par un juriste, voir ../references/merchant-of-record.md]`

## 6. Vente et paiement _(uniquement si le site vend — supprimer sinon)_

Les abonnements payants sont commercialisés via **{{VENDEUR_MOR}}**, agissant en qualité de **Merchant
of Record** (vendeur légal). Les conditions de vente, la TVA et la facturation sont régies par les
[Conditions Générales de Vente](./cgv.md).
`[interprétation — répartition MoR à confirmer, voir ../references/merchant-of-record.md]`
<!-- SANS MoR (éditeur vendeur direct, ex. Stripe) : remplacer cette section par « Les abonnements sont
vendus directement par {{EDITEUR_NOM}} ; voir les CGV. » -->
<!-- {{VENDEUR_MOR}} est le vendeur (Merchant of Record) ; sa propre identité légale figure dans ses
conditions, distincte de celle de l'éditeur. `[interprétation — l'opportunité de republier l'identité du
MoR ici est à confirmer]` -->

## 7. Contact

Pour toute question : {{EMAIL_CONTACT}}.
