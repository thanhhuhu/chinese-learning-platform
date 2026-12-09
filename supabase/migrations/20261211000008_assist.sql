-- Phase 5: assist. AI tutor conversations, achievements, planner tasks,
-- reminders and the activity functions behind XP, streaks, the calendar and
-- the analytics page. Same pattern as before: user rows carry user_id and
-- RLS is owner-only.

-- ---------------------------------------------------------------------------
-- Settings: daily XP goal and a study reminder
-- ---------------------------------------------------------------------------
alter table public.user_settings
  add column daily_xp_goal     smallint not null default 30 check (daily_xp_goal between 10 and 500),
  add column reminder_enabled  boolean not null default false,
  add column reminder_time     time not null default '20:00';

-- ---------------------------------------------------------------------------
-- AI tutor. Kept apart from dictionary and vocabulary data: nothing here is
-- ever read as a dictionary meaning.
-- ---------------------------------------------------------------------------
create table public.ai_conversations (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null default auth.uid() references auth.users (id) on delete cascade,
  title       text not null default 'Cuộc trò chuyện mới' check (char_length(title) between 1 and 120),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  constraint ai_conversations_id_user unique (id, user_id)
);
create index ai_conversations_user_updated on public.ai_conversations (user_id, updated_at desc);
create trigger ai_conversations_updated_at before update on public.ai_conversations for each row execute function public.set_updated_at();

create table public.ai_messages (
  id               uuid primary key default gen_random_uuid(),
  conversation_id  uuid not null,
  user_id          uuid not null default auth.uid() references auth.users (id) on delete cascade,
  role             text not null check (role in ('user', 'assistant')),
  content          text not null check (char_length(content) between 1 and 20000),
  model            text check (char_length(model) <= 80),
  input_tokens     integer check (input_tokens >= 0),
  output_tokens    integer check (output_tokens >= 0),
  created_at       timestamptz not null default now(),
  foreign key (conversation_id, user_id) references public.ai_conversations (id, user_id) on delete cascade
);
create index ai_messages_conversation on public.ai_messages (conversation_id, created_at);
create index ai_messages_user_created on public.ai_messages (user_id, created_at desc);

-- One-shot AI calls (word explanations, OCR) count toward the daily limit too.
create table public.ai_usage (
  id             uuid primary key default gen_random_uuid(),
  user_id        uuid not null default auth.uid() references auth.users (id) on delete cascade,
  kind           text not null check (kind in ('chat', 'explain', 'ocr')),
  model          text check (char_length(model) <= 80),
  input_tokens   integer check (input_tokens >= 0),
  output_tokens  integer check (output_tokens >= 0),
  created_at     timestamptz not null default now()
);
create index ai_usage_user_created on public.ai_usage (user_id, created_at desc);

-- ---------------------------------------------------------------------------
-- Achievements: the rules live in packages/shared (assist.ts); a row records
-- when the learner first met one.
-- ---------------------------------------------------------------------------
create table public.user_achievements (
  user_id      uuid not null default auth.uid() references auth.users (id) on delete cascade,
  key          text not null check (key ~ '^[a-z0-9_]{1,60}$'),
  unlocked_at  timestamptz not null default now(),
  primary key (user_id, key)
);

-- ---------------------------------------------------------------------------
-- Planner: tasks on a day of the calendar. Goals reuse learning_goals.
-- ---------------------------------------------------------------------------
create table public.planner_tasks (
  id              uuid primary key default gen_random_uuid(),
  user_id         uuid not null default auth.uid() references auth.users (id) on delete cascade,
  due_date        date not null,
  title           text not null check (char_length(title) between 1 and 200),
  kind            text not null default 'custom' check (kind in ('review', 'vocabulary', 'writing', 'listening', 'reading', 'grammar', 'exercise', 'custom')),
  target_minutes  smallint check (target_minutes between 1 and 600),
  done_at         timestamptz,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);
create index planner_tasks_user_date on public.planner_tasks (user_id, due_date);
create trigger planner_tasks_updated_at before update on public.planner_tasks for each row execute function public.set_updated_at();

alter table public.ai_conversations enable row level security;
alter table public.ai_messages enable row level security;
alter table public.ai_usage enable row level security;
alter table public.user_achievements enable row level security;
alter table public.planner_tasks enable row level security;
create policy ai_conversations_owner on public.ai_conversations for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy ai_messages_owner on public.ai_messages for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy ai_usage_owner on public.ai_usage for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
-- Achievements are unlocked by the API on the learner's behalf; they can be read and inserted, never edited.
create policy user_achievements_read on public.user_achievements for select to authenticated
  using (user_id = (select auth.uid()));
create policy user_achievements_insert on public.user_achievements for insert to authenticated
  with check (user_id = (select auth.uid()));
create policy user_achievements_delete on public.user_achievements for delete to authenticated
  using (user_id = (select auth.uid()));
create policy planner_tasks_owner on public.planner_tasks for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

-- ---------------------------------------------------------------------------
-- Activity per local day, from every kind of practice. XP, streaks, the
-- heatmap and the calendar are all computed from this one function.
-- ---------------------------------------------------------------------------
create or replace function public.activity_by_day(p_from date default null, p_to date default null)
returns table (
  day date, words integer, reviews integer, reviews_correct integer, writing integer, writing_passed integer,
  practice integer, practice_correct integer, exercises integer, exercises_correct integer, readings integer, study_seconds integer
)
language sql
stable
security invoker
set search_path = ''
as $$
  with tz as (
    select coalesce((select us.timezone from public.user_settings us where us.user_id = (select auth.uid())), 'Asia/Ho_Chi_Minh') as tz
  ),
  ev as (
    select (v.created_at at time zone tz.tz)::date as d, 'word' as k, true as ok, 0 as secs
      from public.vocabulary v, tz where v.user_id = (select auth.uid())
    union all
    select (r.reviewed_at at time zone tz.tz)::date, 'review', r.rating > 1, 0
      from public.review_logs r, tz where r.user_id = (select auth.uid())
    union all
    select (w.created_at at time zone tz.tz)::date, 'writing', w.score >= 80, 0
      from public.writing_practice w, tz where w.user_id = (select auth.uid())
    union all
    select (p.created_at at time zone tz.tz)::date, 'practice', coalesce(p.correct, p.score >= 80, false), 0
      from public.practice_attempts p, tz where p.user_id = (select auth.uid())
    union all
    select (e.created_at at time zone tz.tz)::date, 'exercise', e.correct, 0
      from public.exercise_answers e, tz where e.user_id = (select auth.uid())
    union all
    select (rp.last_read_at at time zone tz.tz)::date, 'reading', true, 0
      from public.reading_progress rp, tz where rp.user_id = (select auth.uid())
    union all
    select (s.started_at at time zone tz.tz)::date, 'study', true, s.duration_seconds
      from public.study_sessions s, tz where s.user_id = (select auth.uid())
  )
  select ev.d,
         (count(*) filter (where k = 'word'))::integer,
         (count(*) filter (where k = 'review'))::integer,
         (count(*) filter (where k = 'review' and ok))::integer,
         (count(*) filter (where k = 'writing'))::integer,
         (count(*) filter (where k = 'writing' and ok))::integer,
         (count(*) filter (where k = 'practice'))::integer,
         (count(*) filter (where k = 'practice' and ok))::integer,
         (count(*) filter (where k = 'exercise'))::integer,
         (count(*) filter (where k = 'exercise' and ok))::integer,
         (count(*) filter (where k = 'reading'))::integer,
         coalesce(sum(secs), 0)::integer
  from ev
  where (p_from is null or ev.d >= p_from) and (p_to is null or ev.d <= p_to)
  group by ev.d
  order by ev.d
$$;

-- Counts the achievements need beyond the daily activity.
create or replace function public.gamification_extras()
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  select jsonb_build_object(
    'masteredWords', (select count(*) from public.vocabulary v where v.user_id = (select auth.uid()) and v.status = 'mastered'),
    'perfectExercises', (select count(*) from public.exercise_sessions s where s.user_id = (select auth.uid()) and s.score = 100 and s.total >= 5),
    'grammarKnown', (select count(*) from public.user_grammar g where g.user_id = (select auth.uid()) and g.status = 'known'),
    'charactersPassed', (select count(distinct w.hanzi) from public.writing_practice w where w.user_id = (select auth.uid()) and w.score >= 80),
    'aiMessages', (select count(*) from public.ai_messages m where m.user_id = (select auth.uid()) and m.role = 'user')
  )
$$;

-- Progress of each learning goal in its current period (day, ISO week, month).
create or replace function public.goal_progress()
returns table (id uuid, period text, metric text, target integer, current integer, period_start date)
language sql
stable
security invoker
set search_path = ''
as $$
  with tz as (
    select coalesce((select us.timezone from public.user_settings us where us.user_id = (select auth.uid())), 'Asia/Ho_Chi_Minh') as tz
  ),
  g as (
    select lg.*, (case lg.period
        when 'day' then (now() at time zone tz.tz)::date
        when 'week' then date_trunc('week', now() at time zone tz.tz)::date
        else date_trunc('month', now() at time zone tz.tz)::date end) as start_day, tz.tz
    from public.learning_goals lg, tz
    where lg.user_id = (select auth.uid())
  )
  select g.id, g.period, g.metric, g.target,
    (case g.metric
      when 'new_words' then (select count(*) from public.vocabulary v where v.user_id = g.user_id and (v.created_at at time zone g.tz)::date >= g.start_day)
      when 'review_cards' then (select count(*) from public.review_logs r where r.user_id = g.user_id and (r.reviewed_at at time zone g.tz)::date >= g.start_day)
      else (select coalesce(sum(s.duration_seconds), 0) / 60 from public.study_sessions s
            where s.user_id = g.user_id and (s.started_at at time zone g.tz)::date >= g.start_day
              and (g.metric = 'study_minutes' or s.kind = split_part(g.metric, '_', 1)))
    end)::integer,
    g.start_day
  from g
  order by g.period, g.metric
$$;

-- Patterns for the analytics page over the last p_days days.
create or replace function public.learning_patterns(p_days integer default 90)
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  with tz as (
    select coalesce((select us.timezone from public.user_settings us where us.user_id = (select auth.uid())), 'Asia/Ho_Chi_Minh') as tz
  ),
  since as (select now() - make_interval(days => greatest(1, least(p_days, 730))) as t)
  select jsonb_build_object(
    'reviewsByHour', (
      select coalesce(jsonb_agg(jsonb_build_object('hour', h, 'total', coalesce(x.total, 0), 'correct', coalesce(x.correct, 0)) order by h), '[]'::jsonb)
      from generate_series(0, 23) h
      left join (
        select extract(hour from r.reviewed_at at time zone tz.tz)::int as hr, count(*) as total, count(*) filter (where r.rating > 1) as correct
        from public.review_logs r, tz, since where r.user_id = (select auth.uid()) and r.reviewed_at >= since.t group by 1
      ) x on x.hr = h
    ),
    'studyByWeekday', (
      select coalesce(jsonb_agg(jsonb_build_object('weekday', d, 'seconds', coalesce(x.secs, 0)) order by d), '[]'::jsonb)
      from generate_series(1, 7) d
      left join (
        select extract(isodow from s.started_at at time zone tz.tz)::int as dow, sum(s.duration_seconds) as secs
        from public.study_sessions s, tz, since where s.user_id = (select auth.uid()) and s.started_at >= since.t group by 1
      ) x on x.dow = d
    ),
    'studyByKind', (
      select coalesce(jsonb_object_agg(s.kind, s.secs), '{}'::jsonb) from (
        select s.kind, sum(s.duration_seconds)::int as secs
        from public.study_sessions s, since where s.user_id = (select auth.uid()) and s.started_at >= since.t group by s.kind
      ) s
    ),
    'exercisesByType', (
      select coalesce(jsonb_agg(jsonb_build_object('type', e.type, 'total', e.total, 'correct', e.correct) order by e.total desc), '[]'::jsonb) from (
        select e.type, count(*)::int as total, (count(*) filter (where e.correct))::int as correct
        from public.exercise_answers e, since where e.user_id = (select auth.uid()) and e.created_at >= since.t group by e.type
      ) e
    ),
    'vocabularyByLevel', (
      select coalesce(jsonb_agg(jsonb_build_object('level', l.lvl, 'total', l.total, 'mastered', l.mastered) order by l.lvl), '[]'::jsonb) from (
        select coalesce(v.hsk_level, 0) as lvl, count(*)::int as total, (count(*) filter (where v.status = 'mastered'))::int as mastered
        from public.vocabulary v where v.user_id = (select auth.uid()) group by 1
      ) l
    ),
    'retentionByMonth', (
      select coalesce(jsonb_agg(jsonb_build_object('month', m.mon, 'total', m.total, 'correct', m.correct) order by m.mon), '[]'::jsonb) from (
        select to_char(r.reviewed_at at time zone tz.tz, 'YYYY-MM') as mon, count(*)::int as total, (count(*) filter (where r.rating > 1))::int as correct
        from public.review_logs r, tz
        where r.user_id = (select auth.uid()) and r.state_before in ('review', 'relearning') and r.reviewed_at >= now() - interval '12 months'
        group by 1
      ) m
    )
  )
  from tz, since
$$;

grant execute on function public.activity_by_day(date, date) to authenticated;
grant execute on function public.gamification_extras() to authenticated;
grant execute on function public.goal_progress() to authenticated;
grant execute on function public.learning_patterns(integer) to authenticated;
