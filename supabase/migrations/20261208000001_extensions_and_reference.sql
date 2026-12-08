-- Extensions, shared helpers and read-only reference (dictionary) tables.

create extension if not exists pg_trgm with schema extensions;

-- Keeps updated_at current on every UPDATE.
create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- Dictionary entries (one row per CC-CEDICT line)
-- ---------------------------------------------------------------------------
create table public.dict_entries (
  id               bigint generated always as identity primary key,
  traditional      text not null,
  simplified       text not null,
  pinyin_numbered  text not null,             -- "ni3 hao3" as in CC-CEDICT
  pinyin_marked    text not null,             -- "nǐ hǎo"
  pinyin_plain     text not null,             -- "nihao": search key, no tones or spaces, ü = v
  zhuyin           text,                      -- "ㄋㄧˇ ㄏㄠˇ"
  zhuyin_plain     text,                      -- zhuyin without tone marks or spaces, for search
  source           text not null default 'cc_cedict',
  source_version   text,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  constraint dict_entries_unique unique (traditional, simplified, pinyin_numbered)
);
create index dict_entries_simplified_trgm on public.dict_entries using gin (simplified extensions.gin_trgm_ops);
create index dict_entries_traditional_trgm on public.dict_entries using gin (traditional extensions.gin_trgm_ops);
create index dict_entries_pinyin_plain_trgm on public.dict_entries using gin (pinyin_plain extensions.gin_trgm_ops);
create index dict_entries_pinyin_plain_btree on public.dict_entries (pinyin_plain text_pattern_ops);
create index dict_entries_simplified_btree on public.dict_entries (simplified text_pattern_ops);
create index dict_entries_traditional_btree on public.dict_entries (traditional text_pattern_ops);
create index dict_entries_zhuyin_plain_btree on public.dict_entries (zhuyin_plain text_pattern_ops);
create trigger dict_entries_updated_at before update on public.dict_entries
  for each row execute function public.set_updated_at();

create table public.dict_senses (
  id          bigint generated always as identity primary key,
  entry_id    bigint not null references public.dict_entries (id) on delete cascade,
  position    smallint not null,
  lang        text not null check (lang in ('en', 'vi')),
  gloss       text not null,
  source      text not null default 'cc_cedict' check (source in ('cc_cedict', 'ai', 'editor')),
  verified    boolean not null default true,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  constraint dict_senses_unique unique (entry_id, lang, position)
);
create index dict_senses_entry on public.dict_senses (entry_id);
create index dict_senses_gloss_trgm on public.dict_senses using gin (lower(gloss) extensions.gin_trgm_ops);
create trigger dict_senses_updated_at before update on public.dict_senses
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- Characters and radicals (Unihan, Make Me a Hanzi)
-- ---------------------------------------------------------------------------
create table public.radicals (
  id            smallint primary key check (id between 1 and 214),  -- Kangxi radical number
  char          text not null,
  stroke_count  smallint not null,
  pinyin        text,
  meaning_en    text,
  meaning_vi    text
);

create table public.characters (
  char             text primary key check (char_length(char) = 1),
  radical_id       smallint references public.radicals (id),
  stroke_count     smallint,
  decomposition    text,          -- Ideographic Description Sequence, e.g. "⿰女子"
  stroke_data      jsonb,         -- Make Me a Hanzi graphics (strokes + medians)
  simplified_form  text,
  traditional_form text,
  definition_en    text,
  source           text not null default 'unihan',
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);
create index characters_radical on public.characters (radical_id, stroke_count);
create index characters_strokes on public.characters (stroke_count);
create trigger characters_updated_at before update on public.characters
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- Exam levels and example sentences
-- ---------------------------------------------------------------------------
create table public.word_levels (
  entry_id  bigint not null references public.dict_entries (id) on delete cascade,
  system    text not null check (system in ('hsk2', 'hsk3', 'tocfl')),
  level     smallint not null check (level between 1 and 9),
  primary key (entry_id, system)
);
create index word_levels_system_level on public.word_levels (system, level);

create table public.example_sentences (
  id                 bigint generated always as identity primary key,
  text_simplified    text not null,
  text_traditional   text,
  pinyin             text,
  translation_en     text,
  translation_vi     text,
  source             text not null,           -- e.g. 'tatoeba'
  source_ref         text,                    -- id in the source dataset, for attribution
  created_at         timestamptz not null default now()
);

create table public.entry_examples (
  entry_id    bigint not null references public.dict_entries (id) on delete cascade,
  example_id  bigint not null references public.example_sentences (id) on delete cascade,
  primary key (entry_id, example_id)
);

-- ---------------------------------------------------------------------------
-- RLS: everyone may read reference data; only the service role writes it.
-- ---------------------------------------------------------------------------
alter table public.dict_entries enable row level security;
alter table public.dict_senses enable row level security;
alter table public.radicals enable row level security;
alter table public.characters enable row level security;
alter table public.word_levels enable row level security;
alter table public.example_sentences enable row level security;
alter table public.entry_examples enable row level security;

create policy dict_entries_read on public.dict_entries for select to anon, authenticated using (true);
create policy dict_senses_read on public.dict_senses for select to anon, authenticated using (true);
create policy radicals_read on public.radicals for select to anon, authenticated using (true);
create policy characters_read on public.characters for select to anon, authenticated using (true);
create policy word_levels_read on public.word_levels for select to anon, authenticated using (true);
create policy example_sentences_read on public.example_sentences for select to anon, authenticated using (true);
create policy entry_examples_read on public.entry_examples for select to anon, authenticated using (true);

-- ---------------------------------------------------------------------------
-- Dictionary search. Returns entry ids with a rank (lower is better).
-- p_mode: 'hanzi' | 'pinyin' | 'zhuyin' | 'english' | 'vietnamese' | 'latin'
-- 'latin' searches Pinyin and both gloss languages at once.
-- p_key is the normalised search key (see pinyinSearchKey in @clp/shared).
-- ---------------------------------------------------------------------------
create or replace function public.search_dictionary(p_query text, p_key text, p_mode text, p_limit int default 20)
returns table (entry_id bigint, rank int)
language sql
stable
security invoker
set search_path = public, extensions
as $$
  with q as (
    select trim(p_query) as raw, lower(trim(p_query)) as low, p_key as key
  ),
  hits as (
    -- Hanzi: exact, prefix, then contains (either script)
    select e.id, case
        when e.simplified = q.raw or e.traditional = q.raw then 0
        when e.simplified like q.raw || '%' or e.traditional like q.raw || '%' then 10
        else 20 end as rank
    from public.dict_entries e, q
    where p_mode = 'hanzi'
      and (e.simplified like '%' || q.raw || '%' or e.traditional like '%' || q.raw || '%')

    union all
    -- Pinyin: exact key, prefix, then fuzzy (trigram similarity)
    select e.id, case
        when e.pinyin_plain = q.key then 1
        when e.pinyin_plain like q.key || '%' then 11
        else 30 end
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
  select h.id as entry_id, min(h.rank)::int as rank
  from hits h
  join public.dict_entries e on e.id = h.id
  group by h.id, e.simplified
  order by min(h.rank), char_length(e.simplified), h.id
  limit greatest(1, least(p_limit, 50));
$$;

grant execute on function public.search_dictionary(text, text, text, int) to anon, authenticated;
