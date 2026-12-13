-- v9: solar price book (one row per compatible product, best verified offer from Bangladesh sellers),
-- installation as a percentage of equipment, and an estimate for mounting, cables and protection.
-- Rows are written by scripts/prices/prices.py (rules in its docstring); the app only reads them.
create table if not exists public.solar_prices (
  key text primary key,
  kind text not null check (kind in ('battery', 'inverter', 'panel')),
  label text not null,
  chemistry text check (chemistry in ('lfp', 'lead')),
  voltage int,
  kwh numeric,
  kw numeric,
  watts int,
  price_tk int not null check (price_tk > 0),
  seller text not null,
  source_url text not null,
  verified_on date not null,
  status text not null default 'verified' check (status in ('verified', 'needs_verification', 'inactive')),
  updated_at timestamptz not null default now()
);
alter table public.solar_prices enable row level security;
drop policy if exists "solar prices are public" on public.solar_prices;
create policy "solar prices are public" on public.solar_prices for select to anon, authenticated using (true);

alter table public.solar_assumptions
  add column if not exists install_pct numeric not null default 0.04 check (install_pct between 0.03 and 0.05),
  add column if not exists bos_fixed int not null default 3000,
  add column if not exists bos_per_kw int not null default 4000;
comment on column public.solar_assumptions.install_pct is 'Installation = this share of the equipment subtotal (3% to 5%).';
comment on column public.solar_assumptions.bos_fixed is 'Mounting, cables and protection: fixed part, Tk (estimate, needs verification).';
comment on column public.solar_assumptions.bos_per_kw is 'Mounting, cables and protection: Tk per kW of panels (estimate, needs verification).';

insert into public.solar_prices (key, kind, label, chemistry, voltage, kwh, kw, watts, price_tk, seller, source_url, verified_on, status) values
('battery:lead:12v:2.4kwh', 'battery', 'Saif Power SPB-200T 12V 200Ah tubular', 'lead', 12, 2.4, null, null, 26000, 'BDStall', 'https://www.bdstall.com/details/saif-power-spb-200t-200ah-tubular-ips-battery-167517/', '2026-12-13', 'verified'),
('battery:lfp:24v:2.56kwh', 'battery', 'LVTOPSUN LVTS-256100-S4 25.6V 100Ah LiFePO4', 'lfp', 24, 2.56, null, null, 45000, 'Solar24', 'https://solar24.bd/en/batteries/lvtopsun-lvts-256100-s4-25-6v-100ah-lifepo4-battery', '2026-12-13', 'verified'),
('battery:lfp:48v:10.24kwh', 'battery', 'Zetatech 51.2V 200Ah LiFePO4', 'lfp', 48, 10.24, null, null, 165000, 'GP Tech BD', 'https://gptechbd.com/product/zetatech-1024kwh-lifepo4-battery-512v-200ah/', '2026-12-13', 'verified'),
('battery:lfp:48v:16.07kwh', 'battery', 'LVTOPSUN LVTS-512314-G3 51.2V 314Ah', 'lfp', 48, 16.07, null, null, 230000, 'Solar24', 'https://solar24.bd/en/batteries/lvtopsun-lvts-512314-g3-51-2v-314ah-lifepo4-battery', '2026-12-13', 'verified'),
('battery:lfp:48v:5.12kwh', 'battery', 'LVTOPSUN LVTS-512100-NS 51.2V 100Ah LiFePO4', 'lfp', 48, 5.12, null, null, 85000, 'Solar24', 'https://solar24.bd/en/batteries/lvtopsun-lvts-512100-ns-51-2v-100ah-lifepo4-battery', '2026-12-13', 'verified'),
('inverter:12v:1.6kw', 'inverter', 'SUNTEC Newgen 2KVA 1600W 12V off-grid hybrid', null, 12, null, 1.6, null, 19500, 'Solaric Watt', 'https://shop.solaricwatt.com/', '2026-12-13', 'verified'),
('inverter:24v:3.2kw', 'inverter', 'SUNTEC Newgen 4KVA 3200W 24V off-grid hybrid', null, 24, null, 3.2, null, 26500, 'Solaric Watt', 'https://shop.solaricwatt.com/', '2026-12-13', 'verified'),
('inverter:48v:6kw', 'inverter', 'Deye SUN-6K-OG03LP1-EU-AM2 6kW 48V off-grid hybrid', null, 48, null, 6, null, 64000, 'Solaric Watt', 'https://shop.solaricwatt.com/', '2026-12-13', 'verified'),
('panel:620w', 'panel', 'Astronergy 620W N-type bifacial', null, null, null, null, 620, 12617, 'GP Tech BD', 'https://gptechbd.com/product-category/solar-panels/', '2026-12-13', 'verified'),
('panel:625w', 'panel', 'Canadian Solar 625W N-type bifacial (SREDA approved)', null, null, null, null, 625, 12719, 'GP Tech BD', 'https://gptechbd.com/product-category/solar-panels/', '2026-12-13', 'verified'),
('panel:720w', 'panel', 'Astronergy 720W N-type bifacial', null, null, null, null, 720, 14652, 'GP Tech BD', 'https://gptechbd.com/product-category/solar-panels/', '2026-12-13', 'verified'),
('panel:730w', 'panel', 'Canadian Solar 730W N-type bifacial', null, null, null, null, 730, 14856, 'GP Tech BD', 'https://gptechbd.com/product-category/solar-panels/', '2026-12-13', 'verified')
on conflict (key) do update set kind = excluded.kind, label = excluded.label, chemistry = excluded.chemistry, voltage = excluded.voltage, kwh = excluded.kwh, kw = excluded.kw, watts = excluded.watts, price_tk = excluded.price_tk, seller = excluded.seller, source_url = excluded.source_url, verified_on = excluded.verified_on, status = excluded.status, updated_at = now();
