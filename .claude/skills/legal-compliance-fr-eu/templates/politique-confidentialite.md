<!--
  POLITIQUE DE CONFIDENTIALITÉ — modèle FR (RGPD), réutilisable SaaS B2C.
  SOURCES OFFICIELLES (URL + article) :
  - RGPD (UE) 2016/679 art. 13-14 — information lors de la collecte :
    https://www.cnil.fr/fr/reglement-europeen-protection-donnees/chapitre3
  - CNIL — Conformité RGPD : informer les personnes et assurer la transparence :
    https://www.cnil.fr/fr/conformite-rgpd-information-des-personnes-et-transparence
  - CNIL — Les bases légales : https://www.cnil.fr/fr/les-bases-legales
  - CNIL — Droits des personnes : https://www.cnil.fr/fr/passer-laction/les-droits-des-personnes-sur-leurs-donnees
  Éléments obligatoires (RGPD art. 13) : identité/coordonnées du responsable, finalités, base légale,
  destinataires/sous-traitants, transferts hors UE + garanties, durées de conservation, droits +
  modalités d'exercice + réclamation CNIL, source des données, caractère obligatoire/facultatif.
  ⚠️ FAIRE VALIDER PAR UN JURISTE. Remplir les {{PLACEHOLDERS}} et AJUSTER la liste des traitements
  à la réalité technique (ne pas déclarer un traitement inexistant, ni en omettre un réel).
-->

# Politique de confidentialité

_Dernière mise à jour : {{DATE_MAJ}}_

La présente politique décrit comment **{{SITE_NOM}}** ({{SITE_URL}}) traite vos données à caractère
personnel, conformément au Règlement (UE) 2016/679 (RGPD) et à la loi Informatique et Libertés.

## 1. Responsable du traitement

- **{{EDITEUR_NOM}}** — {{EDITEUR_ADRESSE}}
- Contact pour les questions de données personnelles : **{{DPO_OU_CONTACT_RGPD}}**

## 2. Quelles données et pourquoi (finalités & bases légales)

> Source bases légales : https://www.cnil.fr/fr/les-bases-legales

| Traitement | Données concernées | Finalité | Base légale (RGPD art. 6) |
|---|---|---|---|
| Création de compte / authentification | E-mail, nom (via Google OAuth / Supabase) | Permettre la connexion et l'accès au service | **Exécution du contrat** (art. 6.1.b) |
| Gestion de l'abonnement premium | Statut d'abonnement, identifiant client paiement | Fournir les fonctionnalités payantes | **Exécution du contrat** (art. 6.1.b) |
| Mesure d'audience | IP + agent utilisateur traités de façon transitoire ; statistiques agrégées (ex. Vercel Analytics, Plausible — sans cookie) | Statistiques de fréquentation | **Intérêt légitime** (art. 6.1.f) ou exemption de consentement si configurée conforme CNIL `[interprétation — voir cookies ; une mesure sans cookie peut être sans bandeau]` |
| Suivi des erreurs techniques | Logs d'erreur (Sentry) | Stabilité et sécurité du service | **Intérêt légitime** (art. 6.1.f) |
| Cookies/traceurs non exemptés | cf. [Cookies & consentement](./cookies-consentement.md) | cf. ce document | **Consentement** (art. 6.1.a) |

> **Important — traitement local :** le cœur du service ({{SITE_NOM}}) traite les **images
> entièrement dans le navigateur de l'utilisateur** ; les images et leurs métadonnées **ne sont pas
> téléversées** sur nos serveurs. `[à confirmer techniquement avant publication]`

## 3. Destinataires et sous-traitants

Vos données peuvent être traitées par les sous-traitants suivants, dans le cadre de contrats
conformes à l'article 28 du RGPD :

- **Supabase** — authentification et stockage (e-mail, nom).
- **Vercel** — hébergement et mesure d'audience (sans cookie).
- **Plausible** — mesure d'audience sans cookie (hébergée dans l'UE) _(exemple alternatif courant)_.
- **Sentry** — supervision des erreurs.
- **{{VENDEUR_MOR}}** — traitement des paiements (en tant que Merchant of Record).

_(Exemples — ADAPTER à la réalité : supprimer/ajouter selon les outils réellement utilisés. Un site
sans compte ni base peut n'avoir qu'un outil d'audience et/ou un formulaire de contact — dans ce cas,
utiliser plutôt `politique-confidentialite-minimale.md`.)_

## 4. Transferts hors Union européenne

Certains sous-traitants sont situés aux **États-Unis**. Les transferts s'appuient sur les garanties
prévues par le RGPD (clauses contractuelles types et/ou Data Privacy Framework). **{{À_VÉRIFIER : citer
le mécanisme exact figurant dans le DPA de chaque fournisseur.}}** `[à confirmer]`

## 5. Durées de conservation

- Données de compte : pendant la durée de l'abonnement, puis **{{DUREE_POST_COMPTE}}** après
  suppression du compte.
- Logs techniques / erreurs : **{{DUREE_LOGS}}**.
- Cookies : durée précisée dans la [politique cookies](./cookies-consentement.md) (au maximum
  **13 mois** pour les traceurs nécessitant consentement — recommandation CNIL).

## 6. Vos droits

Conformément aux articles 15 à 22 du RGPD, vous disposez des droits suivants : **accès,
rectification, effacement, limitation, opposition, portabilité**, et retrait du consentement à tout
moment (sans effet rétroactif). Vous pouvez aussi définir des **directives post-mortem**.

> Source : https://www.cnil.fr/fr/passer-laction/les-droits-des-personnes-sur-leurs-donnees

Pour exercer ces droits : **{{DPO_OU_CONTACT_RGPD}}**. Nous répondons dans un délai d'un mois.

> Si le site ne conserve **aucune donnée permettant de vous identifier** (pas de compte), il peut nous
> être impossible de relier une demande à une personne sans informations complémentaires (**RGPD
> art. 11**). `[à adapter selon la réalité du traitement]`

## 7. Réclamation auprès de la CNIL

Vous pouvez introduire une réclamation auprès de la **CNIL** (Commission nationale de l'informatique
et des libertés), 3 place de Fontenoy, 75007 Paris — https://www.cnil.fr/fr/plaintes.

## 8. Modifications

La présente politique peut être mise à jour. La date de dernière mise à jour figure en tête de
document.
