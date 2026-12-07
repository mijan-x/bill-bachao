-- Weather cache: keep what the tips and the solar section need. `upazila` holds the cache key "district|upazila".
alter table public.weather_cache add column if not exists rain_prob_pct int;
alter table public.weather_cache add column if not exists radiation_mj numeric(5,2);
alter table public.weather_cache add column if not exists uv_max numeric(4,1);
alter table public.weather_cache add column if not exists place text;
alter table public.weather_cache add column if not exists lat numeric(8,5);
alter table public.weather_cache add column if not exists lon numeric(8,5);

-- One evening challenge per day (6 to 10 PM). Clients can read but not write these rows.
insert into public.challenges (day, start_hour, end_hour, target_kwh)
select d::date, 18, 22, 1.2 from generate_series(date '2026-12-01', date '2027-02-28', interval '1 day') as d
on conflict (day) do nothing;
