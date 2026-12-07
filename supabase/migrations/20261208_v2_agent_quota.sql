-- Daily caps for the energy agent use the same quota table as the other AI endpoints.
alter table public.api_usage drop constraint if exists api_usage_feature_check;
alter table public.api_usage add constraint api_usage_feature_check check (feature in ('ocr_meter','coach_answer','agent'));
