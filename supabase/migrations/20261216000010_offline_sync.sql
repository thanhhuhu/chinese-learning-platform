-- Phase 6: offline review sync.
-- Answers given offline are queued on the device, each with a random client id,
-- and sent later. The client id makes sending the same answer twice harmless:
-- the second call returns the first result instead of writing a new log.

alter table public.review_logs add column client_id uuid;
alter table public.review_logs add constraint review_logs_user_client unique (user_id, client_id);

-- Study sessions finished offline are sent the same way
alter table public.study_sessions add column client_id uuid;
alter table public.study_sessions add constraint study_sessions_user_client unique (user_id, client_id);

-- record_review gains p_client_id. Drop the old signature first so the API
-- (PostgREST) does not see two overloads of the same function.
drop function if exists public.record_review(uuid, integer, integer, jsonb, timestamptz, integer);

create or replace function public.record_review(
  p_card_id uuid,
  p_expected_reps integer,
  p_rating integer,
  p_card jsonb,
  p_reviewed_at timestamptz default now(),
  p_duration_ms integer default 0,
  p_client_id uuid default null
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

  -- Already received (a retry after a lost response): return what was stored
  if p_client_id is not null then
    select id into log_id from public.review_logs where user_id = auth.uid() and client_id = p_client_id;
    if found then
      select * into c from public.flashcards where id = p_card_id;
      return jsonb_build_object('logId', log_id, 'card', to_jsonb(c), 'duplicate', true);
    end if;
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
    stability, difficulty, reviewed_at, duration_ms, card_before, client_id
  ) values (
    c.user_id, c.id, c.deck_id, p_rating, c.state, c.due, (p_card ->> 'elapsed_days')::integer,
    (p_card ->> 'scheduled_days')::integer, (p_card ->> 'stability')::double precision,
    (p_card ->> 'difficulty')::double precision, p_reviewed_at, least(greatest(coalesce(p_duration_ms, 0), 0), 600000),
    to_jsonb(c), p_client_id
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

  return jsonb_build_object('logId', log_id, 'card', to_jsonb(c), 'duplicate', false);
end;
$$;

grant execute on function public.record_review(uuid, integer, integer, jsonb, timestamptz, integer, uuid) to authenticated;
