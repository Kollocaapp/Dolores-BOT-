# Éléments légalement requis, par document (avec source)

> Chaque ligne = une obligation rattachée à son texte. Détail des URL dans `sources.md`.

## Mentions légales — `templates/mentions-legales.md`
Source : **LCEN art. 1-1** (rédaction issue de la loi SREN n°2024-449) ; sanctions **art. 1-2** ; C. conso L111-1.
- Identité de l'éditeur : nom/raison sociale, **forme juridique**, adresse, **SIRET/RCS**, capital (société).
- **N° TVA intracommunautaire** (ou mention franchise art. 293 B CGI).
- **Directeur de la publication**.
- Moyen de **contact direct** (email + idéalement téléphone).
- **Hébergeur** : nom, adresse, téléphone.
- ⚠️ La pseudonymité (art. 1-1 (II)) est réservée à l'éditeur **non professionnel** ; un vendeur d'abonnements
  est **professionnel** → identité complète probable. `[interprétation]`
- **Master switch pro / non-pro** : si l'édition n'est **pas** professionnelle (blog/site perso non
  monétisé), seul l'hébergeur est obligatoire (art. 1-1 (II)) → `templates/mentions-legales-non-pro.md`.
  Un particulier **qui monétise** (pub, affiliation, dons réguliers, vente) redevient professionnel.

## CGV — `templates/cgv.md` (+ `terms.md` EN)
Source : C. conso **L111-1, L221-5, L221-18, L221-21, L221-28, L612-1/616-1**.
- Caractéristiques essentielles du service ; **prix TTC** et TVA ; modalités de paiement.
- Pour un abonnement : **durée, reconduction, résiliation**.
- **Droit de rétractation** (14 j, L221-18) **ou** son exception (L221-28, 13° contenu numérique) avec la
  **clause de renoncement** ; **formulaire-type** (R221-1).
- **Bouton de rétractation en ligne** (L221-21, depuis le **19/06/2026**) si vendeur en ligne.
- **Médiateur de la consommation** (nom + site) — L616-1.
- Garanties légales (conformité, vices cachés), responsabilité, droit applicable, litiges.
- Si **Merchant of Record** : clause indiquant le vendeur réel (voir `merchant-of-record.md`).
- Si **B2B/mixte** : clause excluant le régime conso pour l'acheteur pro (voir `b2b-vs-b2c.md`).

## Politique de confidentialité — `templates/politique-confidentialite.md` (+ `privacy-policy.md` EN)
Source : **RGPD art. 13-14** ; CNIL.
- Identité + contact du **responsable de traitement** (et DPO le cas échéant).
- **Finalités** et **bases légales** de chaque traitement.
- Catégories de données ; **destinataires / sous-traitants** (auth, analytics, erreurs, paiement,
  **formulaire de contact** ex. Formspree → souvent un transfert hors UE à documenter).
- ⚠️ Un simple **formulaire de contact** (sans compte ni base) suffit à déclencher le RGPD : c'est un
  traitement (e-mail + message). Site sans compte → `templates/politique-confidentialite-minimale.md`.
- **Transferts hors UE** + garanties (CCT / Data Privacy Framework) — fréquent (US : Vercel, Supabase…).
- **Durées de conservation**.
- **Droits** des personnes (accès, rectification, effacement, opposition, portabilité) + comment les exercer.
- Droit de **réclamation auprès de la CNIL**.
- ❌ Ne jamais écrire « aucune collecte de données » si auth/analytics existent → décrire le traitement réel.

## Cookies & consentement — `templates/cookies-consentement.md`
Source : **art. 82 LIL** + recommandation **CNIL**.
- Information claire avant dépôt des traceurs non essentiels.
- **Consentement** préalable ; **refuser aussi simple qu'accepter** ; choix conservé et révocable.
- Liste des traceurs, finalités, durées ; les traceurs strictement nécessaires sont exemptés.
- ⚠️ **Pas de cookie ⇒ pas de bandeau.** Une mesure d'audience **sans cookie** et conforme aux conditions
  d'exemption CNIL (au seul service de l'éditeur, sans suivi inter-sites) n'impose **aucun bandeau** de
  consentement. Décrire malgré tout le traitement + sa base dans la politique de confidentialité. `[interprétation]`

## Clause de rétractation — `templates/clause-retractation.md`
Source : C. conso **L221-28** + annexe **R221-1**.
- Clause de **renoncement exprès** pour contenu numérique à exécution immédiate (verbatim).
- **Formulaire-type** de rétractation (verbatim R221-1).

## CGU — `templates/cgu.md`
Pas d'obligation légale unique (document contractuel d'usage) : objet, accès, compte, propriété
intellectuelle, comportements interdits, disponibilité, responsabilité, résiliation, droit applicable.
