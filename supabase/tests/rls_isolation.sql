-- RLS checks: one user can never see or change another user's rows.
-- Runs on plain Postgres with tests/local/shim.sql, or on a Supabase branch.
\set ON_ERROR_STOP on
begin;

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000000a', 'a@example.test'),
  ('00000000-0000-0000-0000-00000000000b', 'b@example.test');

-- The sign-up trigger created profiles and settings.
do $$ begin
  assert (select count(*) from public.user_settings) = 2, 'settings rows created on sign-up';
end $$;

insert into public.dict_entries (traditional, simplified, pinyin_numbered, pinyin_marked, pinyin_plain, zhuyin, zhuyin_plain)
values ('你好', '你好', 'ni3 hao3', 'nǐ hǎo', 'nihao', 'ㄋㄧˇ ㄏㄠˇ', 'ㄋㄧㄏㄠ');
insert into public.dict_senses (entry_id, position, lang, gloss)
select id, 0, 'en', 'hello' from public.dict_entries;

set local role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000a', true);

insert into public.vocabulary (simplified, traditional, pinyin, pinyin_plain)
values ('你好', '你好', 'nǐ hǎo', 'nihao');
insert into public.vocabulary_definitions (vocabulary_id, lang, text)
select id, 'vi', 'xin chào' from public.vocabulary;
insert into public.vocabulary_collections (name) values ('HSK 1');
insert into public.collection_items (collection_id, vocabulary_id)
select c.id, v.id from public.vocabulary_collections c, public.vocabulary v;

do $$ begin
  assert (select count(*) from public.vocabulary) = 1, 'A sees own word';
  assert (select count(*) from public.dict_entries) = 1, 'A reads dictionary';
  assert (select (public.dashboard_stats() ->> 'totalWords')::int) = 1, 'dashboard counts own words';
  assert (select (public.dashboard_stats() ->> 'streakDays')::int) = 1, 'adding a word today starts a streak';
  assert exists (select 1 from public.search_dictionary('hello', 'hello', 'latin', 10)), 'english search';
  assert exists (select 1 from public.search_dictionary('ni hao', 'nihao', 'pinyin', 10)), 'pinyin search';
  assert exists (select 1 from public.search_dictionary('你', '', 'hanzi', 10)), 'hanzi prefix search';
end $$;

-- Switch to user B
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000b', true);

do $$ begin
  assert (select count(*) from public.vocabulary) = 0, 'B cannot see A vocabulary';
  assert (select count(*) from public.vocabulary_definitions) = 0, 'B cannot see A definitions';
  assert (select count(*) from public.vocabulary_collections) = 0, 'B cannot see A private collections';
  assert (select count(*) from public.user_settings) = 1, 'B sees only own settings';
  assert (select (public.dashboard_stats() ->> 'totalWords')::int) = 0, 'B dashboard is empty';
end $$;

-- B cannot update or delete A rows (silently affects 0 rows)
update public.vocabulary set notes = 'hacked';
delete from public.vocabulary;

-- B cannot insert a row owned by A
do $$ begin
  begin
    insert into public.vocabulary (user_id, simplified, traditional, pinyin)
    values ('00000000-0000-0000-0000-00000000000a', '坏', '壞', 'huài');
    raise exception 'insert as another user should fail';
  exception when insufficient_privilege then null;
  end;
end $$;

-- B cannot write to the dictionary
do $$ begin
  begin
    insert into public.dict_entries (traditional, simplified, pinyin_numbered, pinyin_marked, pinyin_plain)
    values ('假', '假', 'jia3', 'jiǎ', 'jia');
    raise exception 'dictionary write should fail';
  exception when insufficient_privilege then null;
  end;
end $$;

-- B cannot store files in A's folder
do $$ begin
  begin
    insert into storage.objects (bucket_id, name) values ('user-media', '00000000-0000-0000-0000-00000000000a/x.png');
    raise exception 'storage write into another user folder should fail';
  exception when insufficient_privilege then null;
  end;
end $$;

select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000a', true);
do $$ begin
  assert (select notes from public.vocabulary) is null, 'A row unchanged by B';
  assert (select count(*) from public.vocabulary) = 1, 'A row not deleted by B';
end $$;

reset role;
-- Deleting the auth user removes all of their data
delete from auth.users where id = '00000000-0000-0000-0000-00000000000a';
do $$ begin
  assert (select count(*) from public.vocabulary) = 0, 'account deletion cascades';
  assert (select count(*) from public.vocabulary_collections) = 0, 'collections cascade';
end $$;

rollback;
\echo 'RLS isolation tests passed'
