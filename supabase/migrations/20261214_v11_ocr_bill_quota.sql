-- v11: allow the bill reader (ocr-bill) in the daily-quota table. Without it take_api_quota failed and
-- the app showed "Usage check failed" for every bill photo.
alter table public.api_usage drop constraint if exists api_usage_feature_check;
alter table public.api_usage add constraint api_usage_feature_check
  check (feature = any (array['ocr_meter','ocr_bill','coach_answer','agent','voice','recover']));
