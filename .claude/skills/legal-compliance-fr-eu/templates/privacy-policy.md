<!--
  PRIVACY POLICY — EN version of politique-confidentialite.md (GDPR), reusable B2C SaaS.
  OFFICIAL SOURCES (URL + article):
  - GDPR (EU) 2016/679 art. 13-14 — information at collection:
    https://www.cnil.fr/fr/reglement-europeen-protection-donnees/chapitre3
  - CNIL — GDPR compliance / transparency:
    https://www.cnil.fr/fr/conformite-rgpd-information-des-personnes-et-transparence
  This EN version is a courtesy translation of the FR policy; the FR version prevails in case of
  discrepancy. ⚠️ HAVE A LAWYER REVIEW BEFORE GOING LIVE. Fill the {{PLACEHOLDERS}}.
-->

# Privacy Policy

_Last updated: {{DATE_MAJ}}_

This policy explains how **{{SITE_NOM}}** ({{SITE_URL}}) processes your personal data, in accordance
with Regulation (EU) 2016/679 (GDPR) and the French Data Protection Act. The French version prevails.

## 1. Data controller

- **{{EDITEUR_NOM}}** — {{EDITEUR_ADRESSE}}
- Privacy contact: **{{DPO_OU_CONTACT_RGPD}}**

## 2. What data, and why (purposes & legal bases)

| Processing | Data | Purpose | Legal basis (GDPR art. 6) |
|---|---|---|---|
| Account / authentication | Email, name (Google OAuth / Supabase) | Enable sign-in and access | **Contract** (6.1.b) |
| Premium subscription | Subscription status, payment customer ID | Provide paid features | **Contract** (6.1.b) |
| Anonymous analytics | Aggregated/anonymous data (Vercel Analytics) | Traffic statistics | **Legitimate interest** / exemption if truly anonymous `[interpretation]` |
| Error monitoring | Error logs (Sentry) | Service stability & security | **Legitimate interest** (6.1.f) |
| Non-exempt cookies/trackers | see [Cookies](./cookies-consentement.md) | see that document | **Consent** (6.1.a) |

> **Local processing:** the core service processes images **entirely in the user's browser**; images
> and their metadata are **not uploaded** to our servers. `[verify technically before publishing]`

## 3. Recipients and processors

Your data may be processed by the following processors under GDPR art. 28 agreements:
**Supabase** (auth & storage of email/name), **Vercel** (hosting & anonymous analytics),
**Sentry** (error monitoring), **{{VENDEUR_MOR}}** (payment processing, as Merchant of Record).
_(Adjust to actual tooling.)_

## 4. International transfers

Some processors are located in the **United States**. Transfers rely on GDPR safeguards (Standard
Contractual Clauses and/or the Data Privacy Framework). **{{VERIFY: cite the exact mechanism in each
provider's DPA.}}** `[to confirm]`

## 5. Retention

- Account data: for the duration of the subscription, then **{{DUREE_POST_COMPTE}}** after deletion.
- Technical/error logs: **{{DUREE_LOGS}}**.
- Cookies: see the [cookie policy](./cookies-consentement.md) (max **13 months** for consent-based
  trackers, per CNIL).

## 6. Your rights

Under GDPR articles 15–22 you have the rights of **access, rectification, erasure, restriction,
objection, portability**, and to withdraw consent at any time. To exercise them:
**{{DPO_OU_CONTACT_RGPD}}**. We reply within one month.

## 7. Complaint to the supervisory authority

You may lodge a complaint with the **CNIL** (French DPA), 3 place de Fontenoy, 75007 Paris —
https://www.cnil.fr/en/home.

## 8. Changes

This policy may be updated; the "Last updated" date reflects the latest version.
