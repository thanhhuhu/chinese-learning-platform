-- Assist (Phase 5): AI conversations, achievements, planner, activity functions.
\set ON_ERROR_STOP on
begin;

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000005a1', 'a5@example.test'),
  ('00000000-0000-0000-0000-0000000005b1', 'b5@example.test');

set local role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000005a1', true);
update public.user_settings set timezone = 'Asia/Ho_Chi_Minh';

-- A's activity: two words today, one yesterday, a writing attempt and a study session
insert into public.vocabulary (simplified, traditional, pinyin, created_at) values
  ('学习', '學習', 'xuéxí', now()),
  ('朋友', '朋友', 'péngyou', now()),
  ('老师', '老師', 'lǎoshī', now() - interval '1 day');
insert into public.writing_practice (hanzi, mode, stroke_count, mistakes_per_stroke, score) values ('学', 'memory', 8, '{0,0,0,0,0,0,0,0}', 100);
insert into public.study_sessions (kind, started_at, duration_seconds) values ('writing', now(), 600);

insert into public.ai_conversations (id, title) values ('00000000-0000-0000-0000-0000000005c1', 'Hỏi về 了');
insert into public.ai_messages (conversation_id, role, content) values ('00000000-0000-0000-0000-0000000005c1', 'user', '了 dùng thế nào?');
insert into public.user_achievements (key) values ('first_word');
insert into public.planner_tasks (due_date, title, kind) values (current_date, 'Ôn thẻ', 'review');
insert into public.learning_goals (period, metric, target) values ('day', 'new_words', 5), ('week', 'writing_minutes', 30);

do $$
declare
  today date := (now() at time zone 'Asia/Ho_Chi_Minh')::date;
begin
  assert (select words from public.activity_by_day() where day = today) = 2, 'words today';
  assert (select words from public.activity_by_day() where day = today - 1) = 1, 'words yesterday';
  assert (select writing_passed from public.activity_by_day() where day = today) = 1, 'writing passed';
  assert (select study_seconds from public.activity_by_day() where day = today) = 600, 'study seconds';
  assert (select count(*) from public.activity_by_day(today, today)) = 1, 'date range';
  assert (select (public.gamification_extras() ->> 'charactersPassed')::int) = 1, 'characters passed';
  assert (select (public.gamification_extras() ->> 'aiMessages')::int) = 1, 'ai messages';
  assert (select current from public.goal_progress() where metric = 'new_words') = 2, 'daily new words goal';
  assert (select current from public.goal_progress() where metric = 'writing_minutes') = 10, 'weekly writing minutes';
  assert jsonb_array_length(public.learning_patterns(30) -> 'reviewsByHour') = 24, 'hours';
  assert (select (public.learning_patterns(30) -> 'studyByKind' ->> 'writing')::int) = 600, 'study by kind';
end $$;

-- Achievements cannot be edited (only inserted / deleted)
update public.user_achievements set unlocked_at = now() - interval '1 year';
do $$ begin
  assert (select unlocked_at > now() - interval '1 minute' from public.user_achievements where key = 'first_word'), 'achievements are not editable';
end $$;

-- B sees none of A's rows, and its functions see none of A's activity
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000005b1', true);
do $$ begin
  assert (select count(*) from public.ai_conversations) = 0, 'conversations isolated';
  assert (select count(*) from public.ai_messages) = 0, 'messages isolated';
  assert (select count(*) from public.user_achievements) = 0, 'achievements isolated';
  assert (select count(*) from public.planner_tasks) = 0, 'tasks isolated';
  assert (select count(*) from public.activity_by_day()) = 0, 'activity isolated';
  assert (select count(*) from public.goal_progress()) = 0, 'goals isolated';
  -- B cannot attach a message to A's conversation
  begin
    insert into public.ai_messages (conversation_id, role, content) values ('00000000-0000-0000-0000-0000000005c1', 'user', 'x');
    raise exception 'cross-user message should fail';
  exception when foreign_key_violation or insufficient_privilege then null;
  end;
end $$;

rollback;
