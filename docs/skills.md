# Compétences externes installées (projet)

Installées dans `.claude/skills/` le 4 décembre 2026, après audit (SKILL.md et scripts lus, aucun motif dangereux).
Chargées par Claude selon la tâche (règle dans `CLAUDE.md`, « Skills : usage systématique ») : `token-efficiency` une fois par session, plus un skill spécialisé par demande. Seules leurs descriptions (~1,5 k tokens pour l'ensemble) restent en contexte ; le corps ne se charge qu'à l'appel. Elles restent invocables à la main par `/nom`.

| Commande | Source (licence) | Usage | Corps chargé à l'appel |
|---|---|---|---|
| `/token-efficiency` | denfry/claude-skills (MIT) ; skill seul, **sans hooks** | Sobriété de contexte et de réponses (chargé à chaque session) | ~3,9 k tokens |
| `/vercel-react-best-practices` | vercel-labs/agent-skills (MIT) | Performance React/Next.js du panel `web/`. `AGENTS.md` (108 Ko) : le chercher par `grep`, ne pas le lire en entier. | ~1,8 k tokens |
| `/web-design-guidelines` | vercel-labs/agent-skills ; règles figées au commit `434b7f9`, SHA-256 vérifié | Revue UI : accessibilité, UX | ~0,5 k |
| `/webapp-testing` | anthropics/skills (Apache-2.0, voir `LICENSE.txt`) | Playwright sur l'application locale. `scripts/with_server.py` lance une commande donnée par l'utilisateur (`shell=True`) : ne lui passer que des commandes du dépôt. | ~1 k |
| `/eu-web-compliance` | gricyk/claude-skill-eu-web-compliance (Apache-2.0) | Audit du code : RGPD, ePrivacy, AI Act, DSA, accessibilité. `scripts/scan.py` lit seulement les fichiers, sans réseau. | ~3 k |
| `/legal-compliance-fr-eu` | Stachboo/legal-compliance-fr-eu-skill (MIT) | Brouillons : mentions légales, CGU/CGV, confidentialité, cookies, rétractation | ~2,3 k |
| `/threejs-r3f` | cesartevisual/threejs-skills (MIT) | React Three Fiber, pour de futurs sites 3D | ~0,6 k |
| `/gsap-core`, `/gsap-timeline`, `/gsap-scrolltrigger`, `/gsap-react`, `/gsap-performance`, `/gsap-plugins`, `/gsap-utils`, `/gsap-frameworks` | greensock/gsap-skills, officiel GreenSock (MIT) | Animations GSAP : API, timelines, ScrollTrigger, React (`useGSAP`), performance, plugins | 1 à 5 k chacun (`gsap-plugins` et `gsap-scrolltrigger` ~5 k) |
| `/wnb-viewmodel-udf`, `/wnb-viewmodel-test`, `/wnb-compose-ui-test`, `/wnb-compose-animation` | wenubey/claude-android-skills (MIT, v0.1.0 juil. 2026) | Android/Kotlin : ViewModel à flux unidirectionnel, tests ViewModel et UI Compose, animations Compose | ~2 k chacun |

**Les textes juridiques sont des brouillons, pas un avis juridique** : à faire relire par un juriste avant publication.

## Routage (un spécialiste à la fois)
- Panel lent ou re-rendus → `/vercel-react-best-practices`
- Revue d'interface ou d'accessibilité → `/web-design-guidelines`
- Test navigateur automatisé → `/webapp-testing`
- Conformité RGPD / AI Act / accessibilité UE → `/eu-web-compliance`
- Rédaction de pages légales → `/legal-compliance-fr-eu`
- Scène 3D → `/threejs-r3f`
- Animation web GSAP → `/gsap-core` (puis `/gsap-scrolltrigger`, `/gsap-react`… selon le besoin)
- Android/Kotlin → `/wnb-viewmodel-udf`, `/wnb-compose-ui-test`… (conventions imposées : un seul `StateFlow`, `onAction()`). Pas d'application Android dans NEXUS aujourd'hui. `wnb-koin-feature-module` non installé (impose Koin).
- Sécurité du code et RLS : outils déjà présents (`security-review`, `supabase`), pas de doublon installé.

## Refusés (audit du 4 décembre 2026)
Hors périmètre : mobile, Apple, Windows, smart contracts (NEXUS est une simulation sans contrat). Trop lourds : `wshobson/agents` (93 plugins), `freshtechbro/claudedesignskills` (27 plugins). Doublons : `frontend-design`, `redaction-legale-numerique`, `token-efficiency` (remplacé par les règles de `CLAUDE.md`). Offensifs ou peu maintenus : `Dolphinllc`, catalogue `cybersecurity-skills` complet.
