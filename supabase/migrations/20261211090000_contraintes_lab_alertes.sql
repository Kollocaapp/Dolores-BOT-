-- Contraintes alignées sur le code (5 décembre 2026). Vérifié par engine/tests/test_contrats_sql.py.
-- 1. Famille « momentum » (méthodes du laboratoire figées le 4 décembre) : sans elle, chaque cycle
--    du laboratoire échouait à l'enregistrement depuis le déploiement du 4 décembre, 13 h 17 UTC.
-- 2. Sources d'alerte « report » (bilan quotidien : jamais enregistré depuis le 2 décembre, seule la
--    notification partait) et « lab » (panne du laboratoire, nouvelle alerte).
alter table public.lab_results drop constraint lab_results_family_check;
alter table public.lab_results add constraint lab_results_family_check
  check (family in ('sma', 'breakout', 'rsi', 'macd', 'bollinger', 'momentum', 'reference'));

alter table public.alerts drop constraint alerts_source_check;
alter table public.alerts add constraint alerts_source_check
  check (source in ('system', 'security', 'risk', 'control', 'watchdog', 'report', 'lab'));
