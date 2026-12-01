-- Nouvelles familles de méthodes dans le laboratoire (MACD, Bollinger).
alter table public.lab_results drop constraint lab_results_family_check;
alter table public.lab_results add constraint lab_results_family_check
  check (family in ('sma', 'breakout', 'rsi', 'macd', 'bollinger', 'reference'));
