-- The first prototype's household tables, replaced by profiles, meters, meter_appliances, readings and weather_cache.
-- All were empty when dropped (8 Dec 2026); nothing in the live app, Edge Functions or database functions used them.
drop table if exists public.consents;
drop table if exists public.meter_readings;
drop table if exists public.appliances;
drop table if exists public.weather_daily;
drop table if exists public.households;
