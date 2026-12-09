-- Voice input (transcribe function) gets its own daily cap.
alter table public.api_usage drop constraint if exists api_usage_feature_check;
alter table public.api_usage add constraint api_usage_feature_check check (feature = any (array['ocr_meter', 'coach_answer', 'agent', 'voice']));
