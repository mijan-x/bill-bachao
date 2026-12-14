-- v10: meter rent per meter (Tk a month, as printed on the bill: Tk 10 on Palli Bidyut single-phase LT-A bills).
-- Null = unknown, so the estimate leaves it out and says so. Checked against 7 real REB bills (tests/fixtures/real-bills-reb-2026.json).
alter table public.meters add column if not exists meter_rent_tk numeric
  check (meter_rent_tk is null or (meter_rent_tk >= 0 and meter_rent_tk <= 10000));
comment on column public.meters.meter_rent_tk is 'Monthly meter rent in taka from the bill (মিটার ভাড়া); null when unknown.';
comment on column public.meters.sanctioned_kw is 'kW the demand charge is billed on: the bill''s max demand (সর্বোচ্চ চাহিদা), often the sanctioned load rounded up.';
