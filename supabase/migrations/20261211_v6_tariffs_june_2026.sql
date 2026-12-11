-- June 2026 tariffs: BERC order effective 1 June 2026 (bdnews24 and Ittefaq, 3 June 2026; Bonik Barta, 4 June 2026).
-- Home: lifeline and first 75 units (SUPERSEDED: these two rates were withdrawn on 4 June 2026; see v8, which restores Tk 4.63 and Tk 5.26).
-- Business (LT commercial and office): Tk 15.36 flat; with time-of-use, Tk 18.43 peak and Tk 13.82 off-peak.
-- Agriculture (LT irrigation): Tk 6.04.
-- Demand charges, Tk per kW of sanctioned load, unchanged in June 2026 (ebill.info.bd tariff list): home 42, irrigation 42, commercial 90.
-- Industry stays a placeholder: published sources disagree on the small-industry rate.
-- Applying this changes the bills the live app shows, because the app reads its rates from this table.
update public.tariffs set
  data = '{"vat":0.05,"lifeline":{"max":50,"rate":5.32},"demandRate":42,"slabs":[[75,6.18],[200,8.5],[300,9.1],[400,9.62],[600,15.01],[null,17.35]]}',
  source = 'BERC order effective 1 June 2026 (bdnews24 and Ittefaq, 3 June 2026). Demand charge Tk 42 per kW from ebill.info.bd; check on a real bill.',
  verified = true
where category = 'home' and effective_from = '2026-06-01';

update public.tariffs set
  data = '{"vat":0.05,"rate":15.36,"peakRate":18.43,"offPeakRate":13.82,"demandRate":90}',
  source = 'BERC order effective 1 June 2026, LT commercial and office (bdnews24, 3 June 2026). Demand charge Tk 90 per kW from ebill.info.bd; check on a real bill.',
  verified = true
where category = 'business' and effective_from = '2026-06-01';

update public.tariffs set
  data = '{"vat":0.05,"rate":6.04,"peakRate":6.04,"demandRate":42}',
  source = 'BERC order effective 1 June 2026, LT irrigation (bdnews24, 3 June 2026; Bonik Barta, 4 June 2026). Demand charge Tk 42 per kW from ebill.info.bd; check on a real bill.',
  verified = true
where category = 'agriculture' and effective_from = '2026-06-01';
