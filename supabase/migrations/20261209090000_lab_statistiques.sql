-- Laboratoire : mesures de solidité de chaque méthode.
-- random_beaten_pct : part des 100 stratégies au hasard battues sur la période jamais vue.
-- cost_stress_pct   : rendement par 30 jours avec frais et glissement doublés.
-- regimes           : résultat de chaque tranche de 30 jours selon le type de marché.
alter table public.lab_results
  add column random_beaten_pct numeric,
  add column cost_stress_pct numeric,
  add column regimes jsonb not null default '[]'::jsonb;
