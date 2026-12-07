-- Bill Bachao v2 core schema: profiles, meters, appliances, readings, recharges,
-- tariffs, weather cache, evening challenge, solar assumptions.
-- Users sign in anonymously (Supabase anonymous auth, role `authenticated`).
-- Every user-owned row is reachable only by its owner through RLS.
-- Reference tables (tariffs, catalog, weather, challenges, solar) are read-only to clients;
-- only the service role (Edge Functions) writes them.

-- ---------- identity ----------
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  display_name text not null check (char_length(display_name) between 1 and 60),
  username text not null check (username ~ '^[a-z0-9_]{3,24}$'),
  district text not null,
  upazila text not null,
  created_at timestamptz not null default now()
);
create unique index if not exists profiles_username_key on public.profiles (username);

-- (A profile_secrets table was created here and later dropped: see 20261208_v2_drop_profile_secrets.sql.)
create table if not exists public.profile_secrets (
  id uuid primary key references public.profiles(id) on delete cascade,
  recovery_hash text not null,
  created_at timestamptz not null default now()
);

-- ---------- meters and appliances ----------
create table if not exists public.meters (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles(id) on delete cascade,
  label text not null check (char_length(label) between 1 and 40),
  category text not null check (category in ('home','business','industry','agriculture')),
  billing text not null check (billing in ('prepaid','postpaid')),
  sanctioned_kw numeric(6,2) not null default 0 check (sanctioned_kw >= 0),
  created_at timestamptz not null default now()
);
create index if not exists meters_owner_idx on public.meters (owner_id);

create table if not exists public.appliance_catalog (
  id text primary key,
  name text not null,
  categories text[] not null,
  watts_min int not null,
  watts_max int not null,
  default_watts int not null,
  default_hours numeric(4,1) not null,
  duty numeric(3,2) not null default 1 check (duty > 0 and duty <= 1),
  period text not null check (period in ('day','evening','night','always','any')),
  icon text not null default 'bolt'
);

create table if not exists public.meter_appliances (
  id uuid primary key default gen_random_uuid(),
  meter_id uuid not null references public.meters(id) on delete cascade,
  catalog_id text references public.appliance_catalog(id),
  name text not null,
  watts int not null check (watts between 1 and 100000),
  qty int not null default 1 check (qty between 1 and 500),
  hours numeric(4,1) not null check (hours between 0 and 24),
  duty numeric(3,2) not null default 1 check (duty > 0 and duty <= 1),
  period text not null default 'any' check (period in ('day','evening','night','always','any')),
  created_at timestamptz not null default now()
);
create index if not exists meter_appliances_meter_idx on public.meter_appliances (meter_id);
create index if not exists meter_appliances_catalog_idx on public.meter_appliances (catalog_id);

-- ---------- readings and recharges ----------
create table if not exists public.readings (
  id uuid primary key default gen_random_uuid(),
  meter_id uuid not null references public.meters(id) on delete cascade,
  kwh numeric(10,1) not null check (kwh >= 0),
  source text not null check (source in ('photo','manual')),
  read_at timestamptz not null default now()
);
create index if not exists readings_meter_time_idx on public.readings (meter_id, read_at desc);

create table if not exists public.recharges (
  id uuid primary key default gen_random_uuid(),
  meter_id uuid not null references public.meters(id) on delete cascade,
  amount_tk numeric(10,2) not null check (amount_tk > 0 and amount_tk <= 100000),
  balance_after_tk numeric(10,2),
  recharged_on date not null default current_date,
  created_at timestamptz not null default now()
);
create index if not exists recharges_meter_idx on public.recharges (meter_id, recharged_on desc);

-- ---------- reference data ----------
create table if not exists public.tariffs (
  id bigserial primary key,
  category text not null check (category in ('home','business','industry','agriculture')),
  effective_from date not null,
  kind text not null check (kind in ('slab','flat')),
  data jsonb not null,             -- same shape as Energy.TARIFFS[category] in shared/energy.js
  source text not null,
  verified boolean not null default false,
  unique (category, effective_from)
);

create table if not exists public.weather_cache (
  upazila text not null,
  day date not null,
  tmax_c numeric(4,1), tmin_c numeric(4,1),
  rain_mm numeric(5,1), humidity_pct int, heat_index_c numeric(4,1),
  fetched_at timestamptz not null default now(),
  primary key (upazila, day)
);

create table if not exists public.solar_assumptions (
  id bigserial primary key,
  region text not null,
  sun_hours numeric(3,1) not null,
  performance_ratio numeric(3,2) not null,
  cost_per_kw int not null,
  daytime_share numeric(3,2) not null,
  export_credit numeric(5,2) not null default 0,
  source text not null,
  verified boolean not null default false,
  effective_from date not null,
  unique (region, effective_from)
);

-- ---------- evening challenge ----------
create table if not exists public.challenges (
  id bigserial primary key,
  day date not null unique,
  start_hour int not null default 18 check (start_hour between 0 and 23),
  end_hour int not null default 22 check (end_hour between 1 and 24),
  target_kwh numeric(4,1) not null default 1.2
);

create table if not exists public.challenge_entries (
  id uuid primary key default gen_random_uuid(),
  challenge_id bigint not null references public.challenges(id) on delete cascade,
  owner_id uuid not null references public.profiles(id) on delete cascade,
  meter_id uuid references public.meters(id) on delete set null,
  kwh_moved numeric(4,1) not null default 0 check (kwh_moved >= 0),
  actions jsonb not null default '[]',
  created_at timestamptz not null default now(),
  unique (challenge_id, owner_id)
);
create index if not exists challenge_entries_owner_idx on public.challenge_entries (owner_id);
create index if not exists challenge_entries_meter_idx on public.challenge_entries (meter_id);

-- ---------- row-level security ----------
alter table public.profiles enable row level security;
alter table public.profile_secrets enable row level security;      -- no policies: service role only
alter table public.meters enable row level security;
alter table public.appliance_catalog enable row level security;
alter table public.meter_appliances enable row level security;
alter table public.readings enable row level security;
alter table public.recharges enable row level security;
alter table public.tariffs enable row level security;
alter table public.weather_cache enable row level security;
alter table public.solar_assumptions enable row level security;
alter table public.challenges enable row level security;
alter table public.challenge_entries enable row level security;

create policy "own profile" on public.profiles for all to authenticated
  using (id = (select auth.uid())) with check (id = (select auth.uid()));
create policy "own meters" on public.meters for all to authenticated
  using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()));
create policy "own meter appliances" on public.meter_appliances for all to authenticated
  using (meter_id in (select id from public.meters where owner_id = (select auth.uid())))
  with check (meter_id in (select id from public.meters where owner_id = (select auth.uid())));
create policy "own readings" on public.readings for all to authenticated
  using (meter_id in (select id from public.meters where owner_id = (select auth.uid())))
  with check (meter_id in (select id from public.meters where owner_id = (select auth.uid())));
create policy "own recharges" on public.recharges for all to authenticated
  using (meter_id in (select id from public.meters where owner_id = (select auth.uid())))
  with check (meter_id in (select id from public.meters where owner_id = (select auth.uid())));
create policy "own challenge entries" on public.challenge_entries for all to authenticated
  using (owner_id = (select auth.uid()))
  with check (owner_id = (select auth.uid())
    and (meter_id is null or meter_id in (select id from public.meters where owner_id = (select auth.uid()))));

create policy "catalog readable" on public.appliance_catalog for select to anon, authenticated using (true);
create policy "tariffs readable" on public.tariffs for select to anon, authenticated using (true);
create policy "solar readable" on public.solar_assumptions for select to anon, authenticated using (true);
create policy "challenges readable" on public.challenges for select to authenticated using (true);
create policy "weather readable" on public.weather_cache for select to authenticated using (true);

-- Username availability without exposing other people's profiles.
create or replace function public.username_available(p_username text)
returns boolean language sql stable security definer set search_path = public as $$
  select not exists (select 1 from public.profiles where username = lower(p_username));
$$;
revoke execute on function public.username_available(text) from public;
grant execute on function public.username_available(text) to authenticated;  -- users sign in anonymously before choosing a username
