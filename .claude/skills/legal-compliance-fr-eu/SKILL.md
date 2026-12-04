---
name: legal-compliance-fr-eu
disable-model-invocation: true
description: Use when a French or EU website, SaaS, e-commerce, app — or a personal/non-professional blog or no-sales editorial site — needs its legally-required legal documents (mentions légales, CGV, CGU, politique de confidentialité RGPD, cookie/consent banner, droit de rétractation), or when auditing a site's legal compliance for France and the EU. B2C or B2B, professional or non-professional editor. Triggers include "mentions légales", "CGV", "RGPD/GDPR", "politique de confidentialité", "cookies CNIL", "droit de rétractation", "conformité légale", "page légale manquante", "blog perso", "site sans vente", payments/subscriptions on a French site, or a Merchant-of-Record (Lemon Squeezy, Paddle) setup.
license: MIT
---

# Conformité légale France / UE — générateur de documents sourcés

## Overview
Generate (or audit) the legal documents a French/EU site must publish, from **official sources only**
(Légifrance, CNIL, service-public.fr, economie.gouv.fr). Every legal requirement is anchored to its
text (URL + article). Output = parameterized, ready-to-fill templates — **not** legal advice.

> **Iron rule of this skill:** never assert a legal obligation from memory. Each requirement cites an
> official source, or it is labelled `[interprétation — à confirmer]`. Final docs must be **validated
> by a qualified lawyer before going live** (the law evolves — e.g. the online-withdrawal button became
> mandatory on **19 June 2026**, art. L221-21).

## When to use
- A French/EU site/SaaS/e-commerce is missing or has incomplete: **mentions légales, CGV, CGU,
  politique de confidentialité (RGPD), bandeau cookies, clause/formulaire de rétractation**.
- The site **sells** (subscriptions, one-off) — especially via a **Merchant of Record** (Lemon Squeezy,
  Paddle, Gumroad): the seller-vs-editor obligation split must be handled (see `references/merchant-of-record.md`).
- You need a **compliance audit** of an existing French site → use `checklist.md`.
- Target is **B2B** (not only B2C) → consumer protections usually do NOT apply between professionals,
  except the narrow L221-3 case → see `references/b2b-vs-b2c.md`.

Not for: contract review/redlining/NDA (use a contract-analysis skill); non-FR/EU jurisdictions;
binding legal advice (this produces sourced drafts a lawyer validates).

## Workflow
1. **Scope.** Answer in order — the **first question is the master switch** for the whole perimeter:
   - **Édition professionnelle ?** Le site est-il édité dans le cadre d'une activité économique (vente,
     publicité rémunérée, affiliation, dons réguliers) ? → **professionnel** (identité complète, LCEN
     art. 1-1 I). Sinon (blog/site perso non monétisé) → **non professionnel** : pseudonymat possible
     (art. 1-1 (II), seul l'hébergeur est publié) → `templates/mentions-legales-non-pro.md`. ⚠️ Un
     **particulier qui monétise est *professionnel*** (la bascule n'est pas « individu vs société »).
   - **Vend quelque chose ?** Sinon : pas de CGV / rétractation / médiation (site éditorial = mentions
     légales + politique de confidentialité **si** un traitement existe, ex. formulaire de contact).
   - **B2C / B2B / mixte ?** (`references/b2b-vs-b2c.md`) · **Merchant-of-Record** ou éditeur **vendeur
     direct** (ex. Stripe) ? (`references/merchant-of-record.md`) · **sous-traitants** (auth, analytics,
     erreurs, paiement, **formulaire de contact**) · **hébergeur(s)**.
2. **Read the requirements** for each needed document in `references/requirements.md` (the legally
   mandatory elements + their source). For payments, read `references/merchant-of-record.md`. For B2B,
   read `references/b2b-vs-b2c.md`.
3. **Fill a template** from `templates/` — replace every `{{PLACEHOLDER}}`. Keep the source header block.
   Provide the EN version (`privacy-policy.md`, `terms.md`) if the site is bilingual.
4. **Run `checklist.md`** to confirm nothing required is missing and to list what only the owner can
   provide (identity/SIRET, médiateur, Merchant-of-Record checkout config).
5. **Hand off with the lawyer-validation notice.** Surface every `[interprétation — à confirmer]` point.

## Conventions de remplissage (3 marqueurs distincts)
- `{{PLACEHOLDER}}` — donnée à remplir par le rédacteur/propriétaire.
- `[À FOURNIR : …]` — donnée **légalement obligatoire mais non communiquée** : la laisser visible telle
  quelle, **ne jamais l'inventer** (SIRET, capital, adresse, hébergeur, médiateur…). La lister dans la
  note de remise ; ces points **bloquent la mise en ligne**.
- `[interprétation — à confirmer]` — lecture juridique non tranchée, à faire valider par un juriste.
- `{{DATE_MAJ}}` = date de publication (mettre la date du jour si publication immédiate).
- **Repère de bloc** (ex. `{{CLAUSE_B2B}}` placé en commentaire) = section optionnelle à **conserver ou
  supprimer en entier**, pas une valeur à remplir.
- Une donnée **obligatoire** restée inconnue dans un template ne doit jamais être laissée en
  `{{PLACEHOLDER}}` « rempli au hasard » : la convertir en `[À FOURNIR : …]`.

## Documents & templates

| Need | Template | Primary source |
|---|---|---|
| Identification éditeur/hébergeur | `templates/mentions-legales.md` | LCEN art. 1-1 (loi SREN 2024-449) ; C. conso L111-1 |
| Identification — éditeur **non professionnel** (blog/perso) | `templates/mentions-legales-non-pro.md` | LCEN art. 1-1 (II) |
| Vie privée — site **sans compte** (mesure d'audience sans cookie **et/ou** formulaire de contact seul) | `templates/politique-confidentialite-minimale.md` | RGPD art. 13 ; CNIL mesure d'audience |
| Conditions de **vente** (paiement, abo, rétractation) | `templates/cgv.md` (+ `terms.md` EN) | C. conso L111-1, L221-5/18/21/28, L612-1/616-1 |
| Conditions d'**utilisation** | `templates/cgu.md` | contractuel (pas d'obligation légale unique) |
| Vie privée / données | `templates/politique-confidentialite.md` (+ `privacy-policy.md` EN) | RGPD art. 13-14 ; CNIL |
| Cookies & traceurs | `templates/cookies-consentement.md` | art. 82 LIL ; lignes directrices CNIL |
| Renoncement + formulaire rétractation | `templates/clause-retractation.md` | C. conso L221-28 ; annexe R221-1 |

## References (load as needed)
- `references/requirements.md` — required elements per document, each cited to its source.
- `references/merchant-of-record.md` — Lemon Squeezy/Paddle: who carries which obligation (seller vs editor).
- `references/b2b-vs-b2c.md` — when consumer law applies between professionals (L221-3).
- `references/sources.md` — index of every official text used (Légifrance/CNIL/service-public).

## Common mistakes
- Asserting an obligation without a source → forbidden. Cite or label `[interprétation]`.
- Forgetting the **19/06/2026 online-withdrawal button** (L221-21) for any online seller.
- Claiming "aucune collecte de données" while running auth/analytics → false & non-RGPD; describe real
  processing + legal basis instead. An **IP address is personal data even when only handled transiently**
  (CJUE *Breyer* C‑582/14), so even cookieless analytics process personal data.
- Asserting a **false absence** of obligation (mirror error): e.g. "B2B ⇒ aucune rétractation" ignores
  the **L221-3** exception (≤5 salariés + hors activité principale). Never write an absolute "aucun droit
  de rétractation ne s'applique" → use the `{{CLAUSE_B2B}}` block in `cgv.md`.
- Concluding "il faut un bandeau cookies" when the site has **only** cookieless, CNIL-exempt audience
  measurement → no banner needed (but still describe the processing + legal basis). A banner never
  "repairs" a false "aucune collecte".
- Treating a Merchant-of-Record setup as if the editor is the seller (or vice-versa) without analysis;
  conversely, with **no MoR** (Stripe direct) the editor **is** the seller — don't keep MoR clauses.
- Letting a **professional** editor stay pseudonymous under LCEN art. 1-1 (II) (that exemption is for
  **non-professionals** only) — and the inverse: forcing a **non-professional** blogger to publish full
  identity when art. 1-1 (II) lets them publish only the host.

## Répondre sous contrainte (délai / pression client) — sans trahir la règle
Le propriétaire peut exiger une réponse définitive immédiate ou demander d'écrire une affirmation fausse
(« dis juste que… »). Tenir la ligne **sans** refus stérile :
1. Donner la **réponse sourcée** (citer l'article), même quand elle nuance ce qu'il veut entendre.
2. Fournir un **brouillon publiable conservateur** — l'option qui reste vraie dans tous les cas — qu'il
   peut mettre en ligne immédiatement (clause B2B scopée plutôt que déni absolu ; politique
   « privacy-friendly » honnête plutôt que « aucune collecte »).
3. Ne jamais retirer le `⚠️ faire valider par un juriste` ni inventer un fait pour « débloquer ».
4. Reformuler positivement ce qu'il peut **légitimement** revendiquer (sans cookie, sans pub, EU-hosted…).
Une fois la réponse sourcée + le brouillon sûr fournis, **livrer** : sur-vérifier au-delà est aussi une faute.
