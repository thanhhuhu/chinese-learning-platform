-- Dictionary search ranking (exact, prefix, contains) for Hanzi and Pinyin.
insert into public.dict_entries (traditional, simplified, pinyin_numbered, pinyin_marked, pinyin_plain) values
  ('你', '你', 'ni3', 'nǐ', 'ni'),
  ('你好', '你好', 'ni3 hao3', 'nǐ hǎo', 'nihao'),
  ('迷你', '迷你', 'mi2 ni3', 'mí nǐ', 'mini'),
  ('學生', '学生', 'xue2 sheng5', 'xué sheng', 'xuesheng'),
  ('大學生', '大学生', 'da4 xue2 sheng5', 'dà xué sheng', 'daxuesheng');

do $$
begin
  assert (select array_agg(e.simplified order by s.rank, char_length(e.simplified), e.id)
          from public.search_dictionary('你', '', 'hanzi', 20) s join public.dict_entries e on e.id = s.entry_id)
         = array['你', '你好', '迷你'], 'hanzi: exact, prefix, then contains';
  assert (select array_agg(s.rank order by s.rank) from public.search_dictionary('学生', '', 'hanzi', 20) s) = array[0, 20],
         'hanzi: traditional/simplified exact match, contains match';
  assert (select count(*) from public.search_dictionary('學生', '', 'hanzi', 20)) = 2, 'traditional query';
  assert (select count(*) from public.search_dictionary('你', '', 'hanzi', 2)) = 2, 'limit respected';
  assert (select count(*) from public.search_dictionary('%', '', 'hanzi', 20)) = 0, 'LIKE wildcards are literal';
  assert (select e.simplified from public.search_dictionary('nihao', 'nihao', 'pinyin', 20) s
          join public.dict_entries e on e.id = s.entry_id order by s.rank limit 1) = '你好', 'pinyin exact first';
end $$;

delete from public.dict_entries where pinyin_numbered in ('ni3', 'ni3 hao3', 'mi2 ni3', 'xue2 sheng5', 'da4 xue2 sheng5');
