-- A reading can be the kWh register (postpaid and prepaid) and/or the prepaid balance shown on the meter.
alter table public.readings alter column kwh drop not null;
alter table public.readings add column if not exists balance_tk numeric(10,2) check (balance_tk is null or balance_tk >= 0);
alter table public.readings add constraint readings_has_value check (kwh is not null or balance_tk is not null);
