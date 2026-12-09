import { Router } from 'express';
import { z } from 'zod';
import {
  listeningMaterialInputSchema,
  listeningMaterialUpdateSchema,
  practiceAttemptSchema,
  practiceSourceQuerySchema,
  practiceStatsQuerySchema,
  writingAttemptSchema,
  writingHistoryQuerySchema,
  writingScore,
  WRITING_PASS_SCORE,
  WRITING_WEAK_SCORE,
  type CharacterProgress,
  type ListeningLine,
  type ListeningMaterial,
  type ListeningMaterialSummary,
  type Paginated,
  type PracticeAttempt,
  type PracticeKind,
  type PracticeSourceQuery,
  type PracticeStats,
  type PracticeWord,
  type WritingAttempt,
  type WritingItem,
  type WritingOverview,
} from '@clp/shared';
import { ctx } from '../middleware/auth';
import { HttpError, notFound, unwrap, unwrapOne } from '../lib/errors';
import type { Db } from '../lib/supabase';

type Row = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

const WORD_SELECT = 'id, simplified, traditional, pinyin, audio_path, status, vocabulary_definitions(lang, text, position)';
const HAN = /\p{Script=Han}/u;

// ---------------------------------------------------------------------------
// Mappers
// ---------------------------------------------------------------------------

export function mapPracticeWord(r: Row): PracticeWord {
  const defs = ((r.vocabulary_definitions ?? []) as Row[]).sort((a, b) => a.position - b.position);
  return {
    id: r.id,
    simplified: r.simplified,
    traditional: r.traditional,
    pinyin: r.pinyin,
    audioPath: r.audio_path ?? null,
    meaningVi: defs.find((d) => d.lang === 'vi')?.text ?? null,
    meaningEn: defs.find((d) => d.lang === 'en')?.text ?? null,
  };
}

export function mapProgress(r: Row): CharacterProgress {
  return {
    char: r.hanzi,
    attempts: Number(r.attempts),
    bestScore: Number(r.best_score),
    lastScore: Number(r.last_score),
    recentAverage: Number(r.recent_average),
    lastPracticedAt: new Date(r.last_practiced_at).toISOString(),
  };
}

function mapWritingAttempt(r: Row): WritingAttempt {
  return {
    id: r.id,
    char: r.hanzi,
    mode: r.mode,
    vocabularyId: r.vocabulary_id ?? null,
    strokeCount: r.stroke_count,
    mistakes: r.mistakes,
    score: r.score,
    durationMs: r.duration_ms,
    createdAt: r.created_at,
  };
}

function mapPracticeAttempt(r: Row): PracticeAttempt {
  return {
    id: r.id,
    kind: r.kind,
    item: r.item,
    vocabularyId: r.vocabulary_id ?? null,
    materialId: r.material_id ?? null,
    correct: r.correct ?? null,
    score: r.score ?? null,
    expected: r.expected ?? null,
    answer: r.answer ?? null,
    durationMs: r.duration_ms,
    createdAt: r.created_at,
  };
}

function mapMaterialSummary(r: Row, progress?: { best: number | null; last: string }): ListeningMaterialSummary {
  return {
    id: r.id,
    slug: r.slug ?? null,
    title: r.title,
    titleVi: r.title_vi ?? null,
    description: r.description ?? null,
    hskLevel: r.hsk_level ?? null,
    source: r.source,
    lineCount: Array.isArray(r.lines) ? r.lines.length : Number(r.line_count ?? 0),
    hasAudio: !!r.audio_path,
    bestScore: progress?.best ?? null,
    completedAt: progress?.last ?? null,
    createdAt: r.created_at,
  };
}

// ---------------------------------------------------------------------------
// Picking words to practise
// ---------------------------------------------------------------------------

/** Fisher-Yates shuffle (a copy). */
export function shuffle<T>(items: T[], random = Math.random): T[] {
  const a = [...items];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [a[i], a[j]] = [a[j]!, a[i]!];
  }
  return a;
}

async function loadWords(db: Db, q: PracticeSourceQuery): Promise<PracticeWord[]> {
  let rows: Row[];
  if (q.source === 'collection') {
    if (!q.collectionId) throw new HttpError(400, 'invalid_value', 'collectionId is required');
    const items = unwrap(
      await db.from('collection_items').select(`vocabulary(${WORD_SELECT})`).eq('collection_id', q.collectionId).order('position').limit(1000),
    ) as Row[];
    rows = items.map((i) => i.vocabulary).filter(Boolean);
  } else {
    let query = db.from('vocabulary').select(WORD_SELECT).order('created_at', { ascending: false }).limit(1000);
    if (q.status) query = query.eq('status', q.status);
    else query = query.neq('status', 'suspended');
    rows = unwrap(await query) as Row[];
  }
  if (q.status) rows = rows.filter((r) => r.status === q.status);
  return rows.map(mapPracticeWord);
}

/** Unique characters of the words, in order, each with the first word it appears in. */
export function charactersOf(words: PracticeWord[], script: 'simplified' | 'traditional'): { char: string; word: PracticeWord }[] {
  const seen = new Map<string, PracticeWord>();
  for (const w of words) {
    for (const ch of w[script] || w.simplified) {
      if (HAN.test(ch) && !seen.has(ch)) seen.set(ch, w);
    }
  }
  return [...seen].map(([char, word]) => ({ char, word }));
}

async function progressFor(db: Db, chars: string[] | null): Promise<CharacterProgress[]> {
  const rows = unwrap(await db.rpc('writing_progress', { p_chars: chars })) as Row[] | null;
  return (rows ?? []).map(mapProgress);
}

// ---------------------------------------------------------------------------
// Writing
// ---------------------------------------------------------------------------

export function writingRouter() {
  const r = Router();

  // Characters to practise: from the vocabulary, a collection, or the weakest ones
  r.get('/items', async (req, res) => {
    const { db } = ctx(req);
    const q = practiceSourceQuerySchema.parse(req.query);
    const script = z.enum(['simplified', 'traditional']).default('simplified').parse(req.query.script);
    let items: WritingItem[];
    if (q.source === 'weak') {
      const progress = (await progressFor(db, null))
        .filter((p) => p.recentAverage < WRITING_WEAK_SCORE)
        .sort((a, b) => a.recentAverage - b.recentAverage || a.lastPracticedAt.localeCompare(b.lastPracticedAt))
        .slice(0, q.limit);
      items = progress.map((p) => ({ char: p.char, word: null, progress: p }));
    } else {
      const words = await loadWords(db, q);
      // Vocabulary: newest words first, so recent study comes up; collections keep their order
      const chars = charactersOf(words, script).slice(0, q.limit);
      const progress = new Map((await progressFor(db, chars.map((c) => c.char))).map((p) => [p.char, p]));
      items = chars.map(({ char, word }) => ({ char, word, progress: progress.get(char) ?? null }));
    }
    res.json({ items });
  });

  r.post('/attempts', async (req, res) => {
    const { db } = ctx(req);
    const input = writingAttemptSchema.parse(req.body);
    const mistakes = input.mistakesPerStroke.reduce((a, b) => a + b, 0);
    const row = unwrapOne<Row>(
      await db
        .from('writing_practice')
        .insert({
          hanzi: input.char,
          mode: input.mode,
          vocabulary_id: input.vocabularyId ?? null,
          stroke_count: input.mistakesPerStroke.length,
          mistakes,
          mistakes_per_stroke: input.mistakesPerStroke,
          score: writingScore(input.mistakesPerStroke),
          duration_ms: input.durationMs,
        })
        .select('*')
        .single(),
    );
    const [progress] = await progressFor(db, [input.char]);
    res.status(201).json({ attempt: mapWritingAttempt(row), progress: progress ?? null });
  });

  r.get('/attempts', async (req, res) => {
    const { db } = ctx(req);
    const q = writingHistoryQuerySchema.parse(req.query);
    let query = db.from('writing_practice').select('*', { count: 'exact' }).order('created_at', { ascending: false });
    if (q.char) query = query.eq('hanzi', q.char);
    const from = (q.page - 1) * q.pageSize;
    const result = await query.range(from, from + q.pageSize - 1);
    const rows = unwrap(result) as Row[];
    const body: Paginated<WritingAttempt> = { items: rows.map(mapWritingAttempt), total: result.count ?? rows.length, page: q.page, pageSize: q.pageSize };
    res.json(body);
  });

  r.get('/overview', async (req, res) => {
    const { db } = ctx(req);
    const progress = await progressFor(db, null);
    const sessions = unwrap(await db.from('study_sessions').select('duration_seconds').eq('kind', 'writing').limit(10000)) as Row[];
    const attempts = progress.reduce((a, p) => a + p.attempts, 0);
    const body: WritingOverview = {
      totals: {
        attempts,
        characters: progress.length,
        passed: progress.filter((p) => p.lastScore >= WRITING_PASS_SCORE).length,
        averageScore: progress.length ? Math.round(progress.reduce((a, p) => a + p.recentAverage, 0) / progress.length) : null,
        minutes: Math.round(sessions.reduce((a, s) => a + Number(s.duration_seconds), 0) / 60),
      },
      weak: progress
        .filter((p) => p.recentAverage < WRITING_WEAK_SCORE)
        .sort((a, b) => a.recentAverage - b.recentAverage)
        .slice(0, 24),
      recent: [...progress].sort((a, b) => b.lastPracticedAt.localeCompare(a.lastPracticedAt)).slice(0, 24),
    };
    res.json(body);
  });

  return r;
}

// ---------------------------------------------------------------------------
// Practice: tone drill, dictation, pronunciation, listening
// ---------------------------------------------------------------------------

const KINDS: PracticeKind[] = ['tone', 'dictation', 'pronunciation', 'listening'];

/** Counts how often each expected tone was answered as another tone, from "3 3" / "2 3" pairs. */
export function toneConfusions(rows: { expected: string | null; answer: string | null }[]): PracticeStats['toneConfusions'] {
  const counts = new Map<string, number>();
  for (const r of rows) {
    const want = (r.expected ?? '').trim().split(/\s+/);
    const got = (r.answer ?? '').trim().split(/\s+/);
    want.forEach((w, i) => {
      const g = got[i];
      if (!/^[1-5]$/.test(w) || !g || !/^[1-5]$/.test(g) || g === w) return;
      const key = `${w}:${g}`;
      counts.set(key, (counts.get(key) ?? 0) + 1);
    });
  }
  return [...counts]
    .map(([k, count]) => ({ expected: Number(k[0]), answered: Number(k[2]), count }))
    .sort((a, b) => b.count - a.count);
}

export function practiceRouter() {
  const r = Router();

  r.get('/words', async (req, res) => {
    const { db } = ctx(req);
    const q = practiceSourceQuerySchema.parse(req.query);
    if (q.source === 'weak') throw new HttpError(400, 'invalid_value', 'Use source=vocabulary or collection');
    const words = (await loadWords(db, q)).filter((w) => w.pinyin.trim().length > 0);
    res.json({ items: shuffle(words).slice(0, q.limit) });
  });

  r.post('/attempts', async (req, res) => {
    const { db } = ctx(req);
    const input = practiceAttemptSchema.parse(req.body);
    const row = unwrapOne<Row>(
      await db
        .from('practice_attempts')
        .insert({
          kind: input.kind,
          item: input.item,
          vocabulary_id: input.vocabularyId ?? null,
          material_id: input.materialId ?? null,
          correct: input.correct ?? null,
          score: input.score ?? null,
          expected: input.expected ?? null,
          answer: input.answer ?? null,
          duration_ms: input.durationMs,
        })
        .select('*')
        .single(),
    );
    res.status(201).json(mapPracticeAttempt(row));
  });

  r.get('/stats', async (req, res) => {
    const { db } = ctx(req);
    const { days } = practiceStatsQuerySchema.parse(req.query);
    const since = new Date(Date.now() - days * 86_400_000).toISOString();
    const rows: Row[] = [];
    for (let page = 0; page < 20; page++) {
      const batch = unwrap(
        await db
          .from('practice_attempts')
          .select('kind, correct, score, expected, answer, created_at')
          .gte('created_at', since)
          .order('created_at', { ascending: true })
          .range(page * 1000, page * 1000 + 999),
      ) as Row[];
      rows.push(...batch);
      if (batch.length < 1000) break;
    }
    const settings = unwrap(await db.from('user_settings').select('timezone').maybeSingle()) as { timezone: string } | null;
    res.json(buildPracticeStats(rows, days, settings?.timezone ?? 'Asia/Ho_Chi_Minh'));
  });

  return r;
}

export function buildPracticeStats(rows: Row[], days: number, timeZone: string, now = new Date()): PracticeStats {
  const byKind = Object.fromEntries(KINDS.map((k) => [k, { attempts: 0, correct: 0, scored: 0, averageScore: null as number | null }])) as PracticeStats['byKind'];
  const scoreSums: Record<string, number> = {};
  const fmt = new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' });
  const perDay = new Map<string, PracticeStats['perDay'][number]>();
  for (let i = days - 1; i >= 0; i--) {
    const date = fmt.format(new Date(now.getTime() - i * 86_400_000));
    perDay.set(date, { date, tone: 0, dictation: 0, pronunciation: 0, listening: 0 });
  }
  for (const r of rows) {
    const k = byKind[r.kind as PracticeKind];
    if (!k) continue;
    k.attempts++;
    if (r.correct === true) k.correct++;
    if (r.score !== null && r.score !== undefined) {
      k.scored++;
      scoreSums[r.kind] = (scoreSums[r.kind] ?? 0) + Number(r.score);
    }
    const day = perDay.get(fmt.format(new Date(r.created_at)));
    if (day) day[r.kind as PracticeKind]++;
  }
  for (const kind of KINDS) {
    const k = byKind[kind];
    k.averageScore = k.scored ? Math.round((scoreSums[kind] ?? 0) / k.scored) : null;
  }
  return {
    days,
    byKind,
    perDay: [...perDay.values()],
    toneConfusions: toneConfusions(rows.filter((r) => r.kind === 'tone') as { expected: string | null; answer: string | null }[]),
  };
}

// ---------------------------------------------------------------------------
// Listening lessons
// ---------------------------------------------------------------------------

const MATERIAL_LIST_SELECT = 'id, slug, title, title_vi, description, hsk_level, source, lines, audio_path, created_at';

function linesToRow(lines: ListeningLine[]) {
  return lines.map((l) => ({
    speaker: l.speaker || null,
    simplified: l.simplified,
    traditional: l.traditional || null,
    pinyin: l.pinyin || null,
    vi: l.vi || null,
    en: l.en || null,
  }));
}

function checkAudioPath(path: string | null | undefined, userId: string) {
  if (path && !path.startsWith(`${userId}/`)) throw new HttpError(400, 'invalid_value', 'audioPath must be in your own folder');
}

async function materialProgress(db: Db, ids: string[]) {
  const out = new Map<string, { best: number | null; last: string }>();
  if (!ids.length) return out;
  const rows = unwrap(
    await db.from('practice_attempts').select('material_id, score, created_at').eq('kind', 'listening').in('material_id', ids).limit(5000),
  ) as Row[];
  for (const r of rows) {
    const cur = out.get(r.material_id) ?? { best: null, last: r.created_at };
    const score = r.score === null || r.score === undefined ? null : Number(r.score);
    if (score !== null && (cur.best === null || score > cur.best)) cur.best = score;
    if (r.created_at > cur.last) cur.last = r.created_at;
    out.set(r.material_id, cur);
  }
  return out;
}

export function listeningRouter() {
  const r = Router();

  r.get('/materials', async (req, res) => {
    const { db } = ctx(req);
    const rows = unwrap(
      await db.from('listening_materials').select(MATERIAL_LIST_SELECT).order('hsk_level', { ascending: true, nullsFirst: false }).order('created_at').limit(500),
    ) as Row[];
    const progress = await materialProgress(db, rows.map((m) => m.id));
    // Built-in lessons first, then the learner's own (newest first)
    const app = rows.filter((m) => m.source === 'app');
    const mine = rows.filter((m) => m.source !== 'app').sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)));
    res.json({ items: [...app, ...mine].map((m) => mapMaterialSummary(m, progress.get(m.id))) });
  });

  r.get('/materials/:id', async (req, res) => {
    const { db } = ctx(req);
    const id = z.uuid().parse(req.params.id);
    const row = unwrap(await db.from('listening_materials').select('*').eq('id', id).maybeSingle()) as Row | null;
    if (!row) throw notFound('Lesson');
    const progress = await materialProgress(db, [id]);
    const body: ListeningMaterial = { ...mapMaterialSummary(row, progress.get(id)), lines: row.lines, audioPath: row.audio_path ?? null };
    res.json(body);
  });

  r.post('/materials', async (req, res) => {
    const { db, userId } = ctx(req);
    const input = listeningMaterialInputSchema.parse(req.body);
    checkAudioPath(input.audioPath, userId);
    const row = unwrapOne<Row>(
      await db
        .from('listening_materials')
        .insert({
          user_id: userId,
          source: 'user',
          title: input.title,
          description: input.description ?? null,
          hsk_level: input.hskLevel ?? null,
          lines: linesToRow(input.lines),
          audio_path: input.audioPath ?? null,
        })
        .select('*')
        .single(),
    );
    res.status(201).json({ ...mapMaterialSummary(row), lines: row.lines, audioPath: row.audio_path ?? null });
  });

  r.patch('/materials/:id', async (req, res) => {
    const { db, userId } = ctx(req);
    const id = z.uuid().parse(req.params.id);
    const input = listeningMaterialUpdateSchema.parse(req.body);
    checkAudioPath(input.audioPath, userId);
    const patch: Row = {};
    if (input.title !== undefined) patch.title = input.title;
    if (input.description !== undefined) patch.description = input.description;
    if (input.hskLevel !== undefined) patch.hsk_level = input.hskLevel;
    if (input.lines !== undefined) patch.lines = linesToRow(input.lines);
    if (input.audioPath !== undefined) patch.audio_path = input.audioPath;
    // RLS limits updates to the user's own lessons; built-in ones come back as "not found"
    const row = unwrap(await db.from('listening_materials').update(patch).eq('id', id).eq('user_id', userId).select('*').maybeSingle()) as Row | null;
    if (!row) throw notFound('Lesson');
    res.json({ ...mapMaterialSummary(row), lines: row.lines, audioPath: row.audio_path ?? null });
  });

  r.delete('/materials/:id', async (req, res) => {
    const { db, userId } = ctx(req);
    const id = z.uuid().parse(req.params.id);
    const rows = unwrap(await db.from('listening_materials').delete().eq('id', id).eq('user_id', userId).select('id')) as Row[];
    if (!rows.length) throw notFound('Lesson');
    res.status(204).end();
  });

  return r;
}
