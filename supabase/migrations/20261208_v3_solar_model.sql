-- Solar designer: every number the model uses lives here, with its source, so nothing is hidden in code.
alter table public.solar_assumptions
  add column if not exists fixed_cost int not null default 25000,
  add column if not exists battery_cost_per_kwh int not null default 25000,
  add column if not exists battery_life_years int not null default 10,
  add column if not exists battery_roundtrip numeric(3,2) not null default 0.90,
  add column if not exists battery_usable numeric(3,2) not null default 0.90,
  add column if not exists inverter_cost_per_kw int not null default 15000,
  add column if not exists inverter_life_years int not null default 12,
  add column if not exists degradation_first numeric(4,3) not null default 0.010,
  add column if not exists degradation_per_year numeric(4,3) not null default 0.005,
  add column if not exists om_pct numeric(4,3) not null default 0.010,
  add column if not exists export_incentive numeric(5,2) not null default 10.50,
  add column if not exists incentive_until date not null default '2030-02-28',
  add column if not exists install_deadline date not null default '2027-02-28',
  add column if not exists export_after numeric(5,2) not null default 7.04,
  add column if not exists panel_watts int not null default 580,
  add column if not exists panel_area_m2 numeric(4,2) not null default 2.58,
  add column if not exists roof_m2_per_kw numeric(4,1) not null default 7.0,
  add column if not exists grid_co2_kg numeric(4,3) not null default 0.591,
  add column if not exists analysis_years int not null default 25,
  add column if not exists season_kwh_per_kw_day jsonb not null default '[4.06,4.06,5.98,5.98,5.98,4.50,4.50,4.50,4.75,4.75,4.75,4.06]',
  add column if not exists model_notes jsonb not null default '{}';

update public.solar_assumptions set
  cost_per_kw = 55000, fixed_cost = 25000, battery_cost_per_kwh = 25000, inverter_cost_per_kw = 15000,
  verified = false,
  source = 'SUN: 4.5 full-sun hours x 0.75 performance = about 1,230 kWh per kW a year; a Bangladesh design study reports 1,227 kWh per kWp (IEOM 2025). Seasonal shape: NASA POWER hourly data for Dhaka via profilesolar.com (winter 4.06, spring 5.98, summer 4.50, autumn 4.75 kWh per kW a day). COST (market estimates, not quotes): 5 kW on-grid without battery Tk 2.6 to 3.6 lakh, panels Tk 21 to 23 per W, inverter Tk 65,000 to 1.19 lakh (Samiul Hasan, Dhaka suppliers 2026); installer lists 5 kW from Tk 2.75 lakh; real homes: 5.23 kW for Tk 1.84 lakh (BSS, 2023 install) and 7 x 585 W for about Tk 1.73 lakh. The model uses Tk 25,000 fixed + Tk 55,000 per kW, which gives about Tk 3.0 lakh for 5 kW. BATTERY: LiFePO4 Tk 16,000 to 22,000 per kWh (market estimate) up to Tk 35,000 to 45,000 (op-ed); model uses Tk 25,000 per kWh including the hybrid-inverter premium; life 8 to 10 years. EXPORT: Tk 10.50 per unit for surplus from systems installed by 28 Feb 2027, paid until 28 Feb 2030 (Power Division notification, 1 Sep 2026; Financial Express, bdnews24, pv magazine). After that the model assumes the bulk rate Tk 7.04 (Observer, 2024; not verified after the June 2026 tariff rise). Net Metering Guideline 2025: single-phase allowed, up to 100% of sanctioned load (pv magazine, Sep 2025). GRID CO2: 591 gCO2e per kWh (LowCarbonPower, Sep 2025 to Aug 2026). PANEL: 580 W, 2.58 m2 typical datasheet; wear 1% in year 1 then 0.5% a year, inverter swap at year 12, O&M 1% of system a year are common engineering assumptions, not Bangladesh measurements.',
  model_notes = '{"battery_required_for_incentive":"Unclear. The official notice does not say a battery is required; at least one analyst says it is. Confirm with your distribution company.","cost_basis":"Market estimates, not installer quotes. Get two quotes.","post_2030_rate":"Assumption: bulk supply tariff Tk 7.04 (Feb 2024). Not verified after June 2026."}'
where region = 'BD-default';
