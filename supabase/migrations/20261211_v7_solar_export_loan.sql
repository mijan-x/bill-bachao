-- Go Solar: export rules from the 1 Sep 2026 notice, the bulk rate after the June 2026 order, and the solar loan fund.
-- export_share: part of each export payout the owner gets (the distribution company keeps 10% as a maintenance charge).
-- incentive_needs_battery: count the Tk 10.50 price only for battery-backed systems, as news reports describe the scheme.
-- loan: government solar loan fund terms (rate with all fees, years, interest-only years).
alter table public.solar_assumptions
  add column if not exists export_share numeric not null default 0.90,
  add column if not exists incentive_needs_battery boolean not null default true,
  add column if not exists loan jsonb not null default '{"rate": 0.06, "years": 10, "grace_years": 1}';

update public.solar_assumptions set
  export_after = 8.39,
  export_share = 0.90,
  incentive_needs_battery = true,
  loan = '{"rate": 0.06, "years": 10, "grace_years": 1}',
  model_notes = model_notes
    || '{"post_2030_rate": "Assumption: leftover units after the incentive are paid at the BPDB bulk rate, Tk 8.39 a unit from June 2026 (was Tk 7.00).",
         "battery_required_for_incentive": "News reports (bdnews24, 2 Sep 2026) say the Tk 10.50 price is for battery-based systems; the notice prices it on solar with batteries but other reports do not call a battery mandatory. The app counts it only with a battery unless you tick that your distribution company confirmed otherwise.",
         "export_share": "The distribution company keeps 10% of each quarterly export payout as a maintenance charge (The Daily Star, 4 Oct 2026).",
         "loan": "Government solar loan fund of Tk 1,500 crore through IDCOL, BIFFL and PKSF: up to 6% a year with all fees (one figure in the report says 5%), up to 10 years, one year grace (The Business Standard, 17 Sep 2026). The app assumes the grace year pays interest only."}'::jsonb,
  source = replace(source,
    'After that the model assumes the bulk rate Tk 7.04 (not verified after the June 2026 tariff rise).',
    'News reports tie the price to battery-based systems (bdnews24, 2 Sep 2026); the notice prices it on solar plus battery at Tk 8 a unit plus margin (The Financial Express; The Daily Star). The distribution company keeps 10% of each quarterly payout (The Daily Star, 4 Oct 2026). After that the model assumes the BPDB bulk rate, Tk 8.39 a unit from June 2026 (The Business Standard, Prothom Alo, 3 Jun 2026). LOAN: Tk 1,500 crore fund via IDCOL, BIFFL and PKSF, up to 6% a year with fees, up to 10 years, 1 year grace (The Business Standard, 17 Sep 2026).')
where region = 'BD-default';
