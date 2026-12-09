-- Faster Hanzi search.
-- With the full CC-CEDICT loaded, a one- or two-character query such as 你 made the
-- old single-statement search scan the trigram index (pg_trgm extracts no trigrams
-- from short strings), which ran past the anon statement timeout on small Supabase
-- instances. Hanzi queries now take exact and prefix matches from the btree indexes
-- first, and only look for "contains" matches when those do not fill the page.
-- Dynamic SQL is used so each query is planned with its real values (a LIKE prefix
-- can only use the btree index when the pattern is known at plan time).
create or replace function public.search_dictionary(p_query text, p_key text, p_mode text, p_limit int default 20)
returns table (entry_id bigint, rank int)
language plpgsql
stable
security invoker
set search_path = public, extensions
as $fn$
declare
  v_raw text := trim(p_query);
  v_lim int := greatest(1, least(p_limit, 50));
  v_found int := 0;
  v_prefix text;
  v_contains text;
begin
  if p_mode = 'hanzi' then
    if v_raw = '' then
      return;
    end if;
    v_prefix := replace(replace(replace(v_raw, '\', '\\'), '%', '\%'), '_', '\_');
    return query execute format(
      $q$
      select h.id, min(h.r)::int
      from (
        select e.id, case when e.simplified = %1$L or e.traditional = %1$L then 0 else 10 end as r
        from public.dict_entries e where e.simplified like %2$L
        union all
        select e.id, case when e.simplified = %1$L or e.traditional = %1$L then 0 else 10 end
        from public.dict_entries e where e.traditional like %2$L
      ) h
      join public.dict_entries e on e.id = h.id
      group by h.id, e.simplified
      order by min(h.r), char_length(e.simplified), h.id
      limit %3$s
      $q$, v_raw, v_prefix || '%', v_lim);
    get diagnostics v_found = row_count;
    if v_found >= v_lim then
      return;
    end if;
    -- Contains matches, excluding the prefix matches already returned.
    -- Short queries cannot use the trigram index, so they use strpos (a plain scan).
    if char_length(v_raw) >= 3 then
      v_contains := format('(e.simplified like %1$L or e.traditional like %1$L)', '%' || v_prefix || '%');
    else
      v_contains := format('(strpos(e.simplified, %1$L) > 0 or strpos(e.traditional, %1$L) > 0)', v_raw);
    end if;
    return query execute format(
      $q$
      select e.id, 20
      from public.dict_entries e
      where %1$s
        and not (e.simplified like %2$L or e.traditional like %2$L)
      order by char_length(e.simplified), e.id
      limit %3$s
      $q$, v_contains, v_prefix || '%', v_lim - v_found);
    return;
  end if;

  return query
  with q as (
      select trim(p_query) as raw, lower(trim(p_query)) as low, p_key as key
    ),
    hits as (
      -- Pinyin: exact key, prefix, then fuzzy (trigram similarity)
      select e.id, case
          when e.pinyin_plain = q.key then 1
          when e.pinyin_plain like q.key || '%' then 11
          else 30 end as r
      from public.dict_entries e, q
      where p_mode in ('pinyin', 'latin') and q.key <> ''
        and (e.pinyin_plain like q.key || '%' or (char_length(q.key) >= 4 and e.pinyin_plain % q.key))
  
      union all
      -- Zhuyin: exact then prefix
      select e.id, case when e.zhuyin_plain = q.key then 1 else 11 end
      from public.dict_entries e, q
      where p_mode = 'zhuyin' and q.key <> '' and e.zhuyin_plain like q.key || '%'
  
      union all
      -- Meanings: whole gloss, gloss starting with the word, then contains
      select s.entry_id, case
          when lower(s.gloss) = q.low then 2
          when lower(s.gloss) like q.low || ' %' or lower(s.gloss) like 'to ' || q.low or lower(s.gloss) like 'to ' || q.low || ' %' then 12
          else 25 end
      from public.dict_senses s, q
      where (
          (p_mode = 'english' and s.lang = 'en') or
          (p_mode = 'vietnamese' and s.lang = 'vi') or
          (p_mode = 'latin')
        )
        and lower(s.gloss) like '%' || q.low || '%'
    )
    select h.id, min(h.r)::int
    from hits h
    join public.dict_entries e on e.id = h.id
    group by h.id, e.simplified
    order by min(h.r), char_length(e.simplified), h.id
    limit greatest(1, least(p_limit, 50));
  
end
$fn$;

grant execute on function public.search_dictionary(text, text, text, int) to anon, authenticated;
