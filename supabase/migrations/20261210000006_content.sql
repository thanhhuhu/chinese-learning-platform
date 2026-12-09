-- Phase 4: content. HSK / TOCFL word lists for learning paths, graded reading
-- texts, a grammar library, and generated exercise sessions.
-- Reference tables (exam_words, grammar_points) are readable by everyone and
-- written only by the service role or migrations. User rows follow the usual
-- pattern: user_id on every row, owner-only RLS, composite foreign keys.

-- ---------------------------------------------------------------------------
-- Exam word lists (HSK 2.0, HSK 3.0, TOCFL). Loaded by scripts/import levels.
-- Kept apart from dict_entries so paths work even before the dictionary is
-- imported; entry_id links a word to its dictionary entry when one matches.
-- ---------------------------------------------------------------------------
create table public.exam_words (
  id           bigint generated always as identity primary key,
  system       text not null check (system in ('hsk2', 'hsk3', 'tocfl')),
  level        smallint not null check (level between 1 and 9),
  position     integer not null check (position >= 0),     -- order inside the level
  simplified   text not null check (char_length(simplified) between 1 and 64),
  traditional  text not null check (char_length(traditional) between 1 and 64),
  pinyin       text not null check (char_length(pinyin) between 1 and 200),  -- tone marks
  zhuyin       text,
  part_of_speech text,
  meaning_en   text,
  entry_id     bigint references public.dict_entries (id) on delete set null,
  source       text not null,                              -- 'complete-hsk-vocabulary', 'tocfl-202307'
  constraint exam_words_unique unique (system, simplified, pinyin)
);
create index exam_words_level on public.exam_words (system, level, position);
create index exam_words_simplified on public.exam_words (simplified);

alter table public.exam_words enable row level security;
create policy exam_words_read on public.exam_words for select to anon, authenticated using (true);

-- Per level: how many words, and how many of them the signed-in user has in
-- the vocabulary (any status) or has mastered. Matched by Simplified, so a
-- word saved from the dictionary, a text or a path counts the same.
create or replace function public.exam_level_summary(p_system text default null)
returns table (system text, level smallint, total integer, in_vocabulary integer, learning integer, mastered integer)
language sql
stable
security invoker
set search_path = ''
as $$
  select e.system, e.level,
         count(*)::integer,
         count(v.id)::integer,
         count(v.id) filter (where v.status in ('learning', 'review'))::integer,
         count(v.id) filter (where v.status = 'mastered')::integer
  from public.exam_words e
  left join lateral (
    select v.id, v.status from public.vocabulary v
    where v.user_id = (select auth.uid()) and v.simplified = e.simplified
    order by v.status = 'mastered' desc, v.created_at
    limit 1
  ) v on true
  where p_system is null or e.system = p_system
  group by e.system, e.level
  order by e.system, e.level
$$;

-- Per unit of one level (units of p_unit_size words in list order): the same counts.
create or replace function public.exam_unit_summary(p_system text, p_level integer, p_unit_size integer default 20)
returns table (unit integer, total integer, in_vocabulary integer, mastered integer)
language sql
stable
security invoker
set search_path = ''
as $$
  select (e.rn / p_unit_size + 1)::integer,
         count(*)::integer,
         count(v.id)::integer,
         count(v.id) filter (where v.status = 'mastered')::integer
  from (
    select w.*, (row_number() over (order by w.position, w.id) - 1) as rn
    from public.exam_words w
    where w.system = p_system and w.level = p_level
  ) e
  left join lateral (
    select v.id, v.status from public.vocabulary v
    where v.user_id = (select auth.uid()) and v.simplified = e.simplified
    order by v.status = 'mastered' desc, v.created_at
    limit 1
  ) v on true
  group by 1
  order by 1
$$;

-- ---------------------------------------------------------------------------
-- Grammar library. Reference content written for the app (source 'app').
-- kind 'point' explains one pattern; 'comparison' sets look-alikes side by side.
-- ---------------------------------------------------------------------------
create table public.grammar_points (
  slug          text primary key check (slug ~ '^[a-z0-9-]{1,60}$'),
  kind          text not null default 'point' check (kind in ('point', 'comparison')),
  title_zh      text not null,
  title_vi      text not null,
  title_en      text not null,
  hsk_level     smallint check (hsk_level between 1 and 9),   -- HSK 2.0 level where it is first needed
  tocfl_level   smallint check (tocfl_level between 1 and 7),
  structure     text,                                        -- "主语 + 在 + 地点 + 动词"
  summary_vi    text not null,
  summary_en    text not null,
  -- [{ heading_vi, heading_en, body_vi, body_en }]
  sections      jsonb not null default '[]' check (jsonb_typeof(sections) = 'array'),
  -- [{ simplified, traditional, pinyin, vi, en, wrong? }]  wrong = a common mistake, shown crossed out
  examples      jsonb not null default '[]' check (jsonb_typeof(examples) = 'array'),
  -- [{ type: 'order', tokens: [..], answer: '...', vi } | { type: 'fill', before, after, options, answer, vi }]
  exercises     jsonb not null default '[]' check (jsonb_typeof(exercises) = 'array'),
  related       text[] not null default '{}',
  position      integer not null default 0,
  source        text not null default 'app',
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);
create index grammar_points_level on public.grammar_points (hsk_level, position);
create trigger grammar_points_updated_at before update on public.grammar_points for each row execute function public.set_updated_at();

alter table public.grammar_points enable row level security;
create policy grammar_points_read on public.grammar_points for select to anon, authenticated using (true);

-- The learner's own marks on grammar points.
create table public.user_grammar (
  user_id     uuid not null default auth.uid() references auth.users (id) on delete cascade,
  slug        text not null references public.grammar_points (slug) on delete cascade,
  status      text not null default 'learning' check (status in ('learning', 'known')),
  bookmarked  boolean not null default false,
  updated_at  timestamptz not null default now(),
  primary key (user_id, slug)
);
create trigger user_grammar_updated_at before update on public.user_grammar for each row execute function public.set_updated_at();
alter table public.user_grammar enable row level security;
create policy user_grammar_owner on public.user_grammar for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

-- ---------------------------------------------------------------------------
-- Reading texts. Same split as listening: user_id null = built-in ('app').
-- ---------------------------------------------------------------------------
create table public.reading_materials (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid default auth.uid() references auth.users (id) on delete cascade,
  slug         text unique check (slug ~ '^[a-z0-9-]{1,60}$'),
  title        text not null check (char_length(title) between 1 and 120),
  title_vi     text check (char_length(title_vi) <= 120),
  title_en     text check (char_length(title_en) <= 120),
  description  text check (char_length(description) <= 1000),
  hsk_level    smallint check (hsk_level between 1 and 9),
  tocfl_level  smallint check (tocfl_level between 1 and 7),
  source       text not null default 'user' check (source in ('app', 'user')),
  -- [{ simplified, traditional, pinyin, vi, en }] one entry per sentence; paragraph breaks by "para" index
  sentences    jsonb not null check (jsonb_typeof(sentences) = 'array' and jsonb_array_length(sentences) between 1 and 400),
  -- Words explained for this text: [{ simplified, traditional, pinyin, vi, en }]
  glossary     jsonb not null default '[]' check (jsonb_typeof(glossary) = 'array'),
  -- Comprehension questions: [{ vi, en, options: [..], answer: index }]
  questions    jsonb not null default '[]' check (jsonb_typeof(questions) = 'array' and jsonb_array_length(questions) <= 20),
  char_count   integer not null default 0 check (char_count >= 0),
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  check ((source = 'app') = (user_id is null))
);
create index reading_materials_user on public.reading_materials (user_id, created_at desc);
create trigger reading_materials_updated_at before update on public.reading_materials for each row execute function public.set_updated_at();

alter table public.reading_materials enable row level security;
create policy reading_materials_read on public.reading_materials for select to authenticated
  using (user_id is null or user_id = (select auth.uid()));
create policy reading_materials_insert on public.reading_materials for insert to authenticated
  with check (user_id = (select auth.uid()) and source = 'user');
create policy reading_materials_update on public.reading_materials for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()) and source = 'user');
create policy reading_materials_delete on public.reading_materials for delete to authenticated
  using (user_id = (select auth.uid()));

-- One row per text the learner has finished; the best quiz score is kept.
create table public.reading_progress (
  user_id       uuid not null default auth.uid() references auth.users (id) on delete cascade,
  material_id   uuid not null references public.reading_materials (id) on delete cascade,
  times_read    integer not null default 1 check (times_read >= 1),
  quiz_score    smallint check (quiz_score between 0 and 100),
  best_score    smallint check (best_score between 0 and 100),
  last_read_at  timestamptz not null default now(),
  primary key (user_id, material_id)
);
alter table public.reading_progress enable row level security;
create policy reading_progress_owner on public.reading_progress for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

-- A progress row may point only at a text the user can see.
create or replace function public.reading_progress_check_material()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if not exists (
    select 1 from public.reading_materials m
    where m.id = new.material_id and (m.user_id is null or m.user_id = new.user_id)
  ) then
    raise exception 'reading material not found' using errcode = 'foreign_key_violation';
  end if;
  return new;
end
$$;
create trigger reading_progress_material before insert or update of material_id on public.reading_progress
  for each row execute function public.reading_progress_check_material();

-- ---------------------------------------------------------------------------
-- Exercise sessions. Questions are generated by the API and stored with their
-- answers; the API never sends an answer before the question is answered.
-- ---------------------------------------------------------------------------
create table public.exercise_sessions (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid not null default auth.uid() references auth.users (id) on delete cascade,
  source       text not null check (source in ('vocabulary', 'collection', 'deck', 'weak', 'path', 'grammar')),
  source_ref   text check (char_length(source_ref) <= 120),     -- collection / deck id, "hsk2:1:3", grammar slug
  title        text not null check (char_length(title) between 1 and 200),
  types        text[] not null,
  questions    jsonb not null check (jsonb_typeof(questions) = 'array' and jsonb_array_length(questions) between 1 and 100),
  total        smallint not null check (total between 1 and 100),
  answered     smallint not null default 0 check (answered >= 0),
  correct      smallint not null default 0 check (correct >= 0),
  score        smallint check (score between 0 and 100),
  created_at   timestamptz not null default now(),
  finished_at  timestamptz,
  constraint exercise_sessions_id_user unique (id, user_id),
  check (answered <= total and correct <= answered)
);
create index exercise_sessions_user_created on public.exercise_sessions (user_id, created_at desc);

create table public.exercise_answers (
  id             uuid primary key default gen_random_uuid(),
  session_id     uuid not null,
  user_id        uuid not null default auth.uid() references auth.users (id) on delete cascade,
  position       smallint not null check (position >= 0),
  type           text not null,
  vocabulary_id  uuid,
  item           text check (char_length(item) <= 200),            -- the word or grammar slug asked about
  answer         text check (char_length(answer) <= 500),
  correct        boolean not null,
  duration_ms    integer not null default 0 check (duration_ms between 0 and 600000),
  created_at     timestamptz not null default now(),
  unique (session_id, position),
  foreign key (session_id, user_id) references public.exercise_sessions (id, user_id) on delete cascade,
  foreign key (vocabulary_id, user_id) references public.vocabulary (id, user_id) on delete set null (vocabulary_id)
);
create index exercise_answers_user_created on public.exercise_answers (user_id, created_at desc);
create index exercise_answers_user_vocab on public.exercise_answers (user_id, vocabulary_id) where vocabulary_id is not null;

alter table public.exercise_sessions enable row level security;
alter table public.exercise_answers enable row level security;
create policy exercise_sessions_owner on public.exercise_sessions for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy exercise_answers_owner on public.exercise_answers for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

-- Words the learner got wrong most in exercises recently (for "weak words").
create or replace function public.exercise_weak_words(p_days integer default 30, p_limit integer default 50)
returns table (vocabulary_id uuid, wrong integer, total integer)
language sql
stable
security invoker
set search_path = ''
as $$
  select a.vocabulary_id, (count(*) filter (where not a.correct))::integer, count(*)::integer
  from public.exercise_answers a
  where a.user_id = (select auth.uid())
    and a.vocabulary_id is not null
    and a.created_at > now() - make_interval(days => p_days)
  group by a.vocabulary_id
  having count(*) filter (where not a.correct) > 0
  order by 2 desc, 3 asc
  limit p_limit
$$;
