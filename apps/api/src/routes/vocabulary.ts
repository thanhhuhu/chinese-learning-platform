import { Router } from 'express';
import { z } from 'zod';
import {
  pinyinSearchKey,
  pinyinToZhuyin,
  vocabularyInputSchema,
  vocabularyQuerySchema,
  vocabularyUpdateSchema,
  type VocabularyInput,
  type VocabularyUpdate,
} from '@clp/shared';
import { ctx } from '../middleware/auth';
import { HttpError, notFound, unwrap } from '../lib/errors';
import { mapVocabulary, VOCAB_SELECT } from '../lib/mappers';
import { sanitizeFilterValue, toCsv } from '../lib/text';
import type { Db } from '../lib/supabase';

const idParam = z.object({ id: z.uuid() });

/** Pinyin may arrive with numbers ("ni3 hao3"); store marks and a search key. */
function vocabRow(input: Partial<VocabularyInput>, userId: string) {
  const row: Record<string, unknown> = { user_id: userId };
  if (input.simplified !== undefined) row.simplified = input.simplified;
  if (input.traditional !== undefined) row.traditional = input.traditional;
  if (input.pinyin !== undefined) {
    row.pinyin = input.pinyin;
    row.pinyin_plain = pinyinSearchKey(input.pinyin);
    if (input.zhuyin === undefined && /\d/.test(input.pinyin)) row.zhuyin = pinyinToZhuyin(input.pinyin);
  }
  if (input.zhuyin !== undefined) row.zhuyin = input.zhuyin || null;
  if (input.dictEntryId !== undefined) row.dict_entry_id = input.dictEntryId;
  if (input.partOfSpeech !== undefined) row.part_of_speech = input.partOfSpeech || null;
  if (input.definitionZh !== undefined) row.definition_zh = input.definitionZh || null;
  if (input.hskLevel !== undefined) row.hsk_level = input.hskLevel;
  if (input.tocflLevel !== undefined) row.tocfl_level = input.tocflLevel;
  if (input.status !== undefined) row.status = input.status;
  if (input.isFavorite !== undefined) row.is_favorite = input.isFavorite;
  if (input.notes !== undefined) row.notes = input.notes || null;
  return row;
}

async function replaceChildren(db: Db, userId: string, vocabularyId: string, input: VocabularyUpdate) {
  if (input.definitions) {
    unwrap(await db.from('vocabulary_definitions').delete().eq('vocabulary_id', vocabularyId));
    if (input.definitions.length) {
      unwrap(
        await db.from('vocabulary_definitions').insert(
          input.definitions.map((d, i) => ({
            vocabulary_id: vocabularyId, user_id: userId, lang: d.lang, text: d.text, source: d.source, position: i,
          })),
        ),
      );
    }
  }
  if (input.examples) {
    unwrap(await db.from('vocabulary_examples').delete().eq('vocabulary_id', vocabularyId));
    if (input.examples.length) {
      unwrap(
        await db.from('vocabulary_examples').insert(
          input.examples.map((e) => ({
            vocabulary_id: vocabularyId, user_id: userId, chinese: e.chinese, pinyin: e.pinyin ?? null,
            translation_vi: e.translationVi ?? null, translation_en: e.translationEn ?? null, source: e.source,
          })),
        ),
      );
    }
  }
  if (input.tagIds) {
    unwrap(await db.from('vocabulary_tag_links').delete().eq('vocabulary_id', vocabularyId));
    if (input.tagIds.length) {
      unwrap(
        await db.from('vocabulary_tag_links').insert(
          input.tagIds.map((tagId) => ({ vocabulary_id: vocabularyId, tag_id: tagId, user_id: userId })),
        ),
      );
    }
  }
  if (input.collectionIds) {
    unwrap(await db.from('collection_items').delete().eq('vocabulary_id', vocabularyId));
    if (input.collectionIds.length) {
      unwrap(
        await db.from('collection_items').insert(
          input.collectionIds.map((cid) => ({ collection_id: cid, vocabulary_id: vocabularyId, user_id: userId })),
        ),
      );
    }
  }
}

async function getOne(db: Db, id: string) {
  const row = unwrap(await db.from('vocabulary').select(VOCAB_SELECT).eq('id', id).maybeSingle());
  if (!row) throw notFound('Word');
  return mapVocabulary(row);
}

export function vocabularyRouter() {
  const r = Router();

  // GET /vocabulary  (search, filter, paginate)
  r.get('/', async (req, res) => {
    const { db } = ctx(req);
    const f = vocabularyQuerySchema.parse(req.query);

    let select = VOCAB_SELECT;
    if (f.tagId) select += ', tag_filter:vocabulary_tag_links!inner(tag_id)';
    if (f.collectionId) select += ', collection_filter:collection_items!inner(collection_id)';

    let query = db.from('vocabulary').select(select, { count: 'exact' });
    if (f.status) query = query.eq('status', f.status);
    if (f.hsk) query = query.eq('hsk_level', f.hsk);
    if (f.tocfl) query = query.eq('tocfl_level', f.tocfl);
    if (f.favorite) query = query.eq('is_favorite', true);
    if (f.tagId) query = query.eq('tag_filter.tag_id', f.tagId);
    if (f.collectionId) query = query.eq('collection_filter.collection_id', f.collectionId);

    if (f.q) {
      const q = sanitizeFilterValue(f.q);
      const key = pinyinSearchKey(q);
      // Words whose Vietnamese or English meaning matches
      const defs = unwrap(
        await db.from('vocabulary_definitions').select('vocabulary_id').ilike('text', `%${q}%`).limit(200),
      ) as { vocabulary_id: string }[];
      const ors = [`simplified.ilike.*${q}*`, `traditional.ilike.*${q}*`, `zhuyin.ilike.*${q}*`];
      if (key) ors.push(`pinyin_plain.ilike.*${key}*`);
      const ids = [...new Set(defs.map((d) => d.vocabulary_id))];
      if (ids.length) ors.push(`id.in.(${ids.join(',')})`);
      query = query.or(ors.join(','));
    }

    if (f.sort === 'pinyin') query = query.order('pinyin_plain');
    else query = query.order('created_at', { ascending: f.sort === 'created_asc' });

    const from = (f.page - 1) * f.pageSize;
    const result = await query.range(from, from + f.pageSize - 1);
    const rows = unwrap(result) as unknown as Record<string, unknown>[];
    res.json({ items: rows.map(mapVocabulary), page: f.page, pageSize: f.pageSize, total: result.count ?? rows.length });
  });

  // GET /vocabulary/export?format=json|csv
  r.get('/export', async (req, res) => {
    const { db } = ctx(req);
    const { format } = z.object({ format: z.enum(['json', 'csv']).default('json') }).parse(req.query);
    const all = [];
    for (let page = 0; ; page++) {
      const rows = unwrap(
        await db.from('vocabulary').select(VOCAB_SELECT).order('created_at').range(page * 1000, page * 1000 + 999),
      ) as Record<string, unknown>[];
      all.push(...rows.map(mapVocabulary));
      if (rows.length < 1000) break;
    }
    const stamp = new Date().toISOString().slice(0, 10);
    if (format === 'json') {
      res.setHeader('Content-Disposition', `attachment; filename="vocabulary-${stamp}.json"`);
      return res.json({ exportedAt: new Date().toISOString(), items: all });
    }
    const flat = all.map((v) => ({
      simplified: v.simplified,
      traditional: v.traditional,
      pinyin: v.pinyin,
      zhuyin: v.zhuyin,
      meaning_vi: v.definitions.filter((d) => d.lang === 'vi').map((d) => d.text),
      meaning_en: v.definitions.filter((d) => d.lang === 'en').map((d) => d.text),
      part_of_speech: v.partOfSpeech,
      hsk_level: v.hskLevel,
      tocfl_level: v.tocflLevel,
      status: v.status,
      favorite: v.isFavorite,
      tags: v.tags.map((t) => t.name),
      notes: v.notes,
      example: v.examples[0]?.chinese,
      example_vi: v.examples[0]?.translationVi,
    }));
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="vocabulary-${stamp}.csv"`);
    res.send(toCsv(flat, Object.keys(flat[0] ?? { simplified: '' })));
  });

  // GET /vocabulary/:id
  r.get('/:id', async (req, res) => {
    const { db } = ctx(req);
    const { id } = idParam.parse(req.params);
    res.json(await getOne(db, id));
  });

  // POST /vocabulary
  r.post('/', async (req, res) => {
    const { db, userId } = ctx(req);
    const input = vocabularyInputSchema.parse(req.body);
    const created = unwrap(await db.from('vocabulary').insert(vocabRow(input, userId)).select('id').single()) as { id: string };
    try {
      await replaceChildren(db, userId, created.id, input);
    } catch (err) {
      // Keep the write all-or-nothing from the user's point of view.
      await db.from('vocabulary').delete().eq('id', created.id);
      throw err;
    }
    res.status(201).json(await getOne(db, created.id));
  });

  // POST /vocabulary/bulk  (import)
  r.post('/bulk', async (req, res) => {
    const { db, userId } = ctx(req);
    const body = z
      .object({ items: z.array(vocabularyInputSchema).min(1).max(1000), collectionId: z.uuid().optional() })
      .parse(req.body);

    // De-duplicate inside the file first (same simplified + pinyin)
    const seen = new Set<string>();
    const unique = body.items.filter((i) => {
      const k = `${i.simplified}|${i.pinyin}`;
      if (seen.has(k)) return false;
      seen.add(k);
      return true;
    });

    const inserted = unwrap(
      await db
        .from('vocabulary')
        .upsert(unique.map((i) => vocabRow(i, userId)), { onConflict: 'user_id,simplified,pinyin', ignoreDuplicates: true })
        .select('id, simplified, pinyin'),
    ) as { id: string; simplified: string; pinyin: string }[];

    const byKey = new Map(unique.map((i) => [`${i.simplified}|${i.pinyin}`, i]));
    const defs = [];
    const examples = [];
    for (const row of inserted) {
      const src = byKey.get(`${row.simplified}|${row.pinyin}`);
      if (!src) continue;
      defs.push(...src.definitions.map((d, i) => ({ vocabulary_id: row.id, user_id: userId, lang: d.lang, text: d.text, source: d.source, position: i })));
      examples.push(...src.examples.map((e) => ({
        vocabulary_id: row.id, user_id: userId, chinese: e.chinese, pinyin: e.pinyin ?? null,
        translation_vi: e.translationVi ?? null, translation_en: e.translationEn ?? null, source: e.source,
      })));
    }
    if (defs.length) unwrap(await db.from('vocabulary_definitions').insert(defs));
    if (examples.length) unwrap(await db.from('vocabulary_examples').insert(examples));
    if (body.collectionId && inserted.length) {
      unwrap(
        await db.from('collection_items').upsert(
          inserted.map((row) => ({ collection_id: body.collectionId, vocabulary_id: row.id, user_id: userId })),
          { ignoreDuplicates: true },
        ),
      );
    }
    res.status(201).json({ received: body.items.length, imported: inserted.length, skipped: body.items.length - inserted.length });
  });

  // PATCH /vocabulary/:id
  r.patch('/:id', async (req, res) => {
    const { db, userId } = ctx(req);
    const { id } = idParam.parse(req.params);
    const input = vocabularyUpdateSchema.parse(req.body);
    const row = vocabRow(input, userId);
    delete row.user_id;
    if (Object.keys(row).length) {
      const updated = unwrap(await db.from('vocabulary').update(row).eq('id', id).select('id')) as unknown[];
      if (updated.length === 0) throw notFound('Word');
    }
    await replaceChildren(db, userId, id, input);
    res.json(await getOne(db, id));
  });

  // DELETE /vocabulary/:id
  r.delete('/:id', async (req, res) => {
    const { db } = ctx(req);
    const { id } = idParam.parse(req.params);
    const deleted = unwrap(await db.from('vocabulary').delete().eq('id', id).select('id')) as unknown[];
    if (deleted.length === 0) throw notFound('Word');
    res.status(204).end();
  });

  // POST /vocabulary/bulk-delete
  r.post('/bulk-delete', async (req, res) => {
    const { db } = ctx(req);
    const { ids } = z.object({ ids: z.array(z.uuid()).min(1).max(500) }).parse(req.body);
    const deleted = unwrap(await db.from('vocabulary').delete().in('id', ids).select('id')) as unknown[];
    if (deleted.length === 0) throw new HttpError(404, 'not_found', 'No matching words');
    res.json({ deleted: deleted.length });
  });

  return r;
}
