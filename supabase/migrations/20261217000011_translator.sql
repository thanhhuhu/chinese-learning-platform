-- Translator page: Claude translations are recorded in ai_usage with kind 'translate',
-- so they can have their own daily limit (TRANSLATE_DAILY_LIMIT), separate from the tutor's.
alter table public.ai_usage drop constraint if exists ai_usage_kind_check;
alter table public.ai_usage add constraint ai_usage_kind_check check (kind in ('chat', 'explain', 'ocr', 'translate'));
