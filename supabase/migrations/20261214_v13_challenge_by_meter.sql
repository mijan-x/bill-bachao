-- v13: what each challenge entry did on each meter, so the dashboard can take the saving off that meter's estimate.
-- by_meter = { "<meter id>": { "s": kWh used less, "m": kWh moved out of the 7 to 11 PM peak } }.
-- Moving use does not lower a home bill (home rates are the same at every hour); only "s" changes the estimate.
alter table public.challenge_entries add column if not exists by_meter jsonb;
alter table public.challenge_entries drop constraint if exists challenge_entries_by_meter_check;
alter table public.challenge_entries add constraint challenge_entries_by_meter_check
  check (by_meter is null or (jsonb_typeof(by_meter) = 'object' and pg_column_size(by_meter) < 4000));
comment on column public.challenge_entries.by_meter is 'Per meter: s = kWh used less, m = kWh moved out of the evening peak (estimates from appliances).';
