/**
 * Phase 4 content: exam levels, reading texts, grammar, and the exercise
 * generator. The generator and the grader are pure functions so the API (which
 * stores sessions and grades answers) and the tests share them.
 */
import { z } from 'zod';
import { syllableToZhuyin } from './pinyin';
import { checkHanzi, checkPinyin, normaliseHanzi, parsePinyin, tonesOf, type ToneNumber } from './skills';

// ---------------------------------------------------------------------------
// Exam systems and levels
// ---------------------------------------------------------------------------

export const examSystemSchema = z.enum(['hsk2', 'hsk3', 'tocfl']);
export type ExamSystem = z.infer<typeof examSystemSchema>;

/** Levels each system has. HSK 3.0 levels 7 to 9 share one word list, stored as level 7. */
export const EXAM_LEVELS: Record<ExamSystem, number[]> = {
  hsk2: [1, 2, 3, 4, 5, 6],
  hsk3: [1, 2, 3, 4, 5, 6, 7],
  tocfl: [1, 2, 3, 4, 5, 6, 7],
};

/** TOCFL bands in list order (2023 word list): Novice 1-2, then bands A1 to C. */
export const TOCFL_BANDS = [
  { level: 1, zh: '準備級一級', cefr: 'pre-A1' },
  { level: 2, zh: '準備級二級', cefr: 'pre-A1' },
  { level: 3, zh: '入門級', cefr: 'A1' },
  { level: 4, zh: '基礎級', cefr: 'A2' },
  { level: 5, zh: '進階級', cefr: 'B1' },
  { level: 6, zh: '高階級', cefr: 'B2' },
  { level: 7, zh: '流利級', cefr: 'C1–C2' },
] as const;

/** Short label for a level: "HSK 1", "HSK 3.0 · 7–9", "TOCFL 入門級 (A1)". */
export function examLevelLabel(system: ExamSystem, level: number): string {
  if (system === 'hsk2') return `HSK ${level}`;
  if (system === 'hsk3') return `HSK 3.0 · ${level >= 7 ? '7–9' : level}`;
  const band = TOCFL_BANDS.find((b) => b.level === level);
  return band ? `TOCFL ${band.zh} (${band.cefr})` : `TOCFL ${level}`;
}

/** Words per unit in a learning path. */
export const PATH_UNIT_SIZE = 20;

/** Zhuyin for Pinyin written with tone marks or numbers. */
export function zhuyinOf(pinyin: string): string {
  return parsePinyin(pinyin)
    .map((s) => syllableToZhuyin(`${s.base}${s.tone}`) ?? s.base)
    .join(' ');
}

export interface ExamLevelSummary {
  system: ExamSystem;
  level: number;
  label: string;
  total: number;
  inVocabulary: number;
  learning: number;
  mastered: number;
}

export interface PathUnit {
  index: number; // 1-based
  total: number;
  inVocabulary: number;
  mastered: number;
}

export interface PathWord {
  id: number;
  position: number;
  simplified: string;
  traditional: string;
  pinyin: string;
  zhuyin: string | null;
  partOfSpeech: string | null;
  meaningEn: string | null;
  entryId: number | null;
  vocabularyId: string | null;
  status: 'new' | 'learning' | 'review' | 'mastered' | 'suspended' | null;
}

// ---------------------------------------------------------------------------
// Word segmentation (forward maximum matching)
// ---------------------------------------------------------------------------

const HAN = /\p{Script=Han}/u;
export const isHan = (ch: string) => HAN.test(ch);

/** Longest-match split of one run of Han characters, scanning forwards or backwards. */
function matchRun(chars: string[], isWord: (w: string) => boolean, maxLen: number, backward: boolean): string[] {
  const out: string[] = [];
  if (!backward) {
    let i = 0;
    while (i < chars.length) {
      let len = 1;
      for (let l = Math.min(maxLen, chars.length - i); l >= 2; l--) {
        if (isWord(chars.slice(i, i + l).join(''))) {
          len = l;
          break;
        }
      }
      out.push(chars.slice(i, i + len).join(''));
      i += len;
    }
    return out;
  }
  let j = chars.length;
  while (j > 0) {
    let len = 1;
    for (let l = Math.min(maxLen, j); l >= 2; l--) {
      if (isWord(chars.slice(j - l, j).join(''))) {
        len = l;
        break;
      }
    }
    out.unshift(chars.slice(j - len, j).join(''));
    j -= len;
  }
  return out;
}

/**
 * Splits text into words by bidirectional maximum matching: each run of Han
 * characters is split longest-first both forwards and backwards against
 * isWord, and the split with fewer words (then fewer single characters, then
 * the backward one) wins. Non-Han text (punctuation, Latin, digits) is kept as
 * its own tokens.
 */
export function segmentWords(text: string, isWord: (w: string) => boolean, maxLen = 6): string[] {
  const chars = [...text];
  const out: string[] = [];
  let i = 0;
  while (i < chars.length) {
    const ch = chars[i]!;
    if (isHan(ch)) {
      let j = i + 1;
      while (j < chars.length && isHan(chars[j]!)) j++;
      const run = chars.slice(i, j);
      const fwd = matchRun(run, isWord, maxLen, false);
      const bwd = matchRun(run, isWord, maxLen, true);
      const singles = (ws: string[]) => ws.filter((w) => [...w].length === 1).length;
      const pick = fwd.length < bwd.length || (fwd.length === bwd.length && singles(fwd) < singles(bwd)) ? fwd : bwd;
      out.push(...pick);
      i = j;
      continue;
    }
    let j = i + 1;
    const wordy = /[\p{L}\p{N}]/u;
    if (wordy.test(ch)) while (j < chars.length && !isHan(chars[j]!) && wordy.test(chars[j]!)) j++;
    out.push(chars.slice(i, j).join(''));
    i = j;
  }
  return out;
}

/** Every run of 2..maxLen Han characters in the text: the candidates to look up before segmenting. */
export function wordCandidates(text: string, maxLen = 6): string[] {
  const set = new Set<string>();
  const chars = [...text];
  for (let i = 0; i < chars.length; i++) {
    if (!isHan(chars[i]!)) continue;
    for (let l = 2; l <= maxLen && i + l <= chars.length; l++) {
      const slice = chars.slice(i, i + l);
      if (!slice.every(isHan)) break;
      set.add(slice.join(''));
    }
  }
  return [...set];
}

/** Sentences of a pasted text, ending punctuation kept; blank lines start a new paragraph. */
export function splitSentencesWithParagraphs(text: string): { text: string; para: number }[] {
  const out: { text: string; para: number }[] = [];
  text
    .replace(/\r/g, '')
    .split(/\n\s*\n/)
    .forEach((block, para) => {
      const parts = block.replace(/\n/g, '').match(/[^。！？!?；;…]+(?:[。！？!?；;…]+[”」』"]?)?/g) ?? [];
      for (const p of parts) {
        const s = p.trim();
        if (s) out.push({ text: s, para });
      }
    });
  // Renumber paragraphs so empty blocks leave no gaps
  const order = [...new Set(out.map((s) => s.para))];
  return out.map((s) => ({ ...s, para: order.indexOf(s.para) }));
}

// ---------------------------------------------------------------------------
// Reading
// ---------------------------------------------------------------------------

/** One word of a sentence: text, Traditional form when it differs, Pinyin for Han words. */
export interface ReadingToken {
  t: string;
  tt?: string;
  p?: string;
}

export interface ReadingSentence {
  para: number;
  simplified: string;
  traditional: string;
  pinyin: string;
  vi?: string | null;
  en?: string | null;
  tokens: ReadingToken[];
}

export interface GlossaryItem {
  simplified: string;
  traditional: string;
  pinyin: string;
  vi?: string | null;
  en?: string | null;
}

/** A question as the learner sees it (no answer). */
export interface ReadingQuestion {
  vi: string;
  en: string;
  options: string[];
}

export interface ReadingMaterialSummary {
  id: string;
  slug: string | null;
  title: string;
  titleVi: string | null;
  titleEn: string | null;
  description: string | null;
  hskLevel: number | null;
  tocflLevel: number | null;
  source: 'app' | 'user';
  sentenceCount: number;
  charCount: number;
  questionCount: number;
  timesRead: number;
  bestScore: number | null;
  lastReadAt: string | null;
  createdAt: string;
}

export interface ReadingMaterial extends ReadingMaterialSummary {
  sentences: ReadingSentence[];
  glossary: GlossaryItem[];
  questions: ReadingQuestion[];
}

export interface ReadingResult {
  score: number | null;
  results: { correct: boolean; answer: number }[];
  timesRead: number;
  bestScore: number | null;
}

export const readingMaterialInputSchema = z.object({
  title: z.string().trim().min(1).max(120),
  titleVi: z.string().trim().max(120).nullish(),
  description: z.string().trim().max(1000).nullish(),
  hskLevel: z.number().int().min(1).max(9).nullish(),
  /** The text, in Simplified or Traditional; sentences, words, Pinyin and the other script are worked out on save. */
  text: z.string().trim().min(1).max(5000),
  /** Optional translation, one line per sentence. */
  translationVi: z.string().trim().max(10000).nullish(),
});
export type ReadingMaterialInput = z.infer<typeof readingMaterialInputSchema>;

export const readingCompleteSchema = z.object({
  answers: z.array(z.number().int().min(-1).max(9)).max(20).default([]),
});

/** Characters counted for a text's length (Han characters only). */
export function hanCount(text: string): number {
  return [...text].filter(isHan).length;
}

// ---------------------------------------------------------------------------
// Grammar
// ---------------------------------------------------------------------------

export interface GrammarExample {
  simplified: string;
  traditional: string;
  pinyin: string;
  vi: string;
  en: string;
  /** A common mistake, shown crossed out. */
  wrong?: boolean;
}

export interface GrammarSection {
  headingVi: string;
  headingEn: string;
  bodyVi: string;
  bodyEn: string;
}

export type GrammarExercise =
  | { type: 'order'; tokens: string[]; vi: string; en: string }
  | { type: 'fill'; before: string; after: string; options: string[]; answer: number; vi: string; en: string };

export interface GrammarPointSummary {
  slug: string;
  kind: 'point' | 'comparison';
  titleZh: string;
  titleVi: string;
  titleEn: string;
  hskLevel: number | null;
  tocflLevel: number | null;
  structure: string | null;
  summaryVi: string;
  summaryEn: string;
  exerciseCount: number;
  status: 'learning' | 'known' | null;
  bookmarked: boolean;
}

export interface GrammarPoint extends GrammarPointSummary {
  sections: GrammarSection[];
  examples: GrammarExample[];
  related: GrammarPointSummary[];
}

export const grammarQuerySchema = z.object({
  q: z.string().trim().max(100).optional(),
  level: z.coerce.number().int().min(1).max(9).optional(),
  kind: z.enum(['point', 'comparison']).optional(),
  status: z.enum(['learning', 'known', 'bookmarked', 'none']).optional(),
});

export const grammarStatusSchema = z.object({
  status: z.enum(['learning', 'known']).nullable().optional(),
  bookmarked: z.boolean().optional(),
});

// ---------------------------------------------------------------------------
// Exercises
// ---------------------------------------------------------------------------

export const exerciseTypeSchema = z.enum(['meaning', 'reverse', 'pinyin', 'tone', 'listen', 'typing', 'fill', 'order']);
export type ExerciseType = z.infer<typeof exerciseTypeSchema>;
/** Types built from words (order and grammar fill come from grammar points). */
export const WORD_EXERCISE_TYPES: ExerciseType[] = ['meaning', 'reverse', 'pinyin', 'tone', 'listen', 'typing', 'fill'];

export const exerciseSourceSchema = z.enum(['vocabulary', 'collection', 'deck', 'weak', 'path', 'grammar']);
export type ExerciseSource = z.infer<typeof exerciseSourceSchema>;

export const exerciseSessionInputSchema = z
  .object({
    source: exerciseSourceSchema,
    /** Collection or deck id; "hsk2:1" or "hsk2:1:3" (system:level[:unit]) for a path; grammar slug or "level:2" for grammar. */
    sourceRef: z.string().trim().max(120).optional(),
    types: z.array(exerciseTypeSchema).min(1).max(8).default(['meaning', 'reverse', 'pinyin', 'fill']),
    count: z.number().int().min(4).max(50).default(12),
  })
  .refine((v) => !['collection', 'deck', 'path', 'grammar'].includes(v.source) || !!v.sourceRef, {
    message: 'sourceRef is required for this source',
    path: ['sourceRef'],
  });
export type ExerciseSessionInput = z.infer<typeof exerciseSessionInputSchema>;

export const exerciseAnswerSchema = z.object({
  position: z.number().int().min(0).max(99),
  answer: z.string().max(500),
  durationMs: z.number().int().min(0).max(600_000).default(0),
});

/** A word the generator can ask about. */
export interface ExerciseWord {
  vocabularyId: string | null;
  simplified: string;
  traditional: string;
  pinyin: string;
  meaningVi: string | null;
  meaningEn: string | null;
  examples: { chinese: string; pinyin?: string | null; vi?: string | null; en?: string | null }[];
}

export interface ExerciseOption {
  text: string;
  traditional?: string;
  pinyin?: string;
}

/** What the learner sees. */
export interface ExerciseQuestion {
  position: number;
  type: ExerciseType;
  input: 'choice' | 'text' | 'order';
  prompt: {
    hanzi?: string;
    traditional?: string;
    pinyin?: string;
    /** Pinyin without tone marks, for the tone question. */
    pinyinPlain?: string;
    meaning?: string;
    meaningLang?: 'vi' | 'en';
    /** Sentence with a blank (fill). */
    before?: string;
    after?: string;
    beforeTraditional?: string;
    afterTraditional?: string;
    /** Translation of the sentence or of the grammar item. */
    translation?: string;
    /** Text read aloud (listen). */
    audio?: string;
    /** Shuffled pieces (order). */
    tokens?: string[];
  };
  options?: ExerciseOption[];
  item: string;
  vocabularyId: string | null;
  grammarSlug?: string;
}

/** Stored with the session; the answer is revealed only after answering. */
export interface StoredExerciseQuestion extends ExerciseQuestion {
  answer: { index?: number; accepted?: string[]; pinyin?: string };
  reveal: { hanzi: string; traditional?: string; pinyin?: string; meaning?: string; sentence?: string };
}

export interface ExerciseFeedback {
  position: number;
  correct: boolean;
  /** Index of the right option (choice questions). */
  answerIndex: number | null;
  reveal: StoredExerciseQuestion['reveal'];
  session: { answered: number; correct: number; total: number; score: number | null; finished: boolean };
}

export interface ExerciseSessionSummary {
  id: string;
  source: ExerciseSource;
  sourceRef: string | null;
  title: string;
  types: ExerciseType[];
  total: number;
  answered: number;
  correct: number;
  score: number | null;
  createdAt: string;
  finishedAt: string | null;
}

export interface ExerciseSession extends ExerciseSessionSummary {
  questions: ExerciseQuestion[];
  answers: { position: number; answer: string | null; correct: boolean; answerIndex: number | null; reveal: StoredExerciseQuestion['reveal'] }[];
}

export interface ExerciseOverview {
  sessions: number;
  questions: number;
  accuracy: number | null;
  last7Days: number;
  byType: Partial<Record<ExerciseType, { answered: number; correct: number }>>;
  weakWords: { vocabularyId: string; simplified: string; pinyin: string; wrong: number; total: number }[];
}

type Random = () => number;

function shuffled<T>(items: readonly T[], random: Random): T[] {
  const a = [...items];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [a[i], a[j]] = [a[j]!, a[i]!];
  }
  return a;
}

/** Up to n distinct values from the pool that differ from the excluded ones. */
function pickDistinct<T>(pool: T[], n: number, key: (x: T) => string, exclude: string[], random: Random): T[] {
  const seen = new Set(exclude);
  const out: T[] = [];
  for (const x of shuffled(pool, random)) {
    const k = key(x);
    if (!k || seen.has(k)) continue;
    seen.add(k);
    out.push(x);
    if (out.length >= n) break;
  }
  return out;
}

function meaningOf(w: ExerciseWord, lang: 'vi' | 'en'): string | null {
  const m = lang === 'vi' ? w.meaningVi : w.meaningEn;
  return m ? m.split(/[;；]/)[0]!.trim().slice(0, 120) : null;
}

const TONE_MARKS: Record<string, string[]> = {
  a: ['ā', 'á', 'ǎ', 'à', 'a'], e: ['ē', 'é', 'ě', 'è', 'e'], i: ['ī', 'í', 'ǐ', 'ì', 'i'],
  o: ['ō', 'ó', 'ǒ', 'ò', 'o'], u: ['ū', 'ú', 'ǔ', 'ù', 'u'], ü: ['ǖ', 'ǘ', 'ǚ', 'ǜ', 'ü'],
};

/** Puts the tone mark on the right vowel of a toneless syllable ("hao", 3 -> "hǎo"). */
export function markTone(base: string, tone: ToneNumber): string {
  const s = base.replace(/v/g, 'ü');
  let idx = s.search(/[ae]/);
  if (idx < 0) idx = s.indexOf('ou');
  if (idx < 0) {
    // Last vowel ("gui" -> i, "liu" -> u)
    for (let i = s.length - 1; i >= 0; i--) if ('iouü'.includes(s[i]!)) { idx = i; break; }
  }
  if (idx < 0) return s;
  const v = s[idx]!;
  return s.slice(0, idx) + (TONE_MARKS[v]?.[tone - 1] ?? v) + s.slice(idx + 1);
}

/** The word's Pinyin with other tones: plausible wrong answers. */
export function toneVariants(pinyin: string, n: number, random: Random): string[] {
  const syl = parsePinyin(pinyin);
  if (!syl.length) return [];
  const want = syl.map((s) => s.tone).join('');
  const out = new Set<string>();
  for (let tries = 0; tries < 40 && out.size < n; tries++) {
    const tones = syl.map((s) => (random() < 0.5 ? s.tone : ((1 + Math.floor(random() * 4)) as ToneNumber)));
    if (tones.join('') === want) continue;
    out.add(syl.map((s, i) => markTone(s.base, tones[i]!)).join(' '));
  }
  return [...out];
}

const PATTERN_LABEL = (tones: number[]) => tones.join(' ');

/**
 * Builds a set of questions from words. Types rotate so each word is asked in
 * different ways; a type is skipped for a word that lacks what it needs (a
 * meaning, an example sentence with the word, enough other words for wrong
 * answers). Nothing is invented: every option is another word's real data.
 */
export function generateWordQuestions(
  words: ExerciseWord[],
  opts: { types: ExerciseType[]; count: number; random?: Random; startAt?: number },
): StoredExerciseQuestion[] {
  const random = opts.random ?? Math.random;
  const types = opts.types.filter((t) => WORD_EXERCISE_TYPES.includes(t));
  const pool = words.filter((w) => w.simplified && w.pinyin);
  if (!pool.length || !types.length) return [];
  const order = shuffled(pool, random);
  const lang: 'vi' | 'en' = pool.filter((w) => w.meaningVi).length >= pool.length / 2 ? 'vi' : 'en';
  const out: StoredExerciseQuestion[] = [];
  let t = Math.floor(random() * types.length);
  let attempts = 0;
  const maxAttempts = opts.count * types.length * 3 + order.length;

  while (out.length < opts.count && attempts < maxAttempts) {
    const w = order[attempts % order.length]!;
    attempts++;
    // Try each type once for this word, starting from the next in rotation
    for (let k = 0; k < types.length; k++) {
      const type = types[(t + k) % types.length]!;
      const q = buildWordQuestion(type, w, pool, lang, random);
      if (q) {
        out.push({ ...q, position: (opts.startAt ?? 0) + out.length });
        t = (t + k + 1) % types.length;
        break;
      }
    }
  }
  return out;
}

function buildWordQuestion(
  type: ExerciseType,
  w: ExerciseWord,
  pool: ExerciseWord[],
  preferred: 'vi' | 'en',
  random: Random,
): Omit<StoredExerciseQuestion, 'position'> | null {
  const lang: 'vi' | 'en' = meaningOf(w, preferred) ? preferred : preferred === 'vi' ? 'en' : 'vi';
  const meaning = meaningOf(w, lang);
  const base = { item: w.simplified, vocabularyId: w.vocabularyId };
  const reveal = { hanzi: w.simplified, traditional: w.traditional, pinyin: w.pinyin, meaning: meaning ?? undefined };
  const others = pool.filter((o) => o.simplified !== w.simplified);
  const choice = (correct: ExerciseOption, wrong: ExerciseOption[]) => {
    const options = shuffled([correct, ...wrong], random);
    return { options, index: options.indexOf(correct) };
  };

  switch (type) {
    case 'meaning': {
      if (!meaning) return null;
      const wrong = pickDistinct(others, 3, (o) => meaningOf(o, lang) ?? '', [meaning], random).map((o) => ({ text: meaningOf(o, lang)! }));
      if (wrong.length < 2) return null;
      const { options, index } = choice({ text: meaning }, wrong);
      return { ...base, type, input: 'choice', prompt: { hanzi: w.simplified, traditional: w.traditional }, options, answer: { index }, reveal };
    }
    case 'reverse':
    case 'listen': {
      if (type === 'reverse' && !meaning) return null;
      const wrong = pickDistinct(others, 3, (o) => o.simplified, [w.simplified], random).map((o) => ({ text: o.simplified, traditional: o.traditional }));
      if (wrong.length < 2) return null;
      const { options, index } = choice({ text: w.simplified, traditional: w.traditional }, wrong);
      const prompt = type === 'reverse' ? { meaning: meaning!, meaningLang: lang } : { audio: w.simplified };
      return { ...base, type, input: 'choice', prompt, options, answer: { index }, reveal };
    }
    case 'pinyin': {
      const variants = toneVariants(w.pinyin, 2, random);
      const fromOthers = pickDistinct(others, 3, (o) => o.pinyin, [w.pinyin, ...variants], random).map((o) => o.pinyin);
      const wrong = [...variants, ...fromOthers].slice(0, 3).map((p) => ({ text: p }));
      if (wrong.length < 2) return null;
      const { options, index } = choice({ text: w.pinyin }, wrong);
      return { ...base, type, input: 'choice', prompt: { hanzi: w.simplified, traditional: w.traditional }, options, answer: { index }, reveal };
    }
    case 'tone': {
      const tones = tonesOf(w.pinyin);
      if (!tones.length || tones.length > 4) return null;
      const want = PATTERN_LABEL(tones);
      const patterns = new Set<string>();
      for (let i = 0; i < 30 && patterns.size < 3; i++) {
        const p = PATTERN_LABEL(tones.map((x) => (random() < 0.5 ? x : 1 + Math.floor(random() * 4))));
        if (p !== want) patterns.add(p);
      }
      if (patterns.size < 2) return null;
      const { options, index } = choice({ text: want }, [...patterns].map((p) => ({ text: p })));
      const plain = parsePinyin(w.pinyin).map((s) => s.base).join(' ');
      return {
        ...base, type, input: 'choice',
        prompt: { hanzi: w.simplified, traditional: w.traditional, pinyinPlain: plain, audio: w.simplified },
        options, answer: { index }, reveal,
      };
    }
    case 'typing': {
      if (!meaning) return null;
      return {
        ...base, type, input: 'text',
        prompt: { meaning, meaningLang: lang },
        answer: { accepted: [w.simplified, w.traditional], pinyin: w.pinyin },
        reveal,
      };
    }
    case 'fill': {
      const ex = w.examples.find((e) => e.chinese.includes(w.simplified) || (w.traditional && e.chinese.includes(w.traditional)));
      if (!ex) return null;
      const form = ex.chinese.includes(w.simplified) ? w.simplified : w.traditional;
      const at = ex.chinese.indexOf(form);
      const wrong = pickDistinct(others, 3, (o) => o.simplified, [w.simplified], random).map((o) => ({ text: o.simplified, traditional: o.traditional }));
      if (wrong.length < 2) return null;
      const { options, index } = choice({ text: w.simplified, traditional: w.traditional }, wrong);
      const translation = (lang === 'vi' ? ex.vi : ex.en) ?? ex.vi ?? ex.en ?? undefined;
      return {
        ...base, type, input: 'choice',
        prompt: { before: ex.chinese.slice(0, at), after: ex.chinese.slice(at + form.length), translation: translation ?? undefined },
        options, answer: { index },
        reveal: { ...reveal, sentence: ex.chinese },
      };
    }
    default:
      return null;
  }
}

/** Questions from grammar points' own exercises. */
export function generateGrammarQuestions(
  points: { slug: string; titleZh: string; exercises: GrammarExercise[] }[],
  opts: { count: number; lang?: 'vi' | 'en'; random?: Random; toTraditional?: (s: string) => string },
): StoredExerciseQuestion[] {
  const random = opts.random ?? Math.random;
  const lang = opts.lang ?? 'vi';
  const items = shuffled(points.flatMap((p) => p.exercises.map((e) => ({ p, e }))), random).slice(0, opts.count);
  return items.map(({ p, e }, position) => {
    const translation = lang === 'vi' ? e.vi : e.en;
    if (e.type === 'order') {
      const sentence = e.tokens.join('');
      let tokens = shuffled(e.tokens, random);
      for (let i = 0; i < 5 && tokens.join('') === sentence && e.tokens.length > 1; i++) tokens = shuffled(e.tokens, random);
      return {
        position, type: 'order', input: 'order', item: p.slug, vocabularyId: null, grammarSlug: p.slug,
        prompt: { tokens, translation },
        answer: { accepted: [sentence, opts.toTraditional?.(sentence) ?? sentence] },
        reveal: { hanzi: p.titleZh, sentence },
      };
    }
    const options = e.options.map((text) => ({ text, traditional: opts.toTraditional?.(text) }));
    return {
      position, type: 'fill', input: 'choice', item: p.slug, vocabularyId: null, grammarSlug: p.slug,
      prompt: {
        before: e.before, after: e.after, translation,
        beforeTraditional: opts.toTraditional?.(e.before), afterTraditional: opts.toTraditional?.(e.after),
      },
      options,
      answer: { index: e.answer },
      reveal: { hanzi: p.titleZh, sentence: e.before + e.options[e.answer] + e.after },
    };
  });
}

/** True when the answer is right. Choice answers are the option index as a string. */
export function gradeExercise(q: StoredExerciseQuestion, answer: string): boolean {
  if (q.input === 'choice') return q.answer.index !== undefined && answer.trim() === String(q.answer.index);
  if (q.input === 'order') return checkHanzi(answer, ...(q.answer.accepted ?? []));
  // Text: the word in either script, or its Pinyin (tones checked when typed)
  if (checkHanzi(answer, ...(q.answer.accepted ?? []))) return true;
  return !!q.answer.pinyin && /[a-zA-Zü]/.test(answer) && checkPinyin(answer, q.answer.pinyin).correct;
}

/** The question without its answer, for the learner. */
export function publicQuestion(q: StoredExerciseQuestion): ExerciseQuestion {
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const { answer, reveal, ...rest } = q;
  return rest;
}

export function exerciseScore(correct: number, total: number): number {
  return total > 0 ? Math.round((100 * correct) / total) : 0;
}

/** Normalised Chinese text, for comparing order answers in tests and the UI. */
export const sameChinese = (a: string, b: string) => normaliseHanzi(a) === normaliseHanzi(b);
