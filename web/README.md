# Panel NEXUS (`/web`)

Panel de suivi de la simulation : Next.js 15, TypeScript, Tailwind CSS, Supabase.

- **Connexion obligatoire avec 2FA** (application d'authentification). La base refuse toute lecture sans 2FA validée : le panel ne fait qu'afficher ce que la RLS autorise.
- **Lecture seule** : aucune page ne modifie les données (les commandes du moteur arrivent en phase 6).
- Pages : tableau de bord, marché, portefeuilles, opérations, état du système, journaux, sécurité, paramètres. Rafraîchissement toutes les 30 secondes.

## Lancer en local

```bash
cp .env.example .env.local   # URL du projet et clé publique « anon »
npm ci
npm run dev                  # http://localhost:3000
```

## Vérifications

```bash
npm test          # tests de cohérence des valeurs affichées
npm run build     # construction de production, avec vérification des types
```

Ne jamais mettre la clé `service_role` (ou `secret`) dans le panel : elle contourne la RLS.
