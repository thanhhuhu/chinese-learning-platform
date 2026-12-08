-- Phase 2: flashcard decks, cards with FSRS scheduling state, review history.
-- Same pattern as Phase 1: every row carries user_id, RLS is owner-only, and
-- child tables use composite foreign keys so they cannot point at another
-- user's rows. Scheduling is computed in the API (ts-fsrs); the database
-- stores the result and applies it atomically in record_review().

create type public.card_direction as enum (
  'hanzi_vi',      -- Hanzi -> Vietnamese meaning
  'vi_hanzi',      -- Vietnamese meaning -> Hanzi
  'hanzi_pinyin',  -- Hanzi -> Pinyin
  'pinyin_hanzi',  -- Pinyin -> Hanzi
  'hanzi_en',      -- Hanzi -> English meaning
  'audio_hanzi',   -- listen -> recognise the word
  'custom'         -- free front / back text
);
create type public.card_state as enum ('new', 'learning', 'review', 'relearning');

alter table public.user_settings
  add column desired_retention real not null default 0.9 check (desired_retention between 0.7 and 0.97);

-- ---------------------------------------------------------------------------
-- Decks
-- ---------------------------------------------------------------------------
create table public.flashcard_decks (
  id                    uuid primary key default gen_random_uuid(),
  user_id               uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name                  text not null check (char_length(name) between 1 and 120),
  description           text check (char_length(description) <= 1000),
  directions            public.card_direction[] not null default '{hanzi_vi}' check (cardinality(directions) between 1 and 6),
  source_collection_id  uuid,
  created_at            timestamptz not null default now(),
  updated_at            timestamptz not null default now(),
  constraint flashcard_decks_id_user unique (id, user_id),
  foreign key (source_collection_id, user_id) references public.vocabulary_collections (id, user_id) on delete set null (source_collection_id)
);
create index flashcard_decks_user on public.flashcard_decks (user_id, created_at desc);

-- ---------------------------------------------------------------------------
-- Cards
-- ---------------------------------------------------------------------------
create table public.flashcards (
  id               uuid primary key default gen_random_uuid(),
  user_id          uuid not null default auth.uid(),
  deck_id          uuid not null,
  vocabulary_id    uuid,
  direction        public.card_direction not null,
  front            text check (char_length(front) <= 500),
  back             text check (char_length(back) <= 2000),
  -- FSRS state
  state            public.card_state not null default 'new',
  due              timestamptz not null default now(),
  stability        double precision not null default 0 check (stability >= 0),
  difficulty       double precision not null default 0 check (difficulty >= 0),
  elapsed_days     integer not null default 0 check (elapsed_days >= 0),
  scheduled_days   integer not null default 0 check (scheduled_days >= 0),
  learning_steps   integer not null default 0 check (learning_steps >= 0),
  reps             integer not null default 0 check (reps >= 0),
  lapses           integer not null default 0 check (lapses >= 0),
  last_review      timestamptz,
  -- Tracking
  correct_count    integer not null default 0 check (correct_count >= 0),
  incorrect_count  integer not null default 0 check (incorrect_count >= 0),
  suspended        boolean not null default false,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  constraint flashcards_id_user unique (id, user_id),
  -- NULL vocabulary_id values are distinct, so custom cards are not limited by this.
  constraint flashcards_word_direction unique (deck_id, vocabulary_id, direction),
  constraint flashcards_content check (
    (direction = 'custom' and vocabulary_id is null and front is not null and back is not null)
    or (direction <> 'custom' and vocabulary_id is not null)
  ),
  foreign key (deck_id, user_id) references public.flashcard_decks (id, user_id) on delete cascade,
  foreign key (vocabulary_id, user_id) references public.vocabulary (id, user_id) on delete cascade
);
create index flashcards_user_due on public.flashcards (user_id, due) where not suspended;
create index flashcards_deck_state on public.flashcards (deck_id, state);
create index flashcards_vocabulary on public.flashcards (vocabulary_id) where vocabulary_id is not null;

-- ---------------------------------------------------------------------------
-- Review history: one row per answer
-- ---------------------------------------------------------------------------
create table public.review_logs (
  id              uuid primary key default gen_random_uuid(),
  user_id         uuid not null default auth.uid(),
  card_id         uuid not null,
  deck_id         uuid not null,
  rating          smallint not null check (rating between 1 and 4),   -- 1 Again, 2 Hard, 3 Good, 4 Easy
  state_before    public.card_state not null,
  due_before      timestamptz not null,
  elapsed_days    integer not null default 0,
  scheduled_days  integer not null default 0,                          -- interval given by this answer
  stability       double precision not null,                           -- after the answer
  difficulty      double precision not null,                           -- after the answer
  reviewed_at     timestamptz not null default now(),
  duration_ms     integer not null default 0 check (duration_ms between 0 and 600000),
  card_before     jsonb not null,                                      -- full card snapshot, for undo
  created_at      timestamptz not null default now(),
  foreign key (card_id, user_id) references public.flashcards (id, user_id) on delete cascade,
  foreign key (deck_id, user_id) references public.flashcard_decks (id, user_id) on delete cascade
);
create index review_logs_user_reviewed on public.review_logs (user_id, reviewed_at desc);
create index review_logs_card_reviewed on public.review_logs (card_id, reviewed_at desc);
create index review_logs_deck_reviewed on public.review_logs (deck_id, reviewed_at desc);

create trigger flashcard_decks_updated_at before update on public.flashcard_decks for each row execute function public.set_updated_at();
create trigger flashcards_updated_at before update on public.flashcards for each row execute function public.set_updated_at();

alter table public.flashcard_decks enable row level security;
alter table public.flashcards enable row level security;
alter table public.review_logs enable row level security;
create policy flashcard_decks_owner on public.flashcard_decks for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy flashcards_owner on public.flashcards for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy review_logs_owner on public.review_logs for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

-- study_sessions already allows kind 'review'.

-- ---------------------------------------------------------------------------
-- Helpers
-- ---------------------------------------------------------------------------

-- Start of the user's current day, and of the next one, in their time zone.
create or replace function public.user_day_bounds(p_now timestamptz default now(), out day_start timestamptz, out day_end timestamptz, out tz text)
language sql
stable
security invoker
set search_path = ''
as $$
  with s as (
    select coalesce((select us.timezone from public.user_settings us where us.user_id = auth.uid()), 'Asia/Ho_Chi_Minh') as tz
  )
  select
    (date_trunc('day', p_now at time zone s.tz)) at time zone s.tz,
    (date_trunc('day', p_now at time zone s.tz) + interval '1 day') at time zone s.tz,
    s.tz
  from s
$$;

-- Keeps vocabulary.status in step with the word's cards (suspended words are left alone).
-- Mirrors vocabularyStatusFromCards() in packages/shared/src/srs.ts.
create or replace function public.refresh_vocabulary_status(p_vocabulary_id uuid)
returns void
language sql
security invoker
set search_path = ''
as $$
  update public.vocabulary v
  set status = s.status
  from (
    select case
      when bool_and(f.state = 'review' and f.scheduled_days >= 21) then 'mastered'
      when bool_or(f.state in ('learning', 'relearning')) then 'learning'
      when bool_or(f.state = 'review') then 'review'
      else 'new'
    end::public.learning_status as status
    from public.flashcards f
    where f.vocabulary_id = p_vocabulary_id and not f.suspended
    having count(*) > 0
  ) s
  where v.id = p_vocabulary_id and v.status <> 'suspended' and v.status <> s.status
$$;

-- ---------------------------------------------------------------------------
-- record_review: apply one answer atomically.
-- p_card holds the new FSRS fields computed by the API. p_expected_reps guards
-- against the same card being answered twice (double click, two tabs).
-- ---------------------------------------------------------------------------
create or replace function public.record_review(
  p_card_id uuid,
  p_expected_reps integer,
  p_rating integer,
  p_card jsonb,
  p_reviewed_at timestamptz default now(),
  p_duration_ms integer default 0
)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  c public.flashcards;
  log_id uuid;
begin
  if auth.uid() is null then
    raise exception 'not authenticated' using errcode = '42501';
  end if;
  if p_rating not between 1 and 4 then
    raise exception 'invalid rating' using errcode = '22023';
  end if;

  select * into c from public.flashcards where id = p_card_id for update;
  if not found then
    raise exception 'card not found' using errcode = 'P0002';
  end if;
  if c.reps <> p_expected_reps then
    raise exception 'card was already reviewed' using errcode = '40001';
  end if;

  insert into public.review_logs (
    user_id, card_id, deck_id, rating, state_before, due_before, elapsed_days, scheduled_days,
    stability, difficulty, reviewed_at, duration_ms, card_before
  ) values (
    c.user_id, c.id, c.deck_id, p_rating, c.state, c.due, (p_card ->> 'elapsed_days')::integer,
    (p_card ->> 'scheduled_days')::integer, (p_card ->> 'stability')::double precision,
    (p_card ->> 'difficulty')::double precision, p_reviewed_at, least(greatest(coalesce(p_duration_ms, 0), 0), 600000),
    to_jsonb(c)
  ) returning id into log_id;

  update public.flashcards set
    state           = (p_card ->> 'state')::public.card_state,
    due             = (p_card ->> 'due')::timestamptz,
    stability       = (p_card ->> 'stability')::double precision,
    difficulty      = (p_card ->> 'difficulty')::double precision,
    elapsed_days    = (p_card ->> 'elapsed_days')::integer,
    scheduled_days  = (p_card ->> 'scheduled_days')::integer,
    learning_steps  = (p_card ->> 'learning_steps')::integer,
    reps            = (p_card ->> 'reps')::integer,
    lapses          = (p_card ->> 'lapses')::integer,
    last_review     = (p_card ->> 'last_review')::timestamptz,
    correct_count   = correct_count + case when p_rating > 1 then 1 else 0 end,
    incorrect_count = incorrect_count + case when p_rating = 1 then 1 else 0 end
  where id = c.id
  returning * into c;

  if c.vocabulary_id is not null then
    perform public.refresh_vocabulary_status(c.vocabulary_id);
  end if;

  return jsonb_build_object('logId', log_id, 'card', to_jsonb(c));
end;
$$;

-- Undo the most recent answer on a card: restore the snapshot and drop the log row.
create or replace function public.undo_review(p_log_id uuid)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  l public.review_logs;
  prev public.flashcards;
  c public.flashcards;
begin
  select * into l from public.review_logs where id = p_log_id;
  if not found then
    raise exception 'review not found' using errcode = 'P0002';
  end if;
  if exists (select 1 from public.review_logs r where r.card_id = l.card_id and r.reviewed_at > l.reviewed_at) then
    raise exception 'only the latest review of a card can be undone' using errcode = '40001';
  end if;

  prev := jsonb_populate_record(null::public.flashcards, l.card_before);
  update public.flashcards set
    state = prev.state, due = prev.due, stability = prev.stability, difficulty = prev.difficulty,
    elapsed_days = prev.elapsed_days, scheduled_days = prev.scheduled_days, learning_steps = prev.learning_steps,
    reps = prev.reps, lapses = prev.lapses, last_review = prev.last_review,
    correct_count = prev.correct_count, incorrect_count = prev.incorrect_count
  where id = l.card_id
  returning * into c;
  delete from public.review_logs where id = l.id;

  if c.vocabulary_id is not null then
    perform public.refresh_vocabulary_status(c.vocabulary_id);
  end if;
  return to_jsonb(c);
end;
$$;

-- ---------------------------------------------------------------------------
-- review_queue: today's cards for the caller, honouring the daily limits in
-- user_settings (limits count across all decks).
--   * learning / relearning cards due within the learn-ahead window (no limit)
--   * review cards due before the end of today, oldest first, up to
--     daily_review_cards minus review-state answers already given today
--   * new cards in the order they were added, up to daily_new_words minus
--     new cards already started today
-- ---------------------------------------------------------------------------
create or replace function public.review_queue(
  p_deck_id uuid default null,
  p_now timestamptz default now(),
  p_learn_ahead_minutes integer default 20
)
returns setof public.flashcards
language plpgsql
stable
security invoker
set search_path = ''
as $$
declare
  uid uuid := auth.uid();
  b record;
  new_limit int;
  review_limit int;
  new_done int;
  review_done int;
begin
  if uid is null then
    raise exception 'not authenticated' using errcode = '42501';
  end if;
  select * into b from public.user_day_bounds(p_now);
  select coalesce(us.daily_new_words, 10), coalesce(us.daily_review_cards, 30)
    into new_limit, review_limit
    from public.user_settings us where us.user_id = uid;
  new_limit := coalesce(new_limit, 10);
  review_limit := coalesce(review_limit, 30);

  select count(*) filter (where l.state_before = 'new'), count(*) filter (where l.state_before = 'review')
    into new_done, review_done
    from public.review_logs l
    where l.user_id = uid and l.reviewed_at >= b.day_start and l.reviewed_at < b.day_end;

  return query
    select f.* from public.flashcards f
    where f.user_id = uid and not f.suspended and (p_deck_id is null or f.deck_id = p_deck_id)
      and f.state in ('learning', 'relearning')
      and f.due <= p_now + make_interval(mins => p_learn_ahead_minutes);

  return query
    select f.* from public.flashcards f
    where f.user_id = uid and not f.suspended and (p_deck_id is null or f.deck_id = p_deck_id)
      and f.state = 'review' and f.due < b.day_end
    order by f.due, f.id
    limit greatest(review_limit - review_done, 0);

  return query
    select f.* from public.flashcards f
    where f.user_id = uid and not f.suspended and (p_deck_id is null or f.deck_id = p_deck_id)
      and f.state = 'new'
    order by f.created_at, f.id
    limit greatest(new_limit - new_done, 0);
end;
$$;

-- Card counts per deck for the caller.
create or replace function public.flashcard_deck_counts(p_now timestamptz default now())
returns table (deck_id uuid, total_count int, new_count int, learning_count int, review_count int, suspended_count int, due_count int)
language sql
stable
security invoker
set search_path = ''
as $$
  select
    f.deck_id,
    count(*)::int,
    count(*) filter (where not f.suspended and f.state = 'new')::int,
    count(*) filter (where not f.suspended and f.state in ('learning', 'relearning'))::int,
    count(*) filter (where not f.suspended and f.state = 'review')::int,
    count(*) filter (where f.suspended)::int,
    count(*) filter (where not f.suspended and (
      (f.state in ('learning', 'relearning') and f.due <= p_now)
      or (f.state = 'review' and f.due < (select day_end from public.user_day_bounds(p_now)))
    ))::int
  from public.flashcards f
  where f.user_id = auth.uid()
  group by f.deck_id
$$;

-- ---------------------------------------------------------------------------
-- review_stats: everything the statistics page needs, in one round trip.
-- ---------------------------------------------------------------------------
create or replace function public.review_stats(p_days integer default 30, p_deck_id uuid default null, p_now timestamptz default now())
returns jsonb
language plpgsql
stable
security invoker
set search_path = ''
as $$
declare
  uid uuid := auth.uid();
  b record;
  today date;
  streak int := 0;
  d date;
  result jsonb;
begin
  if uid is null then
    raise exception 'not authenticated' using errcode = '42501';
  end if;
  select * into b from public.user_day_bounds(p_now);
  today := (p_now at time zone b.tz)::date;

  -- Consecutive days with at least one review, ending today or yesterday.
  d := today;
  if not exists (select 1 from public.review_logs l where l.user_id = uid and (l.reviewed_at at time zone b.tz)::date = d) then
    d := today - 1;
  end if;
  loop
    exit when not exists (select 1 from public.review_logs l where l.user_id = uid and (l.reviewed_at at time zone b.tz)::date = d);
    streak := streak + 1;
    d := d - 1;
    exit when streak > 3650;
  end loop;

  with cards as (
    select * from public.flashcards f where f.user_id = uid and (p_deck_id is null or f.deck_id = p_deck_id)
  ),
  logs as (
    select l.*, (l.reviewed_at at time zone b.tz)::date as day
    from public.review_logs l
    where l.user_id = uid and (p_deck_id is null or l.deck_id = p_deck_id)
      and l.reviewed_at >= (today - (p_days - 1))::timestamp at time zone b.tz
  )
  select jsonb_build_object(
    'days', p_days,
    'cards', (
      select jsonb_build_object(
        'total', count(*),
        'new', count(*) filter (where not c.suspended and c.state = 'new'),
        'learning', count(*) filter (where not c.suspended and c.state = 'learning'),
        'review', count(*) filter (where not c.suspended and c.state = 'review'),
        'relearning', count(*) filter (where not c.suspended and c.state = 'relearning'),
        'suspended', count(*) filter (where c.suspended),
        'mature', count(*) filter (where not c.suspended and c.state = 'review' and c.scheduled_days >= 21)
      ) from cards c
    ),
    'today', (
      select jsonb_build_object(
        'reviews', count(*),
        'newCards', count(*) filter (where l.state_before = 'new'),
        'again', count(*) filter (where l.rating = 1),
        'durationMs', coalesce(sum(l.duration_ms), 0),
        'due', (select count(*) from cards c where not c.suspended and c.state <> 'new' and c.due < b.day_end)
      ) from logs l where l.day = today
    ),
    'retention', (
      select case when count(*) = 0 then null
        else round(count(*) filter (where l.rating > 1)::numeric / count(*), 4) end
      from logs l where l.state_before = 'review'
    ),
    'totals', (
      select jsonb_build_object(
        'reviews', count(*),
        'correct', count(*) filter (where l.rating > 1),
        'incorrect', count(*) filter (where l.rating = 1),
        'durationMs', coalesce(sum(l.duration_ms), 0)
      ) from logs l
    ),
    'streakDays', streak,
    'daily', (
      select jsonb_agg(jsonb_build_object(
        'date', g.dt::date,
        'again', (select count(*) from logs l where l.day = g.dt::date and l.rating = 1),
        'hard', (select count(*) from logs l where l.day = g.dt::date and l.rating = 2),
        'good', (select count(*) from logs l where l.day = g.dt::date and l.rating = 3),
        'easy', (select count(*) from logs l where l.day = g.dt::date and l.rating = 4),
        'durationMs', (select coalesce(sum(l.duration_ms), 0) from logs l where l.day = g.dt::date)
      ) order by g.dt)
      from generate_series(today - (p_days - 1), today, interval '1 day') g(dt)
    ),
    'forecast', (
      select jsonb_agg(jsonb_build_object(
        'date', g.dt::date,
        'count', (
          select count(*) from cards c
          where not c.suspended and c.state <> 'new'
            and case when g.dt::date = today
              then (c.due at time zone b.tz)::date <= today   -- overdue counts as today
              else (c.due at time zone b.tz)::date = g.dt::date end
        )
      ) order by g.dt)
      from generate_series(today, today + 13, interval '1 day') g(dt)
    ),
    'hardest', (
      select coalesce(jsonb_agg(h), '[]'::jsonb) from (
        select c.id as "cardId", c.direction, c.lapses, round(c.difficulty::numeric, 2) as difficulty,
               coalesce(v.simplified, c.front) as label
        from cards c left join public.vocabulary v on v.id = c.vocabulary_id
        where c.lapses > 0
        order by c.lapses desc, c.difficulty desc
        limit 10
      ) h
    )
  ) into result;
  return result;
end;
$$;

-- ---------------------------------------------------------------------------
-- Dashboard: now also counts reviews toward the streak and reports due cards.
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
  day_end timestamptz := ((now() at time zone p_tz)::date + 1)::timestamp at time zone p_tz;
  result jsonb;
  streak int := 0;
  d date;
begin
  if uid is null then
    raise exception 'not authenticated' using errcode = '42501';
  end if;

  -- Streak: consecutive days (ending today or yesterday) with a study session, a new word or a review.
  d := today;
  if not exists (
    select 1 from public.study_sessions s where s.user_id = uid and (s.started_at at time zone p_tz)::date = d
    union all
    select 1 from public.vocabulary v where v.user_id = uid and (v.created_at at time zone p_tz)::date = d
    union all
    select 1 from public.review_logs l where l.user_id = uid and (l.reviewed_at at time zone p_tz)::date = d
  ) then
    d := today - 1;
  end if;
  loop
    exit when not exists (
      select 1 from public.study_sessions s where s.user_id = uid and (s.started_at at time zone p_tz)::date = d
      union all
      select 1 from public.vocabulary v where v.user_id = uid and (v.created_at at time zone p_tz)::date = d
      union all
      select 1 from public.review_logs l where l.user_id = uid and (l.reviewed_at at time zone p_tz)::date = d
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
    ),
    'dueToday', (
      select count(*) from public.flashcards f
      where f.user_id = uid and not f.suspended and f.state <> 'new' and f.due < day_end
    ),
    'reviewsToday', (
      select count(*) from public.review_logs l
      where l.user_id = uid and (l.reviewed_at at time zone p_tz)::date = today
    )
  ) into result;

  return result;
end;
$$;

grant execute on function public.user_day_bounds(timestamptz) to authenticated;
grant execute on function public.refresh_vocabulary_status(uuid) to authenticated;
grant execute on function public.record_review(uuid, integer, integer, jsonb, timestamptz, integer) to authenticated;
grant execute on function public.undo_review(uuid) to authenticated;
grant execute on function public.review_queue(uuid, timestamptz, integer) to authenticated;
grant execute on function public.flashcard_deck_counts(timestamptz) to authenticated;
grant execute on function public.review_stats(integer, uuid, timestamptz) to authenticated;
