-- Solar prices rechecked against Bangladesh shops (Dec 2026) and battery types with the pack sizes sold here.
alter table public.solar_assumptions
  add column if not exists hybrid_premium_per_kw int not null default 10000,
  add column if not exists battery_types jsonb not null default '{}';

update public.solar_assumptions set
  cost_per_kw = 48000, fixed_cost = 25000, inverter_cost_per_kw = 12000,
  battery_cost_per_kwh = 20000, battery_life_years = 10, battery_usable = 0.90, battery_roundtrip = 0.90,
  hybrid_premium_per_kw = 10000, panel_watts = 620, panel_area_m2 = 2.70,
  battery_types = '{
    "lfp":  {"cost_per_kwh": 20000, "life_years": 10, "usable": 0.90, "roundtrip": 0.90,
             "sizes": [{"kwh": 2.56, "pack": "24V 100Ah"}, {"kwh": 5.12, "pack": "48V 100Ah"},
                       {"kwh": 10.24, "pack": "2 x 48V 100Ah"}, {"kwh": 15.36, "pack": "3 x 48V 100Ah"}]},
    "lead": {"cost_per_kwh": 10000, "life_years": 4, "usable": 0.50, "roundtrip": 0.80,
             "sizes": [{"kwh": 2.4, "pack": "1 x 12V 200Ah tubular"}, {"kwh": 4.8, "pack": "2 x 12V 200Ah tubular"},
                       {"kwh": 9.6, "pack": "4 x 12V 200Ah tubular"}]}
  }',
  source = 'SUN: 4.5 full-sun hours x 0.75 performance = about 1,230 kWh per kW a year; a Bangladesh design study reports 1,227 kWh per kWp (IEOM 2025). Seasonal shape: NASA POWER data for Dhaka via profilesolar.com (winter 4.06, spring 5.98, summer 4.50, autumn 4.75 kWh per kW a day). '
    || 'SYSTEM COST (shop prices, Dec 2026, not installer quotes): Star Tech 5 kW on-grid package (Solis inverter + 8 x 620 W Jinko panels) Tk 2.05 lakh without installation; BDStall complete 5 kW on-grid plant with structure, cables and meter Tk 2.75 lakh; 5 kW on-grid Tk 2.6 to 3.6 lakh (Dhaka suppliers 2026). Model: Tk 25,000 fixed + Tk 48,000 per kW = Tk 2.65 lakh for 5 kW. On-grid 5 kW inverter about Tk 63,000 (BDStall) -> Tk 12,000 per kW for the year-12 swap. '
    || 'BATTERY: LiFePO4 48V/51.2V 100Ah (5.12 kWh) sells for Tk 75,000 to 1.65 lakh, mostly Tk 85,000 to 1.3 lakh (BDStall, BME, Star Tech) -> Tk 20,000 per kWh; 90% usable, 90% round trip, about 10 years. Tubular lead-acid 12V 200Ah (2.4 kWh) Tk 22,500 to 34,500 (BDStall) -> Tk 10,000 per kWh; 50% usable, 80% round trip, about 4 years (engineering assumption). '
    || 'With a battery on net metering a grid-tie hybrid inverter is needed: Solis 5 kW hybrid Tk 1.1 to 1.2 lakh vs about Tk 63,000 on-grid -> Tk 10,000 per kW extra. Self-use with a battery can use an off-grid hybrid (Growatt SPF 5000 ES Tk 45,000 to 55,000), so no extra. Star Tech 6 kW hybrid package with a 5.12 kWh LiFePO4 battery: Tk 3.45 lakh. '
    || 'EXPORT: Tk 10.50 per unit for surplus from systems installed by 28 Feb 2027, paid until 28 Feb 2030 (Power Division, Sep 2026; pv magazine; Financial Express). After that the model assumes the bulk rate Tk 7.04 (not verified after the June 2026 tariff rise). Net Metering Guideline 2025: up to 100% of sanctioned load. GRID CO2: 591 gCO2e per kWh (LowCarbonPower). PANEL: 620 W, 2.7 m2; wear 1% in year 1 then 0.5% a year, O&M 1% a year are common engineering assumptions.'
where region = 'BD-default';
