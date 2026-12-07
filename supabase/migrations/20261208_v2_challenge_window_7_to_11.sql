-- The evening peak in Bangladesh is about 7 to 11 PM, highest around 9 PM (IEEFA, in knowledge/peak.md).
update public.challenges set start_hour = 19, end_hour = 23;
alter table public.challenges alter column start_hour set default 19;
alter table public.challenges alter column end_hour set default 23;
