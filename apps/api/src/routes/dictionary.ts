import { Router } from 'express';
import { z } from 'zod';
import { dictionarySearchSchema } from '@clp/shared';
import type { SupabaseFactory } from '../lib/supabase';
import { notFound, unwrap } from '../lib/errors';
import { mapDictEntry } from '../lib/mappers';
import { lookupWord } from './content';
import { detectMode, isCjkChar, searchKey, type SearchMode } from '../lib/detect';

const ENTRY_SELECT = '*, dict_senses(*), word_levels(*)';

export function dictionaryRouter(supabase: SupabaseFactory) {
  const r = Router();

  // GET /dictionary/search?q=&mode=&limit=
  r.get('/search', async (req, res) => {
    const { q, mode, limit } = dictionarySearchSchema.parse(req.query);
    const effective: SearchMode = mode === 'auto' ? detectMode(q) : mode;
    const db = supabase.anon();
    const hits = unwrap(
      await db.rpc('search_dictionary', {
        p_query: q,
        p_key: searchKey(q, effective),
        p_mode: effective,
        p_limit: limit,
      }),
    ) as { entry_id: number; rank: number }[];

    if (hits.length === 0) return res.json({ mode: effective, items: [] });

    const ids = hits.map((h) => h.entry_id);
    const rows = unwrap(await db.from('dict_entries').select(ENTRY_SELECT).in('id', ids)) as Record<string, unknown>[];
    const byId = new Map(rows.map((row) => [row.id as number, row]));
    const items = ids.map((id) => byId.get(id)).filter(Boolean).map((row) => mapDictEntry(row!));
    res.json({ mode: effective, items });
  });

  // GET /dictionary/entries/:id  (entry + characters + examples)
  r.get('/entries/:id', async (req, res) => {
    const id = z.coerce.number().int().positive().parse(req.params.id);
    const db = supabase.anon();
    const row = unwrap(await db.from('dict_entries').select(ENTRY_SELECT).eq('id', id).maybeSingle());
    if (!row) throw notFound('Entry');
    const entry = mapDictEntry(row);

    const chars = [...new Set([...entry.simplified, ...entry.traditional].filter(isCjkChar))];
    const [characters, examples, variants] = await Promise.all([
      db
        .from('characters')
        .select('char, stroke_count, decomposition, simplified_form, traditional_form, definition_en, radicals(id, char, pinyin, meaning_en, meaning_vi)')
        .in('char', chars),
      db
        .from('entry_examples')
        .select('example_sentences(*)')
        .eq('entry_id', id)
        .limit(10),
      // Other entries with the same characters (different readings)
      db
        .from('dict_entries')
        .select(ENTRY_SELECT)
        .or(`simplified.eq.${entry.simplified},traditional.eq.${entry.traditional}`)
        .neq('id', id)
        .limit(10),
    ]);

    res.json({
      entry,
      characters: unwrap(characters),
      examples: (unwrap(examples) as { example_sentences: unknown }[]).map((e) => e.example_sentences),
      otherReadings: (unwrap(variants) as Record<string, unknown>[]).map(mapDictEntry),
    });
  });

  // GET /dictionary/lookup?w=  (exact word, for tap-to-define in reading)
  r.get('/lookup', async (req, res) => {
    const w = z.string().trim().min(1).max(32).parse(req.query.w);
    const { entries, exam } = await lookupWord(supabase.anon(), w);
    res.json({ entries: entries.map(mapDictEntry), exam });
  });

  // GET /dictionary/characters?radical=&strokes=
  r.get('/characters', async (req, res) => {
    const { radical, strokes, limit } = z
      .object({
        radical: z.coerce.number().int().min(1).max(214).optional(),
        strokes: z.coerce.number().int().min(1).max(64).optional(),
        limit: z.coerce.number().int().min(1).max(200).default(100),
      })
      .parse(req.query);
    let query = supabase.anon().from('characters').select('char, stroke_count, radical_id').order('stroke_count').limit(limit);
    if (radical) query = query.eq('radical_id', radical);
    if (strokes) query = query.eq('stroke_count', strokes);
    res.json({ items: unwrap(await query) });
  });

  // GET /dictionary/radicals
  r.get('/radicals', async (_req, res) => {
    res.json({ items: unwrap(await supabase.anon().from('radicals').select('*').order('id')) });
  });

  return r;
}
