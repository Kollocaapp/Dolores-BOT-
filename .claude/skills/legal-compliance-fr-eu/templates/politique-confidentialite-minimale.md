<!--
  POLITIQUE DE CONFIDENTIALITÉ — variante MINIMALE : site SANS compte ni base de données, avec au plus
  une mesure d'audience sans cookie et/ou un formulaire de contact. RGPD.
  SOURCES OFFICIELLES (URL + article) :
  - RGPD (UE) 2016/679 art. 13 — information lors de la collecte ; art. 11 — traitement sans
    réidentification : https://www.cnil.fr/fr/conformite-rgpd-information-des-personnes-et-transparence
  - CNIL — mesure d'audience exemptée de consentement (sans cookie, au seul service de l'éditeur) :
    https://www.cnil.fr/fr/cookies-solutions-pour-les-outils-de-mesure-daudience
  - CJUE *Breyer* C‑582/14 — l'IP est une donnée personnelle même traitée transitoirement (d'où :
    ne jamais écrire « aucune collecte de données »).
  ⚠️ FAIRE VALIDER PAR UN JURISTE. Remplir les {{PLACEHOLDERS}} ; supprimer les sections sans objet.
-->

# Politique de confidentialité

_Dernière mise à jour : {{DATE_MAJ}}_

## En bref

**{{SITE_NOM}}** collecte le strict minimum : **aucun compte**, **aucune base de données** d'utilisateurs,
**aucun cookie**, aucun suivi inter-sites, aucune publicité, aucune revente de données. La ou les seules
données traitées le sont pour {{TRAITEMENTS : décrire selon la réalité — ex. « une mesure d'audience
anonyme sans cookie » et/ou « le traitement des messages envoyés via le formulaire de contact ». Garder
uniquement les lignes correspondantes au §2}}. Détail ci-dessous, conformément au RGPD.

> Cette politique ne dit pas « aucune donnée » : toute visite transmet votre **adresse IP**, qui est une
> donnée personnelle au sens du RGPD même lorsqu'elle n'est utilisée que brièvement (CJUE *Breyer*).

> Ce document **ne remplace pas les mentions légales** (identification de l'éditeur, LCEN art. 1-1) —
> document distinct, lui aussi obligatoire (`mentions-legales.md` ou `mentions-legales-non-pro.md`).

## 1. Responsable du traitement

- **{{EDITEUR_NOM_OU_PSEUDO}}** — {{EDITEUR_CONTACT}}

## 2. Quelles données et pourquoi

Nous ne stockons **ni e-mail, ni mot de passe, ni nom, ni historique** d'utilisateur (pas de compte).

| Traitement | Données | Finalité | Base légale (RGPD art. 6) |
|---|---|---|---|
| Mesure d'audience ({{OUTIL_AUDIENCE : ex. Vercel Analytics, Plausible}} — sans cookie) | IP + agent utilisateur, traités de façon transitoire ; statistiques agrégées | Comprendre la fréquentation | {{BASE_LÉGALE : à trancher — intérêt légitime (6.1.f) OU exemption de consentement si les conditions CNIL sont réunies}} `[interprétation — à confirmer, ne pas présumer]` |
| Formulaire de contact _(le cas échéant)_ | E-mail + message du visiteur | Répondre à la demande | **Intérêt légitime** / mesure préc. contractuelle `[à adapter]` |

## 3. Cookies

**{{SITE_NOM}} ne dépose aucun cookie** et n'utilise aucun traceur nécessitant consentement : **aucun
bandeau** ne vous est présenté. `[à confirmer : vérifier que chaque outil respecte les conditions
d'exemption CNIL et qu'aucun embed tiers (police, vidéo, compteur) ne dépose de cookie]`
Source : https://www.cnil.fr/fr/cookies-solutions-pour-les-outils-de-mesure-daudience

## 4. Destinataires / transferts hors UE

- {{OUTIL_AUDIENCE}} — mesure d'audience. {{À_VÉRIFIER : pays d'hébergement ; ex. Plausible = UE ;
  Vercel = USA → garanties de transfert (CCT / Data Privacy Framework) à citer depuis le DPA.}}
- {{PRESTATAIRE_FORMULAIRE}} _(le cas échéant, ex. Formspree — USA)_ — acheminement des messages.

## 5. Conservation

Aucune donnée vous identifiant n'est conservée par l'éditeur ; les statistiques restent **anonymes et
agrégées**. Durée de rétention configurée chez le prestataire : {{DUREE_STATS}}.

## 6. Vos droits

Droits d'**accès, rectification, effacement, opposition** (RGPD art. 15-22), exerçables à
**{{EDITEUR_CONTACT}}**. Réclamation possible auprès de la **CNIL** (https://www.cnil.fr/fr/plaintes).

> Comme nous ne détenons aucune donnée permettant de vous identifier, nous pouvons être dans
> l'impossibilité de relier une demande à une personne précise sans information complémentaire
> (**RGPD art. 11**).
