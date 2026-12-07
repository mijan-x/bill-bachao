-- Seed reference data for v2. Home tariff mirrors api/tariff.py (BERC June 2026) and is marked verified.
-- Business, industry, agriculture rates and the solar assumptions are PLACEHOLDERS (verified = false):
-- replace them with dated, sourced rows before the demo. In slab JSON, an upper bound of null means "no limit".
insert into public.tariffs (category, effective_from, kind, data, source, verified) values
 ('home','2026-06-01','slab',
  '{"vat":0.05,"lifeline":{"max":50,"rate":4.63},"demandRate":0,"slabs":[[75,5.26],[200,8.5],[300,9.1],[400,9.62],[600,15.01],[null,17.35]]}',
  'BERC residential LT-A order, June 2026 billing cycle (as in api/tariff.py)', true),
 ('business','2026-06-01','flat','{"vat":0.05,"rate":10.5,"peakRate":13.0,"demandRate":100}','PLACEHOLDER: replace with BERC commercial rate', false),
 ('industry','2026-06-01','flat','{"vat":0.05,"rate":9.5,"peakRate":12.0,"demandRate":120}','PLACEHOLDER: replace with BERC industrial rate', false),
 ('agriculture','2026-06-01','flat','{"vat":0.05,"rate":5.0,"peakRate":5.0,"demandRate":0}','PLACEHOLDER: replace with BERC irrigation rate', false)
on conflict (category, effective_from) do nothing;

insert into public.solar_assumptions (region, sun_hours, performance_ratio, cost_per_kw, daytime_share, export_credit, source, verified, effective_from) values
 ('BD-default', 4.5, 0.75, 70000, 0.60, 0, 'PLACEHOLDER: replace with SREDA or installer quote', false, '2026-12-01')
on conflict (region, effective_from) do nothing;

-- Typical wattage ranges for common appliances (editable by the user per meter).
insert into public.appliance_catalog (id, name, categories, watts_min, watts_max, default_watts, default_hours, duty, period, icon) values
 ('ceiling_fan','Ceiling fan','{home,business}',50,80,70,8,1,'any','fan'),
 ('led_bulb','LED light','{home,business,industry}',7,20,12,6,1,'evening','bulb'),
 ('tube_light','Tube light','{home,business}',20,40,36,6,1,'evening','bulb'),
 ('split_ac_1t','Split AC, 1 ton','{home,business}',800,1200,1000,3,0.8,'evening','snow'),
 ('split_ac_15t','Split AC, 1.5 ton','{home,business}',1200,1600,1400,3,0.8,'evening','snow'),
 ('inverter_ac_15t','Inverter AC, 1.5 ton','{home,business}',600,1400,900,3,0.7,'evening','snow'),
 ('fridge','Refrigerator','{home}',120,180,150,24,0.4,'always','fridge'),
 ('display_fridge','Display fridge','{business}',250,500,350,24,0.5,'always','fridge'),
 ('tv_led','LED TV','{home,business}',50,120,80,4,1,'evening','tv'),
 ('washing_machine','Washing machine','{home}',400,800,500,1,1,'any','drop'),
 ('rice_cooker','Rice cooker','{home}',500,800,700,1,1,'day','flame'),
 ('iron','Iron','{home}',800,1200,1000,0.5,1,'any','flame'),
 ('water_pump_home','Water pump (home)','{home}',370,750,550,1,1,'day','drop'),
 ('router_pos','Router and POS','{home,business}',10,40,20,24,1,'always','bolt'),
 ('computer','Computer','{home,business}',60,200,120,6,1,'day','bolt'),
 ('motor_5hp','Motor, 5 HP','{industry}',3700,3700,3700,8,1,'day','gear'),
 ('compressor','Air compressor','{industry}',2200,7500,4000,6,0.6,'day','gear'),
 ('irrigation_pump','Irrigation pump','{agriculture}',3700,11000,5500,6,1,'day','drop'),
 ('chicken_shed_light','Poultry shed lights','{agriculture}',100,600,300,12,1,'night','bulb')
on conflict (id) do nothing;
