import { Router } from 'express';
import { z } from 'zod';
import {
  EXAM_LEVELS,
  PATH_UNIT_SIZE,
  examLevelLabel,
  examSystemSchema,
  exerciseAnswerSchema,
  exerciseScore,
  exerciseSessionInputSchema,
  generateGrammarQuestions,
  generateWordQuestions,
  gradeExercise,
  grammarQuerySchema,
  grammarStatusSchema,
  hanCount,
  pinyinSearchKey,
  publicQuestion,
  readingCompleteSchema,
  readingMaterialInputSchema,
  zhuyinOf,
  type ExamLevelSummary,
  type ExamSystem,
  type ExerciseFeedback,
  type ExerciseOverview,
  type ExerciseSession,
  type ExerciseSessionInput,
  type ExerciseSessionSummary,
  type ExerciseType,
  type ExerciseWord,
  type GrammarExercise,
  type GrammarPoint,
  type GrammarPointSummary,
  type PathUnit,
  type PathWord,
  type ReadingMaterial,
  type ReadingMaterialSummary,
  type ReadingQuestion,
  type ReadingResult,
  type ReadingSentence,
  type StoredExerciseQuestion,
  type CardDirection,
} from '@clp/shared';
import { ctx } from '../middleware/auth';
import { HttpError, notFound, unwrap, unwrapOne } from '../lib/errors';
import { annotateText, sentencesToText, toTraditional } from '../lib/annotate';
import { sanitizeFilterValue } from '../lib/text';
import type { Db } from '../lib/supabase';
import { createWordCards } from './flashcards';

type Row = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

const idParam = z.object({ id: z.uuid() });

// ===========================================================================
// Grammar
// ===========================================================================

const GRAMMAR_LIST_SELECT = 'slug, kind, title_zh, title_vi, title_en, hsk_level, tocfl_level, structure, summary_vi, summary_en, exercises, position';

function mapGrammarSummary(r: Row, mark?: Row): GrammarPointSummary {
  return {
    slug: r.slug,
    kind: r.kind,
    titleZh: r.title_zh,
    titleVi: r.title_vi,
    titleEn: r.title_en,
    hskLevel: r.hsk_level ?? null,
    tocflLevel: r.tocfl_level ?? null,
    structure: r.structure ?? null,
    summaryVi: r.summary_vi,
    summaryEn: r.summary_en,
    exerciseCount: Array.isArray(r.exercises) ? r.exercises.length : 0,
    status: mark?.status ?? null,
    bookmarked: !!mark?.bookmarked,
  };
}

async function grammarMarks(db: Db, slugs?: string[]): Promise<Map<string, Row>> {
  let q = db.from('user_grammar').select('slug, status, bookmarked');
  if (slugs) q = q.in('slug', slugs);
  const rows = unwrap(await q) as Row[];
  return new Map(rows.map((r) => [r.slug, r]));
}

/** Grammar level to show for a path level. TOCFL bands are mapped to HSK levels roughly (A1 = HSK 1 to 2). */
export function grammarLevelForPath(system: ExamSystem, level: number): number {
  if (system === 'tocfl') return ({ 1: 1, 2: 1, 3: 1, 4: 2, 5: 3, 6: 4, 7: 5 } as Record<number, number>)[level] ?? level;
  return Math.min(level, 6);
}

export function grammarRouter() {
  const r = Router();

  r.get('/', async (req, res) => {
    const { db } = ctx(req);
    const f = grammarQuerySchema.parse(req.query);
    let q = db.from('grammar_points').select(GRAMMAR_LIST_SELECT).order('hsk_level').order('position');
    if (f.level) q = q.eq('hsk_level', f.level);
    if (f.kind) q = q.eq('kind', f.kind);
    if (f.q) {
      const s = sanitizeFilterValue(f.q);
      q = q.or(`title_zh.ilike.*${s}*,title_vi.ilike.*${s}*,title_en.ilike.*${s}*,structure.ilike.*${s}*,summary_vi.ilike.*${s}*`);
    }
    const [rows, marks] = await Promise.all([q.then(unwrap) as Promise<Row[]>, grammarMarks(db)]);
    let items = rows.map((g) => mapGrammarSummary(g, marks.get(g.slug)));
    if (f.status === 'bookmarked') items = items.filter((i) => i.bookmarked);
    else if (f.status === 'none') items = items.filter((i) => !i.status);
    else if (f.status) items = items.filter((i) => i.status === f.status);
    res.json({ items });
  });

  r.get('/:slug', async (req, res) => {
    const { db } = ctx(req);
    const slug = z.string().regex(/^[a-z0-9-]{1,60}$/).parse(req.params.slug);
    const row = unwrap(await db.from('grammar_points').select('*').eq('slug', slug).maybeSingle()) as Row | null;
    if (!row) throw notFound('Grammar point');
    const related = (row.related ?? []) as string[];
    const [relatedRows, marks] = await Promise.all([
      related.length ? (db.from('grammar_points').select(GRAMMAR_LIST_SELECT).in('slug', related).then(unwrap) as Promise<Row[]>) : Promise.resolve([] as Row[]),
      grammarMarks(db, [slug, ...related]),
    ]);
    const body: GrammarPoint = {
      ...mapGrammarSummary(row, marks.get(slug)),
      sections: row.sections ?? [],
      examples: row.examples ?? [],
      related: related.map((s) => relatedRows.find((x) => x.slug === s)).filter(Boolean).map((x) => mapGrammarSummary(x!, marks.get(x!.slug))),
    };
    res.json(body);
  });

  r.put('/:slug/status', async (req, res) => {
    const { db, userId } = ctx(req);
    const slug = z.string().regex(/^[a-z0-9-]{1,60}$/).parse(req.params.slug);
    const input = grammarStatusSchema.parse(req.body);
    const current = (await grammarMarks(db, [slug])).get(slug);
    const status = input.status !== undefined ? input.status : (current?.status ?? null);
    const bookmarked = input.bookmarked ?? current?.bookmarked ?? false;
    if (!status && !bookmarked) {
      unwrap(await db.from('user_grammar').delete().eq('slug', slug));
    } else {
      unwrap(
        await db
          .from('user_grammar')
          .upsert({ user_id: userId, slug, status: status ?? 'learning', bookmarked }, { onConflict: 'user_id,slug' }),
      );
    }
    res.json({ slug, status: status ?? null, bookmarked });
  });

  return r;
}

// ===========================================================================
// Reading
// ===========================================================================

const READING_LIST_SELECT = 'id, slug, title, title_vi, title_en, description, hsk_level, tocfl_level, source, sentences, questions, char_count, created_at';

function mapReadingSummary(r: Row, p?: Row): ReadingMaterialSummary {
  return {
    id: r.id,
    slug: r.slug ?? null,
    title: r.title,
    titleVi: r.title_vi ?? null,
    titleEn: r.title_en ?? null,
    description: r.description ?? null,
    hskLevel: r.hsk_level ?? null,
    tocflLevel: r.tocfl_level ?? null,
    source: r.source,
    sentenceCount: Array.isArray(r.sentences) ? r.sentences.length : 0,
    charCount: r.char_count ?? 0,
    questionCount: Array.isArray(r.questions) ? r.questions.length : 0,
    timesRead: p?.times_read ?? 0,
    bestScore: p?.best_score ?? null,
    lastReadAt: p?.last_read_at ?? null,
    createdAt: r.created_at,
  };
}

/** Questions without their answers. */
export function publicReadingQuestions(questions: Row[]): ReadingQuestion[] {
  return (questions ?? []).map((q) => ({ vi: q.vi, en: q.en, options: q.options }));
}

function mapReading(r: Row, p?: Row): ReadingMaterial {
  return { ...mapReadingSummary(r, p), sentences: r.sentences ?? [], glossary: r.glossary ?? [], questions: publicReadingQuestions(r.questions) };
}

async function readingProgress(db: Db, ids: string[]): Promise<Map<string, Row>> {
  if (!ids.length) return new Map();
  const rows = unwrap(await db.from('reading_progress').select('*').in('material_id', ids)) as Row[];
  return new Map(rows.map((r) => [r.material_id, r]));
}

/** Score of the comprehension quiz, or null when the text has no questions. */
export function gradeReading(questions: { answer: number }[], answers: number[]): { score: number | null; results: { correct: boolean; answer: number }[] } {
  if (!questions.length) return { score: null, results: [] };
  const results = questions.map((q, i) => ({ correct: answers[i] === q.answer, answer: q.answer }));
  return { score: exerciseScore(results.filter((x) => x.correct).length, questions.length), results };
}

async function readingRow(db: Db, input: z.infer<typeof readingMaterialInputSchema>) {
  const sentences = await annotateText(db, input.text, input.translationVi);
  if (!sentences.length) throw new HttpError(400, 'invalid_value', 'The text has no sentences');
  if (sentences.length > 400) throw new HttpError(400, 'invalid_value', 'The text is too long (400 sentences at most)');
  return {
    title: input.title,
    title_vi: input.titleVi ?? null,
    description: input.description ?? null,
    hsk_level: input.hskLevel ?? null,
    sentences,
    char_count: sentences.reduce((n, s) => n + hanCount(s.simplified), 0),
  };
}

export function readingRouter() {
  const r = Router();

  r.get('/materials', async (req, res) => {
    const { db } = ctx(req);
    const rows = unwrap(await db.from('reading_materials').select(READING_LIST_SELECT).order('hsk_level', { ascending: true, nullsFirst: false }).order('created_at').limit(500)) as Row[];
    const progress = await readingProgress(db, rows.map((m) => m.id));
    const app = rows.filter((m) => m.source === 'app');
    const mine = rows.filter((m) => m.source !== 'app').sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)));
    res.json({ items: [...app, ...mine].map((m) => mapReadingSummary(m, progress.get(m.id))) });
  });

  r.get('/materials/:id', async (req, res) => {
    const { db } = ctx(req);
    const { id } = idParam.parse(req.params);
    const row = unwrap(await db.from('reading_materials').select('*').eq('id', id).maybeSingle()) as Row | null;
    if (!row) throw notFound('Text');
    const progress = await readingProgress(db, [id]);
    res.json({ ...mapReading(row, progress.get(id)), text: row.source === 'user' ? sentencesToText(row.sentences) : undefined });
  });

  r.post('/materials', async (req, res) => {
    const { db, userId } = ctx(req);
    const input = readingMaterialInputSchema.parse(req.body);
    const row = unwrapOne<Row>(
      await db.from('reading_materials').insert({ user_id: userId, source: 'user', ...(await readingRow(db, input)) }).select('*').single(),
    );
    res.status(201).json(mapReading(row));
  });

  r.put('/materials/:id', async (req, res) => {
    const { db, userId } = ctx(req);
    const { id } = idParam.parse(req.params);
    const input = readingMaterialInputSchema.parse(req.body);
    // RLS limits updates to the user's own texts; built-in ones come back as "not found"
    const row = unwrap(
      await db.from('reading_materials').update(await readingRow(db, input)).eq('id', id).eq('user_id', userId).select('*').maybeSingle(),
    ) as Row | null;
    if (!row) throw notFound('Text');
    res.json(mapReading(row));
  });

  r.delete('/materials/:id', async (req, res) => {
    const { db, userId } = ctx(req);
    const { id } = idParam.parse(req.params);
    const rows = unwrap(await db.from('reading_materials').delete().eq('id', id).eq('user_id', userId).select('id')) as Row[];
    if (!rows.length) throw notFound('Text');
    res.status(204).end();
  });

  // Finish reading a text, with the quiz answers (option index per question, -1 for none)
  r.post('/materials/:id/complete', async (req, res) => {
    const { db, userId } = ctx(req);
    const { id } = idParam.parse(req.params);
    const { answers } = readingCompleteSchema.parse(req.body);
    const row = unwrap(await db.from('reading_materials').select('id, questions').eq('id', id).maybeSingle()) as Row | null;
    if (!row) throw notFound('Text');
    const { score, results } = gradeReading(row.questions ?? [], answers);
    const prev = (await readingProgress(db, [id])).get(id);
    const best = score === null ? (prev?.best_score ?? null) : Math.max(score, prev?.best_score ?? 0);
    const saved = unwrapOne<Row>(
      await db
        .from('reading_progress')
        .upsert(
          { user_id: userId, material_id: id, times_read: (prev?.times_read ?? 0) + 1, quiz_score: score, best_score: best, last_read_at: new Date().toISOString() },
          { onConflict: 'user_id,material_id' },
        )
        .select('*')
        .single(),
    );
    const body: ReadingResult = { score, results, timesRead: saved.times_read, bestScore: saved.best_score ?? null };
    res.json(body);
  });

  return r;
}

// ===========================================================================
// Learning paths
// ===========================================================================

const pathParams = z.object({ system: examSystemSchema, level: z.coerce.number().int().min(1).max(9) });

function checkLevel(system: ExamSystem, level: number) {
  if (!EXAM_LEVELS[system].includes(level)) throw notFound('Level');
}

function mapPathWord(r: Row, vocab?: Row): PathWord {
  return {
    id: r.id,
    position: r.position,
    simplified: r.simplified,
    traditional: r.traditional,
    pinyin: r.pinyin,
    zhuyin: r.zhuyin ?? null,
    partOfSpeech: r.part_of_speech ?? null,
    meaningEn: r.meaning_en ?? null,
    entryId: r.entry_id ?? null,
    vocabularyId: vocab?.id ?? null,
    status: vocab?.status ?? null,
  };
}

/** The user's words with these Simplified forms (a word matching the Pinyin wins). */
async function vocabFor(db: Db, words: Row[]): Promise<Map<number, Row>> {
  const simp = [...new Set(words.map((w) => w.simplified as string))];
  const out = new Map<number, Row>();
  for (let i = 0; i < simp.length; i += 300) {
    const rows = unwrap(await db.from('vocabulary').select('id, simplified, pinyin_plain, status').in('simplified', simp.slice(i, i + 300))) as Row[];
    for (const w of words) {
      const same = rows.filter((v) => v.simplified === w.simplified);
      const best = same.find((v) => v.pinyin_plain === pinyinSearchKey(w.pinyin)) ?? same[0];
      if (best) out.set(w.id, best);
    }
  }
  return out;
}

/** Words of a level (or one unit of it), in list order. Pages past PostgREST's row limit. */
async function levelWords(db: Db, system: ExamSystem, level: number, unit?: number): Promise<Row[]> {
  const from = unit ? (unit - 1) * PATH_UNIT_SIZE : 0;
  const to = unit ? from + PATH_UNIT_SIZE - 1 : 9999;
  const out: Row[] = [];
  for (let start = from; start <= to; start += 1000) {
    const rows = unwrap(
      await db.from('exam_words').select('*').eq('system', system).eq('level', level).order('position').order('id').range(start, Math.min(to, start + 999)),
    ) as Row[];
    out.push(...rows);
    if (rows.length < 1000) break;
  }
  return out;
}

const DEFAULT_PATH_DIRECTIONS: CardDirection[] = ['hanzi_pinyin', 'hanzi_en'];

export function pathsRouter() {
  const r = Router();

  r.get('/', async (req, res) => {
    const { db, userId } = ctx(req);
    const [rows, settings] = await Promise.all([
      db.rpc('exam_level_summary', { p_system: null }).then(unwrap) as Promise<Row[] | null>,
      db.from('user_settings').select('target_exam, target_level').eq('user_id', userId).maybeSingle().then(unwrap) as Promise<Row | null>,
    ]);
    const levels: ExamLevelSummary[] = (rows ?? []).map((x) => ({
      system: x.system, level: x.level, label: examLevelLabel(x.system, x.level),
      total: Number(x.total), inVocabulary: Number(x.in_vocabulary), learning: Number(x.learning), mastered: Number(x.mastered),
    }));
    res.json({ levels, target: { exam: settings?.target_exam ?? 'none', level: settings?.target_level ?? null } });
  });

  r.get('/:system/:level', async (req, res) => {
    const { db } = ctx(req);
    const { system, level } = pathParams.parse(req.params);
    checkLevel(system, level);
    const unitRows = (unwrap(await db.rpc('exam_unit_summary', { p_system: system, p_level: level, p_unit_size: PATH_UNIT_SIZE })) ?? []) as Row[];
    const units: PathUnit[] = unitRows.map((u) => ({ index: u.unit, total: u.total, inVocabulary: u.in_vocabulary, mastered: u.mastered }));
    // Default unit: the first one not yet fully in the vocabulary
    const unit = z.coerce.number().int().min(1).optional().parse(req.query.unit) ?? units.find((u) => u.inVocabulary < u.total)?.index ?? 1;
    const grammarLevel = grammarLevelForPath(system, level);
    const [wordRows, grammarRows, readingRows, marks] = await Promise.all([
      units.length ? levelWords(db, system, level, unit) : Promise.resolve([] as Row[]),
      db.from('grammar_points').select(GRAMMAR_LIST_SELECT).eq('hsk_level', grammarLevel).order('position').then(unwrap) as Promise<Row[]>,
      db.from('reading_materials').select(READING_LIST_SELECT).eq('hsk_level', grammarLevel).is('user_id', null).order('created_at').then(unwrap) as Promise<Row[]>,
      grammarMarks(db),
    ]);
    const [vocab, progress] = await Promise.all([vocabFor(db, wordRows), readingProgress(db, readingRows.map((x) => x.id))]);
    res.json({
      system, level, label: examLevelLabel(system, level), unitSize: PATH_UNIT_SIZE,
      total: units.reduce((n, u) => n + u.total, 0),
      units, unit,
      words: wordRows.map((w) => mapPathWord(w, vocab.get(w.id))),
      grammar: grammarRows.map((g) => mapGrammarSummary(g, marks.get(g.slug))),
      reading: readingRows.map((m) => mapReadingSummary(m, progress.get(m.id))),
    });
  });

  // Add a unit (or the whole level) to the vocabulary, in a collection named after the level; optionally a deck too
  r.post('/:system/:level/add', async (req, res) => {
    const { db, userId } = ctx(req);
    const { system, level } = pathParams.parse(req.params);
    checkLevel(system, level);
    const body = z.object({ unit: z.number().int().min(1).optional(), createDeck: z.boolean().default(false) }).parse(req.body ?? {});
    const words = await levelWords(db, system, level, body.unit);
    if (!words.length) throw notFound('Words');

    const name = examLevelLabel(system, level);
    let collection = unwrap(await db.from('vocabulary_collections').select('id').eq('name', name).limit(1).maybeSingle()) as Row | null;
    if (!collection) {
      collection = unwrapOne<Row>(
        await db.from('vocabulary_collections').insert({ user_id: userId, name, description: null }).select('id').single(),
      );
    }

    // Existing words stay as they are; new ones get the list's Pinyin, level and English meaning
    const existing = await vocabFor(db, words);
    const fresh = words.filter((w) => !existing.has(w.id));
    let added = 0;
    for (let i = 0; i < fresh.length; i += 200) {
      const chunk = fresh.slice(i, i + 200);
      const inserted = unwrap(
        await db
          .from('vocabulary')
          .upsert(
            chunk.map((w) => ({
              user_id: userId, simplified: w.simplified, traditional: w.traditional, pinyin: w.pinyin,
              pinyin_plain: pinyinSearchKey(w.pinyin), zhuyin: w.zhuyin ?? zhuyinOf(w.pinyin), dict_entry_id: w.entry_id ?? null,
              part_of_speech: w.part_of_speech ?? null,
              hsk_level: system === 'tocfl' ? null : Math.min(w.level, 9), tocfl_level: system === 'tocfl' ? w.level : null,
            })),
            { onConflict: 'user_id,simplified,pinyin', ignoreDuplicates: true },
          )
          .select('id, simplified, pinyin'),
      ) as Row[];
      added += inserted.length;
      const defs = inserted
        .map((v) => ({ v, w: chunk.find((w) => w.simplified === v.simplified && w.pinyin === v.pinyin) }))
        .filter((x) => x.w?.meaning_en)
        .map(({ v, w }) => ({ vocabulary_id: v.id, user_id: userId, lang: 'en', text: String(w!.meaning_en).slice(0, 500), source: 'dictionary', position: 0 }));
      if (defs.length) unwrap(await db.from('vocabulary_definitions').insert(defs));
      for (const v of inserted) {
        const w = chunk.find((x) => x.simplified === v.simplified && x.pinyin === v.pinyin);
        if (w) existing.set(w.id, v);
      }
    }
    const ids = words.map((w) => existing.get(w.id)?.id).filter(Boolean) as string[];
    const current = unwrap(await db.from('collection_items').select('position').eq('collection_id', collection.id).order('position', { ascending: false }).limit(1)) as Row[];
    let pos = (current[0]?.position ?? -1) + 1;
    for (let i = 0; i < ids.length; i += 500) {
      unwrap(
        await db.from('collection_items').upsert(
          ids.slice(i, i + 500).map((vid) => ({ collection_id: collection!.id, vocabulary_id: vid, user_id: userId, position: pos++ })),
          { onConflict: 'collection_id,vocabulary_id', ignoreDuplicates: true },
        ),
      );
    }

    let deck: { id: string; created: number } | null = null;
    if (body.createDeck) {
      let d = unwrap(await db.from('flashcard_decks').select('id, directions').eq('source_collection_id', collection.id).limit(1).maybeSingle()) as Row | null;
      if (!d) {
        d = unwrapOne<Row>(
          await db
            .from('flashcard_decks')
            .insert({ user_id: userId, name, directions: DEFAULT_PATH_DIRECTIONS, source_collection_id: collection.id })
            .select('id, directions')
            .single(),
        );
      }
      const result = await createWordCards(db, userId, d.id, ids, d.directions);
      deck = { id: d.id, created: result.created };
    }
    res.status(201).json({ added, existing: words.length - added, collectionId: collection.id, deck });
  });

  return r;
}

// ===========================================================================
// Exercises
// ===========================================================================

const WORD_SELECT = 'id, simplified, traditional, pinyin, status, vocabulary_definitions(lang, text, position), vocabulary_examples(chinese, pinyin, translation_vi, translation_en)';

export function mapExerciseWord(r: Row): ExerciseWord {
  const defs = ((r.vocabulary_definitions ?? []) as Row[]).sort((a, b) => a.position - b.position);
  return {
    vocabularyId: r.id,
    simplified: r.simplified,
    traditional: r.traditional,
    pinyin: r.pinyin,
    meaningVi: defs.find((d) => d.lang === 'vi')?.text ?? null,
    meaningEn: defs.find((d) => d.lang === 'en')?.text ?? null,
    examples: ((r.vocabulary_examples ?? []) as Row[]).map((e) => ({ chinese: e.chinese, pinyin: e.pinyin, vi: e.translation_vi, en: e.translation_en })),
  };
}

async function wordsByIds(db: Db, ids: string[]): Promise<ExerciseWord[]> {
  const out: ExerciseWord[] = [];
  for (let i = 0; i < ids.length; i += 200) {
    const rows = unwrap(await db.from('vocabulary').select(WORD_SELECT).in('id', ids.slice(i, i + 200))) as Row[];
    out.push(...rows.map(mapExerciseWord));
  }
  return out;
}

function parsePathRef(ref: string): { system: ExamSystem; level: number; unit?: number } {
  const [s, l, u] = ref.split(':');
  const system = examSystemSchema.parse(s);
  const level = z.coerce.number().int().min(1).max(9).parse(l);
  checkLevel(system, level);
  return { system, level, unit: u ? z.coerce.number().int().min(1).parse(u) : undefined };
}

/** Words and a title for a session source. */
async function exerciseSource(db: Db, input: ExerciseSessionInput): Promise<{ words: ExerciseWord[]; title: string; grammar?: Row[] }> {
  const ref = input.sourceRef ?? '';
  switch (input.source) {
    case 'vocabulary': {
      const rows = unwrap(await db.from('vocabulary').select(WORD_SELECT).neq('status', 'suspended').order('created_at', { ascending: false }).limit(200)) as Row[];
      return { words: rows.map(mapExerciseWord), title: 'vocabulary' };
    }
    case 'collection': {
      const col = unwrap(await db.from('vocabulary_collections').select('id, name').eq('id', z.uuid().parse(ref)).maybeSingle()) as Row | null;
      if (!col) throw notFound('Collection');
      const items = unwrap(await db.from('collection_items').select(`vocabulary(${WORD_SELECT})`).eq('collection_id', col.id).order('position').limit(500)) as Row[];
      return { words: items.map((i) => i.vocabulary).filter(Boolean).map(mapExerciseWord), title: col.name };
    }
    case 'deck': {
      const deck = unwrap(await db.from('flashcard_decks').select('id, name').eq('id', z.uuid().parse(ref)).maybeSingle()) as Row | null;
      if (!deck) throw notFound('Deck');
      const cards = unwrap(await db.from('flashcards').select('vocabulary_id').eq('deck_id', deck.id).not('vocabulary_id', 'is', null).limit(2000)) as Row[];
      return { words: await wordsByIds(db, [...new Set(cards.map((c) => c.vocabulary_id as string))].slice(0, 500)), title: deck.name };
    }
    case 'weak': {
      const [wrong, lapsed] = await Promise.all([
        db.rpc('exercise_weak_words', { p_days: 30, p_limit: 50 }).then(unwrap) as Promise<Row[] | null>,
        db.from('flashcards').select('vocabulary_id, lapses').gt('lapses', 0).not('vocabulary_id', 'is', null).order('lapses', { ascending: false }).limit(50).then(unwrap) as Promise<Row[]>,
      ]);
      const ids = [...new Set([...(wrong ?? []).map((w) => w.vocabulary_id), ...lapsed.map((c) => c.vocabulary_id)])] as string[];
      return { words: await wordsByIds(db, ids.slice(0, 100)), title: 'weak' };
    }
    case 'path': {
      const { system, level, unit } = parsePathRef(ref);
      const rows = await levelWords(db, system, level, unit);
      const vocab = await vocabFor(db, rows);
      const words: ExerciseWord[] = rows.map((w) => ({
        vocabularyId: vocab.get(w.id)?.id ?? null, simplified: w.simplified, traditional: w.traditional, pinyin: w.pinyin,
        meaningVi: null, meaningEn: w.meaning_en ?? null, examples: [],
      }));
      return { words, title: `${examLevelLabel(system, level)}${unit ? ` · ${unit}` : ''}` };
    }
    case 'grammar': {
      let q = db.from('grammar_points').select('slug, title_zh, title_vi, exercises').order('position');
      const level = /^level:(\d)$/.exec(ref);
      q = level ? q.eq('hsk_level', Number(level[1])) : q.eq('slug', ref);
      const rows = unwrap(await q) as Row[];
      if (!rows.length) throw notFound('Grammar point');
      return { words: [], grammar: rows, title: level ? `HSK ${level[1]}` : rows[0]!.title_zh };
    }
  }
}

function mapSessionSummary(r: Row): ExerciseSessionSummary {
  return {
    id: r.id, source: r.source, sourceRef: r.source_ref ?? null, title: r.title, types: r.types,
    total: r.total, answered: r.answered, correct: r.correct, score: r.score ?? null,
    createdAt: r.created_at, finishedAt: r.finished_at ?? null,
  };
}

const SESSION_LIST_SELECT = 'id, source, source_ref, title, types, total, answered, correct, score, created_at, finished_at';

export function exercisesRouter() {
  const r = Router();

  r.post('/sessions', async (req, res) => {
    const { db, userId } = ctx(req);
    const input = exerciseSessionInputSchema.parse(req.body);
    const { words, title, grammar } = await exerciseSource(db, input);
    let questions: StoredExerciseQuestion[];
    if (grammar) {
      const points = grammar.map((g) => ({ slug: g.slug, titleZh: g.title_zh, exercises: (g.exercises ?? []) as GrammarExercise[] }));
      questions = generateGrammarQuestions(points, { count: input.count, toTraditional });
    } else {
      questions = generateWordQuestions(words, { types: input.types, count: input.count });
    }
    if (!questions.length) {
      throw new HttpError(422, 'not_enough_content', 'Not enough words with the content these exercise types need', { words: words.length });
    }
    const types = [...new Set(questions.map((q) => q.type))] as ExerciseType[];
    const row = unwrapOne<Row>(
      await db
        .from('exercise_sessions')
        .insert({ user_id: userId, source: input.source, source_ref: input.sourceRef ?? null, title, types, questions, total: questions.length })
        .select('*')
        .single(),
    );
    const body: ExerciseSession = { ...mapSessionSummary(row), questions: questions.map(publicQuestion), answers: [] };
    res.status(201).json(body);
  });

  r.get('/sessions', async (req, res) => {
    const { db } = ctx(req);
    const limit = z.coerce.number().int().min(1).max(100).default(20).parse(req.query.limit);
    const rows = unwrap(await db.from('exercise_sessions').select(SESSION_LIST_SELECT).order('created_at', { ascending: false }).limit(limit)) as Row[];
    res.json({ items: rows.map(mapSessionSummary) });
  });

  r.get('/sessions/:id', async (req, res) => {
    const { db } = ctx(req);
    const { id } = idParam.parse(req.params);
    const row = unwrap(await db.from('exercise_sessions').select('*').eq('id', id).maybeSingle()) as Row | null;
    if (!row) throw notFound('Session');
    const answers = unwrap(await db.from('exercise_answers').select('position, answer, correct').eq('session_id', id).order('position')) as Row[];
    const stored = row.questions as StoredExerciseQuestion[];
    const body: ExerciseSession = {
      ...mapSessionSummary(row),
      questions: stored.map(publicQuestion),
      answers: answers.map((a) => {
        const q = stored.find((x) => x.position === a.position);
        return { position: a.position, answer: a.answer ?? null, correct: a.correct, answerIndex: q?.answer.index ?? null, reveal: q?.reveal ?? { hanzi: '' } };
      }),
    };
    res.json(body);
  });

  r.post('/sessions/:id/answers', async (req, res) => {
    const { db, userId } = ctx(req);
    const { id } = idParam.parse(req.params);
    const input = exerciseAnswerSchema.parse(req.body);
    const row = unwrap(await db.from('exercise_sessions').select('*').eq('id', id).maybeSingle()) as Row | null;
    if (!row) throw notFound('Session');
    const q = (row.questions as StoredExerciseQuestion[]).find((x) => x.position === input.position);
    if (!q) throw notFound('Question');
    const correct = gradeExercise(q, input.answer);
    // The unique (session, position) key rejects a second answer to the same question
    unwrap(
      await db.from('exercise_answers').insert({
        session_id: id, user_id: userId, position: q.position, type: q.type, vocabulary_id: q.vocabularyId ?? null,
        item: q.item.slice(0, 200), answer: input.answer.slice(0, 500), correct, duration_ms: input.durationMs,
      }),
    );
    const answered = row.answered + 1;
    const right = row.correct + (correct ? 1 : 0);
    const finished = answered >= row.total;
    const score = finished ? exerciseScore(right, row.total) : null;
    unwrap(
      await db
        .from('exercise_sessions')
        .update({ answered, correct: right, score, finished_at: finished ? new Date().toISOString() : null })
        .eq('id', id),
    );
    const body: ExerciseFeedback = {
      position: q.position, correct, answerIndex: q.answer.index ?? null, reveal: q.reveal,
      session: { answered, correct: right, total: row.total, score, finished },
    };
    res.json(body);
  });

  r.get('/overview', async (req, res) => {
    const { db } = ctx(req);
    const since = new Date(Date.now() - 30 * 86400_000).toISOString();
    const week = Date.now() - 7 * 86400_000;
    const [sessions, answers, weak] = await Promise.all([
      db.from('exercise_sessions').select('id, created_at', { count: 'exact', head: true }).then((x) => x.count ?? 0),
      db.from('exercise_answers').select('type, correct, created_at').gte('created_at', since).limit(5000).then(unwrap) as Promise<Row[]>,
      db.rpc('exercise_weak_words', { p_days: 30, p_limit: 10 }).then(unwrap) as Promise<Row[] | null>,
    ]);
    const byType: ExerciseOverview['byType'] = {};
    for (const a of answers) {
      const t = (byType[a.type as ExerciseType] ??= { answered: 0, correct: 0 });
      t.answered++;
      if (a.correct) t.correct++;
    }
    const weakIds = (weak ?? []).map((w) => w.vocabulary_id as string);
    const words = weakIds.length ? (unwrap(await db.from('vocabulary').select('id, simplified, pinyin').in('id', weakIds)) as Row[]) : [];
    const right = answers.filter((a) => a.correct).length;
    const body: ExerciseOverview = {
      sessions,
      questions: answers.length,
      accuracy: answers.length ? Math.round((100 * right) / answers.length) : null,
      last7Days: answers.filter((a) => new Date(a.created_at).getTime() >= week).length,
      byType,
      weakWords: (weak ?? [])
        .map((w) => ({ w, v: words.find((x) => x.id === w.vocabulary_id) }))
        .filter((x) => x.v)
        .map(({ w, v }) => ({ vocabularyId: v!.id, simplified: v!.simplified, pinyin: v!.pinyin, wrong: w.wrong, total: w.total })),
    };
    res.json(body);
  });

  return r;
}

// ===========================================================================
// Dictionary: exact word lookup for tap-to-define
// ===========================================================================

export async function lookupWord(db: Db, word: string) {
  const w = sanitizeFilterValue(word);
  const [entries, exam] = await Promise.all([
    db.from('dict_entries').select('*, dict_senses(*), word_levels(*)').or(`simplified.eq.${w},traditional.eq.${w}`).limit(8).then(unwrap) as Promise<Row[]>,
    db.from('exam_words').select('system, level, pinyin, meaning_en').or(`simplified.eq.${w},traditional.eq.${w}`).limit(6).then(unwrap) as Promise<Row[]>,
  ]);
  return { entries, exam: exam.map((e) => ({ system: e.system as ExamSystem, level: e.level as number, label: examLevelLabel(e.system, e.level), pinyin: e.pinyin as string, meaningEn: (e.meaning_en ?? null) as string | null })) };
}

export type { ReadingSentence };
