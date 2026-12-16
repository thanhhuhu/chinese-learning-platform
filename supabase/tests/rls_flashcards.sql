-- Flashcards, review queue and review history: RLS and SQL function checks.
\set ON_ERROR_STOP on
begin;

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000000a1', 'a@example.test'),
  ('00000000-0000-0000-0000-0000000000b1', 'b@example.test');
update public.user_settings set daily_new_words = 2, daily_review_cards = 5;

set local role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000a1', true);

insert into public.vocabulary (simplified, traditional, pinyin) values
  ('你好', '你好', 'nǐ hǎo'), ('谢谢', '謝謝', 'xièxie'), ('再见', '再見', 'zàijiàn');
insert into public.flashcard_decks (id, name, directions)
values ('00000000-0000-0000-0000-0000000000d1', 'HSK 1', '{hanzi_vi,hanzi_pinyin}');
insert into public.flashcards (deck_id, vocabulary_id, direction, created_at)
select '00000000-0000-0000-0000-0000000000d1', v.id, 'hanzi_vi', now() - interval '1 minute' * row_number() over (order by v.simplified)
from public.vocabulary v;
insert into public.flashcards (deck_id, direction, front, back)
values ('00000000-0000-0000-0000-0000000000d1', 'custom', '一', 'yī: một');

do $$ begin
  -- 4 new cards, limit 2 new per day
  assert (select count(*) from public.review_queue()) = 2, 'queue honours daily new limit';
  assert (select count(*) from public.review_queue('00000000-0000-0000-0000-0000000000d1')) = 2, 'deck filter';
  assert (select new_count from public.flashcard_deck_counts()) = 4, 'deck counts new cards';
end $$;

-- A duplicate word + direction in the same deck is rejected
do $$ begin
  begin
    insert into public.flashcards (deck_id, vocabulary_id, direction)
    select '00000000-0000-0000-0000-0000000000d1', v.id, 'hanzi_vi' from public.vocabulary v limit 1;
    raise exception 'duplicate card should fail';
  exception when unique_violation then null;
  end;
end $$;

-- A word card needs a word; a custom card needs text
do $$ begin
  begin
    insert into public.flashcards (deck_id, direction) values ('00000000-0000-0000-0000-0000000000d1', 'hanzi_vi');
    raise exception 'word card without word should fail';
  exception when check_violation then null;
  end;
end $$;

-- Answer one new card "good": it moves to learning, a log row is written, the word becomes "learning"
do $$
declare
  cid uuid;
  res jsonb;
begin
  select id into cid from public.review_queue() limit 1;
  res := public.record_review(cid, 0, 3, jsonb_build_object(
    'state', 'learning', 'due', now() + interval '10 minutes', 'stability', 2.3, 'difficulty', 2.1,
    'elapsed_days', 0, 'scheduled_days', 0, 'learning_steps', 1, 'reps', 1, 'lapses', 0, 'last_review', now()
  ), now(), 4200);
  assert (res -> 'card' ->> 'state') = 'learning', 'card state updated';
  assert (res -> 'card' ->> 'correct_count')::int = 1, 'correct count';
  assert (select count(*) from public.review_logs) = 1, 'log written';
  assert (select state_before from public.review_logs) = 'new', 'log keeps state before';
  assert (select v.status from public.vocabulary v join public.flashcards f on f.vocabulary_id = v.id where f.id = cid) = 'learning',
    'word status follows its cards';

  -- The same answer again (stale reps) is rejected
  begin
    perform public.record_review(cid, 0, 3, res -> 'card');
    raise exception 'stale review should fail';
  exception when serialization_failure then null;
  end;

  -- New-card limit counts the card started today: 1 learning card (learn-ahead) + 1 new card
  assert (select count(*) from public.review_queue()) = 2, 'queue after one new card';
  assert (select count(*) from public.review_queue() where state = 'new') = 1, 'one new card left today';

  -- Undo restores the card and removes the log
  perform public.undo_review((select id from public.review_logs limit 1));
  assert (select state from public.flashcards where id = cid) = 'new', 'undo restores state';
  assert (select reps from public.flashcards where id = cid) = 0, 'undo restores reps';
  assert (select count(*) from public.review_logs) = 0, 'undo removes log';
  assert (select v.status from public.vocabulary v join public.flashcards f on f.vocabulary_id = v.id where f.id = cid) = 'new',
    'undo restores word status';

  -- Stats work with and without data
  assert (public.review_stats(30) -> 'cards' ->> 'total')::int = 4, 'stats count cards';
  assert jsonb_array_length(public.review_stats(30) -> 'daily') = 30, 'stats daily series';
  assert jsonb_array_length(public.review_stats(30) -> 'forecast') = 14, 'stats forecast';
  assert (public.dashboard_stats() ->> 'dueToday') is not null, 'dashboard reports due cards';
end $$;

-- User B sees none of it and cannot touch it
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000b1', true);
do $$ begin
  assert (select count(*) from public.flashcard_decks) = 0, 'B cannot see A decks';
  assert (select count(*) from public.flashcards) = 0, 'B cannot see A cards';
  assert (select count(*) from public.review_queue()) = 0, 'B queue is empty';
  assert (select count(*) from public.flashcard_deck_counts()) = 0, 'B has no deck counts';
  assert (public.review_stats(30) -> 'cards' ->> 'total')::int = 0, 'B stats are empty';
end $$;

do $$ begin
  begin
    perform public.record_review((select null::uuid), 0, 3, '{}'::jsonb);
    raise exception 'review of an unknown card should fail';
  exception when no_data_found then null;
  end;
end $$;

-- B cannot add a card to A's deck
do $$ begin
  begin
    insert into public.flashcards (user_id, deck_id, direction, front, back)
    values ('00000000-0000-0000-0000-0000000000b1', '00000000-0000-0000-0000-0000000000d1', 'custom', 'x', 'y');
    raise exception 'card in another user deck should fail';
  exception when foreign_key_violation or insufficient_privilege then null;
  end;
end $$;

update public.flashcards set suspended = true;
delete from public.flashcard_decks;

select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000a1', true);
do $$ begin
  assert (select count(*) from public.flashcards where suspended) = 0, 'A cards unchanged by B';
  assert (select count(*) from public.flashcard_decks) = 1, 'A deck not deleted by B';
end $$;

-- Offline sync: an answer sent twice with the same client id is stored once
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000a1', true);
do $$
declare
  cid uuid;
  first jsonb;
  again jsonb;
  card jsonb;
begin
  select id into cid from public.flashcards where state = 'new' order by created_at limit 1;
  card := jsonb_build_object(
    'state', 'learning', 'due', now() + interval '1 minute', 'stability', 0.4, 'difficulty', 6.4,
    'elapsed_days', 0, 'scheduled_days', 0, 'learning_steps', 0, 'reps', 1, 'lapses', 0, 'last_review', now()
  );
  first := public.record_review(cid, 0, 1, card, now() - interval '2 hours', 1500, '11111111-1111-4111-8111-111111111111');
  assert (first ->> 'duplicate')::boolean = false, 'first send is stored';
  again := public.record_review(cid, 0, 1, card, now() - interval '2 hours', 1500, '11111111-1111-4111-8111-111111111111');
  assert (again ->> 'duplicate')::boolean = true, 'second send is recognised';
  assert (again ->> 'logId') = (first ->> 'logId'), 'second send returns the first log';
  assert (select count(*) from public.review_logs where client_id = '11111111-1111-4111-8111-111111111111') = 1, 'stored once';
  assert (select reviewed_at from public.review_logs where client_id = '11111111-1111-4111-8111-111111111111') < now() - interval '1 hour',
    'offline answer keeps the time it was given';
  assert (select reps from public.flashcards where id = cid) = 1, 'card advanced once';
end $$;

-- Another user cannot reuse or see that client id
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000b1', true);
do $$ begin
  assert (select count(*) from public.review_logs where client_id = '11111111-1111-4111-8111-111111111111') = 0, 'B cannot see A sync log';
end $$;

select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000a1', true);

-- Deleting a word removes its cards; deleting the deck removes the rest
delete from public.vocabulary where simplified = '你好';
do $$ begin
  assert (select count(*) from public.flashcards) = 3, 'word deletion cascades to cards';
end $$;
delete from public.flashcard_decks;
do $$ begin
  assert (select count(*) from public.flashcards) = 0, 'deck deletion cascades to cards';
end $$;

\echo 'Flashcard RLS tests passed'

rollback;
