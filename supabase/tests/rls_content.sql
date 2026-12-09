-- Content (Phase 4): exam words, grammar, reading, exercise sessions.
\set ON_ERROR_STOP on
begin;

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000000a1', 'a@example.test'),
  ('00000000-0000-0000-0000-0000000000b1', 'b@example.test');

-- Reference data loaded by the service role
insert into public.exam_words (system, level, position, simplified, traditional, pinyin, source) values
  ('hsk2', 1, 0, '你', '你', 'nǐ', 'test'),
  ('hsk2', 1, 1, '好', '好', 'hǎo', 'test'),
  ('hsk2', 1, 2, '谢谢', '謝謝', 'xièxie', 'test'),
  ('hsk2', 2, 0, '旅游', '旅遊', 'lǚyóu', 'test');

set local role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000a1', true);

-- Everyone reads reference data; nobody signed in writes it
do $$ begin
  assert (select count(*) from public.exam_words) = 4, 'exam words readable';
  assert (select count(*) from public.grammar_points) >= 25, 'grammar library seeded';
  assert (select count(*) from public.reading_materials where source = 'app') = 8, 'built-in texts visible';
  begin
    insert into public.exam_words (system, level, position, simplified, traditional, pinyin, source) values ('hsk2', 1, 9, '坏', '壞', 'huài', 'x');
    raise exception 'users must not add exam words';
  exception when insufficient_privilege then null;
  end;
end $$;
update public.grammar_points set title_vi = 'x';
do $$ begin
  assert (select count(*) from public.grammar_points where title_vi = 'x') = 0, 'grammar is read-only';
end $$;

-- Seed integrity: related slugs exist, fill answers are in range, every text has questions
do $$ begin
  assert not exists (
    select 1 from public.grammar_points g, unnest(g.related) r
    where not exists (select 1 from public.grammar_points x where x.slug = r)
  ), 'related grammar exists';
  assert not exists (
    select 1 from public.grammar_points g, jsonb_array_elements(g.exercises) e
    where e->>'type' = 'fill' and (e->>'answer')::int >= jsonb_array_length(e->'options')
  ), 'fill answers in range';
  assert not exists (select 1 from public.reading_materials where source = 'app' and jsonb_array_length(questions) = 0), 'texts have questions';
end $$;

-- Level summary counts the user's own words only
insert into public.vocabulary (id, simplified, traditional, pinyin, status)
values ('00000000-0000-0000-0000-0000000000f1', '你', '你', 'nǐ', 'mastered'),
       ('00000000-0000-0000-0000-0000000000f2', '好', '好', 'hǎo', 'learning');
do $$ begin
  assert (select total from public.exam_level_summary('hsk2') where level = 1) = 3, 'level total';
  assert (select in_vocabulary from public.exam_level_summary('hsk2') where level = 1) = 2, 'in vocabulary';
  assert (select mastered from public.exam_level_summary('hsk2') where level = 1) = 1, 'mastered';
  assert (select learning from public.exam_level_summary('hsk2') where level = 1) = 1, 'learning';
  assert (select in_vocabulary from public.exam_level_summary('hsk2') where level = 2) = 0, 'other level';
  assert (select count(*) from public.exam_unit_summary('hsk2', 1, 2)) = 2, 'two units of two';
  assert (select in_vocabulary from public.exam_unit_summary('hsk2', 1, 2) where unit = 1) = 2, 'unit 1 known';
  assert (select total from public.exam_unit_summary('hsk2', 1, 2) where unit = 2) = 1, 'unit 2 size';
end $$;

-- Grammar marks
insert into public.user_grammar (slug, status, bookmarked) values ('ba-construction', 'learning', true);

-- Reading: own texts and progress
insert into public.reading_materials (id, title, sentences)
values ('00000000-0000-0000-0000-0000000000e1', 'Bài của A', '[{"simplified":"你好"}]');
insert into public.reading_progress (material_id, quiz_score, best_score)
select id, 100, 100 from public.reading_materials where slug = 'my-family';
insert into public.reading_progress (material_id) values ('00000000-0000-0000-0000-0000000000e1');
do $$ begin
  begin
    insert into public.reading_materials (user_id, source, title, sentences) values (null, 'app', 'fake', '[{"simplified":"一"}]');
    raise exception 'creating a built-in text should fail';
  exception when insufficient_privilege or check_violation then null;
  end;
end $$;
update public.reading_materials set title = 'x' where source = 'app';
do $$ begin
  assert (select count(*) from public.reading_materials where source = 'app' and title = 'x') = 0, 'built-in texts unchanged';
end $$;

-- Exercises
insert into public.exercise_sessions (id, source, title, types, questions, total)
values ('00000000-0000-0000-0000-0000000000c1', 'vocabulary', 'Test', '{meaning}', '[{"position":0}]', 2);
insert into public.exercise_answers (session_id, position, type, vocabulary_id, item, correct)
values ('00000000-0000-0000-0000-0000000000c1', 0, 'meaning', '00000000-0000-0000-0000-0000000000f1', '你', false);
do $$ begin
  assert (select wrong from public.exercise_weak_words() where vocabulary_id = '00000000-0000-0000-0000-0000000000f1') = 1, 'weak words';
  begin
    update public.exercise_sessions set answered = 3 where id = '00000000-0000-0000-0000-0000000000c1';
    raise exception 'answered cannot exceed total';
  exception when check_violation then null;
  end;
end $$;

-- User B sees none of A's rows and cannot attach to them
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000b1', true);
do $$ begin
  assert (select count(*) from public.user_grammar) = 0, 'B cannot read A grammar marks';
  assert (select count(*) from public.reading_progress) = 0, 'B cannot read A reading progress';
  assert (select count(*) from public.reading_materials) = 8, 'B sees only built-in texts';
  assert (select count(*) from public.exercise_sessions) = 0, 'B cannot read A sessions';
  assert (select count(*) from public.exercise_answers) = 0, 'B cannot read A answers';
  assert (select in_vocabulary from public.exam_level_summary('hsk2') where level = 1) = 0, 'B summary has no A words';
  begin
    insert into public.reading_progress (material_id) values ('00000000-0000-0000-0000-0000000000e1');
    raise exception 'progress on another user text should fail';
  exception when foreign_key_violation then null;
  end;
  begin
    insert into public.exercise_answers (session_id, position, type, correct) values ('00000000-0000-0000-0000-0000000000c1', 1, 'meaning', true);
    raise exception 'answer in another user session should fail';
  exception when foreign_key_violation then null;
  end;
end $$;
delete from public.exercise_sessions;
delete from public.reading_materials;

select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000a1', true);
do $$ begin
  assert (select count(*) from public.exercise_sessions) = 1, 'A session not deleted by B';
  assert (select count(*) from public.reading_materials where user_id is not null) = 1, 'A text not deleted by B';
end $$;

-- Deleting a word keeps the exercise history, without the link; deleting a text removes its progress
delete from public.vocabulary;
delete from public.reading_materials where id = '00000000-0000-0000-0000-0000000000e1';
do $$ begin
  assert (select count(*) from public.exercise_answers where vocabulary_id is null) = 1, 'answers kept';
  assert (select count(*) from public.reading_progress) = 1, 'progress for deleted text removed';
end $$;

rollback;
\echo 'Content RLS tests passed'
