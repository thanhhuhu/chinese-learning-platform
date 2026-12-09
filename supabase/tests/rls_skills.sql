-- Skills (Phase 3): writing practice, practice attempts, listening lessons.
\set ON_ERROR_STOP on
begin;

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000000a1', 'a@example.test'),
  ('00000000-0000-0000-0000-0000000000b1', 'b@example.test');

set local role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000a1', true);

insert into public.vocabulary (id, simplified, traditional, pinyin)
values ('00000000-0000-0000-0000-0000000000f1', '你好', '你好', 'nǐ hǎo');

-- Writing attempts and per-character progress
insert into public.writing_practice (hanzi, mode, vocabulary_id, stroke_count, mistakes, mistakes_per_stroke, score, created_at) values
  ('你', 'trace',  '00000000-0000-0000-0000-0000000000f1', 7, 3, '{2,1,0,0,0,0,0}', 79, now() - interval '3 minutes'),
  ('你', 'memory', '00000000-0000-0000-0000-0000000000f1', 7, 0, '{0,0,0,0,0,0,0}', 100, now() - interval '2 minutes'),
  ('好', 'memory', null, 6, 6, '{2,2,2,0,0,0}', 50, now() - interval '1 minute');

do $$ begin
  assert (select attempts from public.writing_progress() where hanzi = '你') = 2, 'attempts counted';
  assert (select last_score from public.writing_progress() where hanzi = '你') = 100, 'last score is the newest';
  assert (select recent_average from public.writing_progress() where hanzi = '你') = 90, 'recent average';
  assert (select best_score from public.writing_progress(array['好'])) = 50, 'filter by characters';
  assert (select count(*) from public.writing_progress(array['好'])) = 1, 'only requested characters';
end $$;

-- Stroke list must match the stroke count
do $$ begin
  begin
    insert into public.writing_practice (hanzi, mode, stroke_count, mistakes_per_stroke, score) values ('人', 'trace', 2, '{0}', 100);
    raise exception 'mismatched stroke list should fail';
  exception when check_violation then null;
  end;
end $$;

-- Built-in lessons are visible; users add their own
do $$ begin
  assert (select count(*) from public.listening_materials where source = 'app') = 6, 'built-in lessons visible';
end $$;
insert into public.listening_materials (id, title, lines)
values ('00000000-0000-0000-0000-0000000000e1', 'Bài của A', '[{"simplified":"你好"}]');

do $$ begin
  -- Users cannot change or delete built-in lessons
  update public.listening_materials set title = 'x' where source = 'app';
  delete from public.listening_materials where source = 'app';
  assert (select count(*) from public.listening_materials where source = 'app' and title <> 'x') = 6, 'built-in lessons unchanged';
  -- Nor create one
  begin
    insert into public.listening_materials (user_id, source, title, lines) values (null, 'app', 'fake', '[{"simplified":"一"}]');
    raise exception 'creating a built-in lesson should fail';
  exception when insufficient_privilege or check_violation then null;
  end;
end $$;

insert into public.practice_attempts (kind, item, material_id, score)
select 'listening', title, id, 80 from public.listening_materials where slug = 'greetings';
insert into public.practice_attempts (kind, item, material_id, score)
values ('listening', 'Bài của A', '00000000-0000-0000-0000-0000000000e1', 90);
insert into public.practice_attempts (kind, item, vocabulary_id, correct, expected, answer)
values ('tone', '你好', '00000000-0000-0000-0000-0000000000f1', false, '3 3', '2 3');

-- User B sees none of A's rows and cannot point at A's lesson
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000b1', true);
do $$ begin
  assert (select count(*) from public.writing_practice) = 0, 'B cannot read A writing';
  assert (select count(*) from public.writing_progress()) = 0, 'B progress empty';
  assert (select count(*) from public.practice_attempts) = 0, 'B cannot read A attempts';
  assert (select count(*) from public.listening_materials) = 6, 'B sees only built-in lessons';
  begin
    insert into public.practice_attempts (kind, item, material_id) values ('listening', 'x', '00000000-0000-0000-0000-0000000000e1');
    raise exception 'attempt on another user lesson should fail';
  exception when foreign_key_violation then null;
  end;
  begin
    insert into public.writing_practice (hanzi, mode, vocabulary_id, stroke_count, mistakes_per_stroke, score)
    values ('你', 'trace', '00000000-0000-0000-0000-0000000000f1', 1, '{0}', 100);
    raise exception 'writing attempt on another user word should fail';
  exception when foreign_key_violation then null;
  end;
end $$;
update public.listening_materials set title = 'hacked';
delete from public.listening_materials;
delete from public.writing_practice;

select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000a1', true);
do $$ begin
  assert (select title from public.listening_materials where id = '00000000-0000-0000-0000-0000000000e1') = 'Bài của A', 'A lesson unchanged by B';
  assert (select count(*) from public.writing_practice) = 3, 'A writing not deleted by B';
end $$;

-- Deleting a word keeps the practice history, without the link
delete from public.vocabulary;
do $$ begin
  assert (select count(*) from public.writing_practice where vocabulary_id is null) = 3, 'writing history kept';
  assert (select count(*) from public.practice_attempts where kind = 'tone' and vocabulary_id is null) = 1, 'attempt kept';
end $$;

-- Deleting a lesson keeps the attempts
delete from public.listening_materials where id = '00000000-0000-0000-0000-0000000000e1';
do $$ begin
  assert (select count(*) from public.practice_attempts where kind = 'listening') = 2, 'attempts kept after lesson deletion';
end $$;

rollback;
\echo 'Skills RLS tests passed'
