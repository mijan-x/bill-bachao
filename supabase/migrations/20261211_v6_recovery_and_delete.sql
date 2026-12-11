-- Recovery codes: a one-time code shown at sign-up restores the account if the password is forgotten.
-- Only a salted SHA-256 hash is kept, in a table no browser can read (RLS on, no policies; the account function
-- uses the service role). Deleting the login (Delete my data) removes the row through the cascade.
create table if not exists public.account_recovery (
  user_id uuid primary key references auth.users(id) on delete cascade,
  code_hash text not null,
  created_at timestamptz not null default now()
);
alter table public.account_recovery enable row level security;
revoke all on public.account_recovery from anon, authenticated;

-- Recovery attempts are rate-limited per network address like the other paid or sensitive calls.
alter table public.api_usage drop constraint if exists api_usage_feature_check;
alter table public.api_usage add constraint api_usage_feature_check
  check (feature = any (array['ocr_meter', 'coach_answer', 'agent', 'voice', 'recover']));
