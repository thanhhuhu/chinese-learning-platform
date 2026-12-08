-- Per-user tables. Every row carries user_id and RLS restricts it to its owner.
-- Child tables repeat user_id and use composite foreign keys so a row can never
-- point at another user's parent row.

create type public.learning_status as enum ('new', 'learning', 'review', 'mastered', 'suspended');
create type public.content_source as enum ('dictionary', 'user', 'ai');

-- ---------------------------------------------------------------------------
-- Profiles and settings (created automatically on sign-up)
-- ---------------------------------------------------------------------------
create table public.profiles (
  id            uuid primary key references auth.users (id) on delete cascade,
  display_name  text check (char_length(display_name) <= 80),
  avatar_path   text,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);

create table public.user_settings (
  user_id               uuid primary key references auth.users (id) on delete cascade,
  ui_language           text not null default 'vi' check (ui_language in ('vi', 'en', 'zh')),
  script                text not null default 'simplified' check (script in ('simplified', 'traditional')),
  phonetic              text not null default 'pinyin' check (phonetic in ('pinyin', 'zhuyin', 'both')),
  tone_colors           boolean not null default true,
  target_exam           text not null default 'none' check (target_exam in ('hsk', 'tocfl', 'none')),
  target_level          smallint check (target_level between 1 and 9),
  daily_new_words       smallint not null default 10 check (daily_new_words between 0 and 200),
  daily_review_cards    smallint not null default 30 check (daily_review_cards between 0 and 1000),
  theme                 text not null default 'system' check (theme in ('light', 'dark', 'system')),
  gamification_enabled  boolean not null default true,
  timezone              text not null default 'Asia/Ho_Chi_Minh',
  onboarded_at          timestamptz,
  created_at            timestamptz not null default now(),
  updated_at            timestamptz not null default now()
);

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, display_name)
  values (new.id, coalesce(new.raw_user_meta_data ->> 'full_name', new.raw_user_meta_data ->> 'name'));
  insert into public.user_settings (user_id) values (new.id);
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ---------------------------------------------------------------------------
-- Vocabulary
-- ---------------------------------------------------------------------------
create table public.vocabulary (
  id               uuid primary key default gen_random_uuid(),
  user_id          uuid not null default auth.uid() references auth.users (id) on delete cascade,
  dict_entry_id    bigint references public.dict_entries (id) on delete set null,
  simplified       text not null check (char_length(simplified) between 1 and 64),
  traditional      text not null check (char_length(traditional) between 1 and 64),
  pinyin           text not null check (char_length(pinyin) between 1 and 200),
  pinyin_plain     text not null default '',        -- search key, filled by the API
  zhuyin           text,
  part_of_speech   text,
  definition_zh    text,
  hsk_level        smallint check (hsk_level between 1 and 9),
  tocfl_level      smallint check (tocfl_level between 1 and 7),
  status           public.learning_status not null default 'new',
  is_favorite      boolean not null default false,
  notes            text check (char_length(notes) <= 5000),
  image_path       text,
  audio_path       text,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  constraint vocabulary_id_user unique (id, user_id),
  constraint vocabulary_no_duplicates unique (user_id, simplified, pinyin)
);
create index vocabulary_user_status on public.vocabulary (user_id, status);
create index vocabulary_user_created on public.vocabulary (user_id, created_at desc);
create index vocabulary_user_favorite on public.vocabulary (user_id) where is_favorite;
create index vocabulary_simplified_trgm on public.vocabulary using gin (simplified extensions.gin_trgm_ops);
create index vocabulary_traditional_trgm on public.vocabulary using gin (traditional extensions.gin_trgm_ops);
create index vocabulary_pinyin_plain_trgm on public.vocabulary using gin (pinyin_plain extensions.gin_trgm_ops);

create table public.vocabulary_definitions (
  id             uuid primary key default gen_random_uuid(),
  vocabulary_id  uuid not null,
  user_id        uuid not null default auth.uid(),
  lang           text not null check (lang in ('vi', 'en')),
  text           text not null check (char_length(text) between 1 and 500),
  position       smallint not null default 0,
  source         public.content_source not null default 'user',
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  foreign key (vocabulary_id, user_id) references public.vocabulary (id, user_id) on delete cascade
);
create index vocabulary_definitions_vocab on public.vocabulary_definitions (vocabulary_id);
create index vocabulary_definitions_text_trgm on public.vocabulary_definitions using gin (lower(text) extensions.gin_trgm_ops);

create table public.vocabulary_examples (
  id              uuid primary key default gen_random_uuid(),
  vocabulary_id   uuid not null,
  user_id         uuid not null default auth.uid(),
  chinese         text not null check (char_length(chinese) between 1 and 300),
  pinyin          text,
  translation_vi  text,
  translation_en  text,
  source          public.content_source not null default 'user',
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  foreign key (vocabulary_id, user_id) references public.vocabulary (id, user_id) on delete cascade
);
create index vocabulary_examples_vocab on public.vocabulary_examples (vocabulary_id);

-- ---------------------------------------------------------------------------
-- Tags, folders, collections
-- ---------------------------------------------------------------------------
create table public.vocabulary_tags (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name        text not null check (char_length(name) between 1 and 40),
  color       text check (color ~ '^#[0-9a-fA-F]{6}$'),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  constraint vocabulary_tags_id_user unique (id, user_id),
  constraint vocabulary_tags_name unique (user_id, name)
);

create table public.vocabulary_tag_links (
  vocabulary_id  uuid not null,
  tag_id         uuid not null,
  user_id        uuid not null default auth.uid(),
  created_at     timestamptz not null default now(),
  primary key (vocabulary_id, tag_id),
  foreign key (vocabulary_id, user_id) references public.vocabulary (id, user_id) on delete cascade,
  foreign key (tag_id, user_id) references public.vocabulary_tags (id, user_id) on delete cascade
);
create index vocabulary_tag_links_tag on public.vocabulary_tag_links (tag_id);

create table public.folders (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null default auth.uid() references auth.users (id) on delete cascade,
  parent_id   uuid,
  name        text not null check (char_length(name) between 1 and 120),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  constraint folders_id_user unique (id, user_id),
  foreign key (parent_id, user_id) references public.folders (id, user_id) on delete cascade
);

create table public.vocabulary_collections (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid not null default auth.uid() references auth.users (id) on delete cascade,
  folder_id    uuid,
  name         text not null check (char_length(name) between 1 and 120),
  description  text check (char_length(description) <= 1000),
  is_public    boolean not null default false,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  constraint vocabulary_collections_id_user unique (id, user_id),
  foreign key (folder_id, user_id) references public.folders (id, user_id) on delete set null (folder_id)
);
create index vocabulary_collections_user on public.vocabulary_collections (user_id, created_at desc);

create table public.collection_items (
  collection_id  uuid not null,
  vocabulary_id  uuid not null,
  user_id        uuid not null default auth.uid(),
  position       integer not null default 0,
  created_at     timestamptz not null default now(),
  primary key (collection_id, vocabulary_id),
  foreign key (collection_id, user_id) references public.vocabulary_collections (id, user_id) on delete cascade,
  foreign key (vocabulary_id, user_id) references public.vocabulary (id, user_id) on delete cascade
);
create index collection_items_vocab on public.collection_items (vocabulary_id);

-- ---------------------------------------------------------------------------
-- Study sessions, goals, notifications
-- ---------------------------------------------------------------------------
create table public.study_sessions (
  id                uuid primary key default gen_random_uuid(),
  user_id           uuid not null default auth.uid() references auth.users (id) on delete cascade,
  kind              text not null check (kind in ('vocabulary', 'dictionary', 'review', 'writing', 'listening', 'reading', 'grammar', 'exercise')),
  started_at        timestamptz not null default now(),
  ended_at          timestamptz,
  duration_seconds  integer not null default 0 check (duration_seconds between 0 and 86400),
  items_done        integer not null default 0 check (items_done >= 0),
  created_at        timestamptz not null default now()
);
create index study_sessions_user_started on public.study_sessions (user_id, started_at desc);

create table public.learning_goals (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null default auth.uid() references auth.users (id) on delete cascade,
  period      text not null check (period in ('day', 'week', 'month')),
  metric      text not null check (metric in ('new_words', 'review_cards', 'listening_minutes', 'writing_minutes', 'reading_minutes', 'study_minutes')),
  target      integer not null check (target > 0),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  constraint learning_goals_unique unique (user_id, period, metric)
);

create table public.notifications (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null default auth.uid() references auth.users (id) on delete cascade,
  kind        text not null,
  payload     jsonb not null default '{}'::jsonb,
  read_at     timestamptz,
  created_at  timestamptz not null default now()
);
create index notifications_user_created on public.notifications (user_id, created_at desc);

-- ---------------------------------------------------------------------------
-- updated_at triggers
-- ---------------------------------------------------------------------------
create trigger profiles_updated_at before update on public.profiles for each row execute function public.set_updated_at();
create trigger user_settings_updated_at before update on public.user_settings for each row execute function public.set_updated_at();
create trigger vocabulary_updated_at before update on public.vocabulary for each row execute function public.set_updated_at();
create trigger vocabulary_definitions_updated_at before update on public.vocabulary_definitions for each row execute function public.set_updated_at();
create trigger vocabulary_examples_updated_at before update on public.vocabulary_examples for each row execute function public.set_updated_at();
create trigger vocabulary_tags_updated_at before update on public.vocabulary_tags for each row execute function public.set_updated_at();
create trigger folders_updated_at before update on public.folders for each row execute function public.set_updated_at();
create trigger vocabulary_collections_updated_at before update on public.vocabulary_collections for each row execute function public.set_updated_at();
create trigger learning_goals_updated_at before update on public.learning_goals for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- Row Level Security: owner-only on every user table
-- ---------------------------------------------------------------------------
alter table public.profiles enable row level security;
create policy profiles_owner on public.profiles for all to authenticated
  using (id = (select auth.uid())) with check (id = (select auth.uid()));

do $$
declare
  t text;
begin
  foreach t in array array[
    'user_settings', 'vocabulary', 'vocabulary_definitions', 'vocabulary_examples',
    'vocabulary_tags', 'vocabulary_tag_links', 'folders', 'vocabulary_collections',
    'collection_items', 'study_sessions', 'learning_goals', 'notifications'
  ] loop
    execute format('alter table public.%I enable row level security', t);
    execute format(
      'create policy %I on public.%I for all to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()))',
      t || '_owner', t
    );
  end loop;
end;
$$;

-- Public collections can be read by any signed-in user (sharing UI ships later).
create policy vocabulary_collections_public_read on public.vocabulary_collections
  for select to authenticated using (is_public);

-- ---------------------------------------------------------------------------
-- Dashboard statistics for the calling user, computed in one round trip.
-- ---------------------------------------------------------------------------
create or replace function public.dashboard_stats(p_tz text default 'Asia/Ho_Chi_Minh')
returns jsonb
language plpgsql
stable
security invoker
set search_path = ''
as $$
declare
  uid uuid := auth.uid();
  today date := (now() at time zone p_tz)::date;
  result jsonb;
  streak int := 0;
  d date;
begin
  if uid is null then
    raise exception 'not authenticated' using errcode = '42501';
  end if;

  -- Streak: consecutive days (ending today or yesterday) with any study session or new word.
  d := today;
  if not exists (
    select 1 from public.study_sessions s where s.user_id = uid and (s.started_at at time zone p_tz)::date = d
    union all
    select 1 from public.vocabulary v where v.user_id = uid and (v.created_at at time zone p_tz)::date = d
  ) then
    d := today - 1;
  end if;
  loop
    exit when not exists (
      select 1 from public.study_sessions s where s.user_id = uid and (s.started_at at time zone p_tz)::date = d
      union all
      select 1 from public.vocabulary v where v.user_id = uid and (v.created_at at time zone p_tz)::date = d
    );
    streak := streak + 1;
    d := d - 1;
    exit when streak > 3650;
  end loop;

  select jsonb_build_object(
    'totalWords', (select count(*) from public.vocabulary v where v.user_id = uid),
    'byStatus', (
      select jsonb_object_agg(st::text, coalesce(c.n, 0))
      from unnest(enum_range(null::public.learning_status)) st
      left join (
        select v.status, count(*) n from public.vocabulary v where v.user_id = uid group by v.status
      ) c on c.status = st
    ),
    'addedThisWeek', (
      select count(*) from public.vocabulary v
      where v.user_id = uid and (v.created_at at time zone p_tz)::date > today - 7
    ),
    'streakDays', streak,
    'studySecondsTotal', (select coalesce(sum(s.duration_seconds), 0) from public.study_sessions s where s.user_id = uid),
    'weeklyActivity', (
      select jsonb_agg(jsonb_build_object(
        'date', day::date,
        'seconds', (select coalesce(sum(s.duration_seconds), 0) from public.study_sessions s
                    where s.user_id = uid and (s.started_at at time zone p_tz)::date = day::date),
        'wordsAdded', (select count(*) from public.vocabulary v
                       where v.user_id = uid and (v.created_at at time zone p_tz)::date = day::date)
      ) order by day)
      from generate_series(today - 6, today, interval '1 day') day
    ),
    'recentWords', (
      select coalesce(jsonb_agg(r order by r."createdAt" desc), '[]'::jsonb) from (
        select v.id, v.simplified, v.traditional, v.pinyin, v.created_at as "createdAt"
        from public.vocabulary v where v.user_id = uid
        order by v.created_at desc limit 8
      ) r
    )
  ) into result;

  return result;
end;
$$;

grant execute on function public.dashboard_stats(text) to authenticated;
