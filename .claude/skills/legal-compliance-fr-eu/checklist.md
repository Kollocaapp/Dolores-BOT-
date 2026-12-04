# Checklist de conformité légale — site/SaaS France/UE

> Audit réutilisable. Coche chaque ligne. Ce qui ne peut venir que du client est marqué 🧑‍💼.
> Référence des obligations : `references/requirements.md` + `references/sources.md`.

## Documents publiés et accessibles (URL dédiée, pas seulement une modale)
- [ ] Mentions légales — `/mentions-legales`
- [ ] CGV — `/cgv` (+ `/en/terms` si bilingue)
- [ ] CGU — `/cgu`
- [ ] Politique de confidentialité — `/confidentialite` (+ `/en/privacy`)
- [ ] Bandeau cookies conforme (refus aussi simple qu'accepter) + page cookies
- [ ] Liens vers tous ces documents dans le **footer**

## Identité de l'éditeur 🧑‍💼
- [ ] **Master switch pro / non-pro** tranché : édition monétisée → professionnel (identité complète) ;
  blog/perso non monétisé → non professionnel (`mentions-legales-non-pro.md`, seul l'hébergeur publié)
- [ ] `{{EDITEUR_NOM}}`, `{{EDITEUR_STATUT}}`, `{{EDITEUR_ADRESSE}}`, `{{SIRET}}/{{RCS}}`, `{{CAPITAL}}` (société), `{{TVA_INTRA}}`
- [ ] `{{EMAIL_CONTACT}}` (cohérent avec le domaine), `{{TELEPHONE}}`, `{{DIRECTEUR_PUBLICATION}}`
- [ ] Données manquantes obligatoires laissées en `[À FOURNIR : …]` (jamais inventées) et listées au handoff
- [ ] Hébergeur(s) : `{{HEBERGEUR_NOM/ADRESSE/TEL}}`
- [ ] Décision **pseudonymat** : un éditeur **professionnel** ne peut probablement pas rester anonyme (LCEN art. 1-1 (II)). `[interprétation]`

## Vente / paiement 🧑‍💼
- [ ] Prix **TTC** affichés ; durée/reconduction/résiliation des abonnements décrites
- [ ] **Merchant of Record** ? Si oui, clause vendeur dans les CGV (voir `references/merchant-of-record.md`)
- [ ] **Rétractation** : case de **renoncement exprès** (L221-28) présente au checkout pour le numérique immédiat
- [ ] **Bouton de rétractation en ligne** (L221-21, depuis 19/06/2026) fourni par le vendeur
- [ ] **Médiateur de la consommation** : adhésion + mention (`{{MEDIATEUR_NOM/SITE}}`) — L616-1

## RGPD / données 🧑‍💼
- [ ] Liste exacte des **sous-traitants** (auth, analytics, erreurs, paiement) dans la politique
- [ ] **Transferts hors UE** documentés (CCT / DPF) pour les fournisseurs US
- [ ] Bases légales + durées de conservation + voie d'exercice des droits + mention CNIL
- [ ] Pas de claim « aucune collecte » si des données sont effectivement traitées

## B2B (si applicable)
- [ ] Cible B2C / B2B / mixte identifiée (voir `references/b2b-vs-b2c.md`)
- [ ] Clause `{{CLAUSE_B2B}}` dans les CGV si acheteurs professionnels

## Avant mise en ligne
- [ ] `{{DATE_MAJ}}` renseignée sur chaque document
- [ ] 🧑‍💼 **FAIT VALIDER PAR UN JURISTE** — ce pack est sourcé mais n'est pas un avis juridique
