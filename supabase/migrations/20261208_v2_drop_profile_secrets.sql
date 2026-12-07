-- Recovery codes are stored by Supabase Auth (bcrypt) as the password of a placeholder login
-- "<username>@users.billbachao.invalid" (see supabase/functions/account). This table is not needed.
drop table if exists public.profile_secrets;
