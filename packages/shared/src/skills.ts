/**
 * Phase 3 skills: scoring for writing quizzes, answer checking for tone and
 * dictation drills, and transcript similarity for listening dictation.
 * Pure functions, shared by the web app (instant feedback) and the API
 * (which re-computes the score it stores).
 */
import { pinyinSearchKey } from './pinyin';

// ---------------------------------------------------------------------------
// Writing
// ---------------------------------------------------------------------------

/** Score at or above which a character counts as written correctly. */
export const WRITING_PASS_SCORE = 80;
/** A character whose recent average is below this is listed as "needs practice". */
export const WRITING_WEAK_SCORE = 70;

/**
 * Score for one written character, 0 to 100.
 * Each stroke is worth one point: right on the first try 1, after one miss
 * 0.5, after two or more misses (or a shown hint) 0.
 */
export function writingScore(mistakesPerStroke: number[]): number {
  if (mistakesPerStroke.length === 0) return 0;
  const points = mistakesPerStroke.reduce((sum, m) => sum + (m <= 0 ? 1 : m === 1 ? 0.5 : 0), 0);
  return Math.round((100 * points) / mistakesPerStroke.length);
}

// ---------------------------------------------------------------------------
// Pinyin and tones
// ---------------------------------------------------------------------------

export type ToneNumber = 1 | 2 | 3 | 4 | 5;

const MARK_TONE: Record<string, ToneNumber> = { '\u0304': 1, '\u0301': 2, '\u030C': 3, '\u0300': 4 };

export interface PinyinSyllable {
  /** Lowercase syllable without tone, ü kept as "ü" ("lü"). */
  base: string;
  tone: ToneNumber;
}

const INITIAL_LIST = ['b', 'p', 'm', 'f', 'd', 't', 'n', 'l', 'g', 'k', 'h', 'j', 'q', 'x', 'zh', 'ch', 'sh', 'r', 'z', 'c', 's'];
const FINAL_LIST = [
  'a', 'o', 'e', 'ai', 'ei', 'ao', 'ou', 'an', 'en', 'ang', 'eng', 'ong', 'i', 'ia', 'ie', 'iao', 'iu', 'ian', 'in', 'iang',
  'ing', 'iong', 'u', 'ua', 'uo', 'uai', 'ui', 'uan', 'un', 'uang', 'ü', 'üe', 'üan', 'ün', 'ue',
];
const ZERO_INITIAL_LIST = [
  'a', 'o', 'e', 'ai', 'ei', 'ao', 'ou', 'an', 'en', 'ang', 'eng', 'er', 'yi', 'ya', 'yo', 'ye', 'yao', 'you', 'yan', 'yin',
  'yang', 'ying', 'yong', 'yu', 'yue', 'yuan', 'yun', 'wu', 'wa', 'wo', 'wai', 'wei', 'wan', 'wen', 'wang', 'weng', 'r',
];
/** Every spelling that can be one syllable (a little generous, which is fine for splitting). */
const SYLLABLES = new Set<string>([...ZERO_INITIAL_LIST, ...INITIAL_LIST.flatMap((i) => FINAL_LIST.map((f) => i + f))]);

/** Splits run-together letters into the fewest valid syllables, preferring longer ones first; null if impossible. */
function segment(letters: string): string[] | null {
  const n = letters.length;
  const best: (string[] | null)[] = new Array(n + 1).fill(null);
  best[n] = [];
  for (let i = n - 1; i >= 0; i--) {
    for (let len = Math.min(6, n - i); len >= 1; len--) {
      const syl = letters.slice(i, i + len);
      const rest = best[i + len];
      if (rest && SYLLABLES.has(syl) && (!best[i] || rest.length + 1 < best[i]!.length)) best[i] = [syl, ...rest];
    }
  }
  return best[0] ?? null;
}

/**
 * Splits Pinyin written with tone marks ("nǐ hǎo"), tone numbers ("ni3 hao3")
 * or a mix into syllables with their tones. Run-together syllables
 * ("xièxie", "nihao") are split into valid Pinyin syllables.
 */
export function parsePinyin(input: string): PinyinSyllable[] {
  const out: PinyinSyllable[] = [];
  const tokens = input
    .normalize('NFD')
    .toLowerCase()
    .replace(/u:/g, 'ü')
    .replace(/u\u0308/g, 'ü')
    .replace(/v/g, 'ü')
    .split(/[\s'’,.!?;:，。！？；：、\-·]+/)
    .filter(Boolean);
  for (const token of tokens) {
    // Tone numbers end syllables: "ni3hao3"; a part without a number may still hold several syllables
    const parts = token.match(/[^1-5]+[1-5]?/g) ?? [];
    for (const part of parts) {
      const num = /([1-5])$/.exec(part);
      // Letters with the tone mark (if any) that follows each one
      const letters: string[] = [];
      const marks: (ToneNumber | null)[] = [];
      for (const ch of part.replace(/[1-5]$/, '')) {
        const mark = MARK_TONE[ch];
        if (mark) {
          if (marks.length) marks[marks.length - 1] = mark;
        } else if (/[a-zü]/.test(ch)) {
          letters.push(ch);
          marks.push(null);
        }
      }
      if (!letters.length) continue;
      const word = letters.join('');
      const syllables = num ? [word] : (segment(word) ?? [word]);
      let pos = 0;
      syllables.forEach((syl, idx) => {
        const own = marks.slice(pos, pos + syl.length).find((m) => m !== null) ?? null;
        pos += syl.length;
        const isLast = idx === syllables.length - 1;
        const tone: ToneNumber = own ?? (num && isLast ? (Number(num[1]) as ToneNumber) : 5);
        out.push({ base: syl, tone });
      });
    }
  }
  return out;
}

export interface PinyinCheck {
  /** Syllables match, and tones too when they were checked. */
  correct: boolean;
  /** Syllables match when tones are ignored. */
  syllablesCorrect: boolean;
  /** Per expected syllable: right syllable and (if checked) right tone. */
  perSyllable: boolean[];
}

/**
 * Compares a typed Pinyin answer with the expected Pinyin. Spaces and the way
 * tones are written do not matter. When the answer has no tones at all and
 * tones are not required, only the syllables are compared.
 * The neutral tone (5) also accepts no tone.
 */
export function checkPinyin(answer: string, expected: string, opts: { tones?: boolean } = {}): PinyinCheck {
  const want = parsePinyin(expected);
  const got = parsePinyin(answer);
  const keyWant = pinyinSearchKey(expected);
  const keyGot = pinyinSearchKey(answer);
  // Compare syllable by syllable when the split lines up, else fall back to the joined letters
  const aligned = got.length === want.length;
  const syllablesCorrect = keyWant.length > 0 && keyWant === keyGot;
  const answerHasTones = got.some((s) => s.tone !== 5);
  const checkTones = opts.tones ?? answerHasTones;
  const perSyllable = want.map((w, i) => {
    const g = aligned ? got[i] : undefined;
    if (!g) return false;
    const sameBase = g.base.replace(/ü/g, 'v') === w.base.replace(/ü/g, 'v');
    return sameBase && (!checkTones || g.tone === w.tone);
  });
  const correct = syllablesCorrect && (!checkTones || (aligned && perSyllable.every(Boolean)));
  return { correct, syllablesCorrect, perSyllable };
}

/** Tones of a word's Pinyin, one per syllable ("nǐ hǎo" -> [3, 3]). */
export function tonesOf(pinyin: string): ToneNumber[] {
  return parsePinyin(pinyin).map((s) => s.tone);
}

// ---------------------------------------------------------------------------
// Hanzi answers and transcripts
// ---------------------------------------------------------------------------

const IGNORED = /[\s\p{P}\p{S}]/gu;

/** Only the characters that matter when comparing Chinese text. */
export function normaliseHanzi(text: string): string {
  return text.normalize('NFC').replace(IGNORED, '');
}

/** True when the answer matches one of the accepted forms (Simplified or Traditional), ignoring spaces and punctuation. */
export function checkHanzi(answer: string, ...accepted: (string | null | undefined)[]): boolean {
  const a = normaliseHanzi(answer);
  return a.length > 0 && accepted.some((x) => !!x && normaliseHanzi(x) === a);
}

function levenshtein(a: string[], b: string[]): number {
  const prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    let diag = prev[0]!;
    prev[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const tmp = prev[j]!;
      prev[j] = Math.min(prev[j]! + 1, prev[j - 1]! + 1, diag + (a[i - 1] === b[j - 1] ? 0 : 1));
      diag = tmp;
    }
  }
  return prev[b.length]!;
}

/**
 * How close a typed transcript is to the expected text, 0 to 100, by
 * character edit distance (spaces and punctuation ignored). Accepts either
 * script when both are given.
 */
export function transcriptScore(answer: string, ...accepted: (string | null | undefined)[]): number {
  const a = [...normaliseHanzi(answer)];
  let best = 0;
  for (const x of accepted) {
    if (!x) continue;
    const e = [...normaliseHanzi(x)];
    if (e.length === 0) continue;
    const d = levenshtein(a, e);
    best = Math.max(best, Math.round(100 * Math.max(0, 1 - d / Math.max(e.length, a.length))));
  }
  return best;
}

/**
 * Character-by-character comparison for showing feedback: for each expected
 * character, whether the answer has it at the same place after alignment.
 */
export function diffHanzi(answer: string, expected: string): { char: string; ok: boolean }[] {
  const a = [...normaliseHanzi(answer)];
  const e = [...expected.normalize('NFC')];
  // Longest common subsequence over the meaningful characters of the expected text
  const meaningful = e.map((c) => !/[\s\p{P}\p{S}]/u.test(c));
  const ex = e.filter((_, i) => meaningful[i]);
  const dp = Array.from({ length: ex.length + 1 }, () => new Array<number>(a.length + 1).fill(0));
  for (let i = ex.length - 1; i >= 0; i--) {
    for (let j = a.length - 1; j >= 0; j--) {
      dp[i]![j] = ex[i] === a[j] ? dp[i + 1]![j + 1]! + 1 : Math.max(dp[i + 1]![j]!, dp[i]![j + 1]!);
    }
  }
  const matched = new Array<boolean>(ex.length).fill(false);
  for (let i = 0, j = 0; i < ex.length && j < a.length; ) {
    if (ex[i] === a[j]) {
      matched[i] = true;
      i++;
      j++;
    } else if (dp[i + 1]![j]! >= dp[i]![j + 1]!) i++;
    else j++;
  }
  let k = 0;
  return e.map((char, i) => ({ char, ok: meaningful[i] ? matched[k++]! : true }));
}

// ---------------------------------------------------------------------------
// Built-in tone drill
// ---------------------------------------------------------------------------

/**
 * Minimal sets for the tone drill: one syllable in all four tones, each with
 * a common character so text-to-speech says the intended tone. Readings are
 * the standard Mandarin (Putonghua) pronunciations.
 */
export const TONE_DRILL_SETS: { base: string; chars: [string, string, string, string]; traditional: [string, string, string, string] }[] = [
  { base: 'ma', chars: ['妈', '麻', '马', '骂'], traditional: ['媽', '麻', '馬', '罵'] },
  { base: 'ba', chars: ['八', '拔', '把', '爸'], traditional: ['八', '拔', '把', '爸'] },
  { base: 'yi', chars: ['衣', '姨', '椅', '意'], traditional: ['衣', '姨', '椅', '意'] },
  { base: 'tang', chars: ['汤', '糖', '躺', '烫'], traditional: ['湯', '糖', '躺', '燙'] },
  { base: 'shu', chars: ['书', '熟', '鼠', '树'], traditional: ['書', '熟', '鼠', '樹'] },
  { base: 'tong', chars: ['通', '同', '桶', '痛'], traditional: ['通', '同', '桶', '痛'] },
  { base: 'qi', chars: ['七', '骑', '起', '气'], traditional: ['七', '騎', '起', '氣'] },
  { base: 'fang', chars: ['方', '房', '访', '放'], traditional: ['方', '房', '訪', '放'] },
  { base: 'tu', chars: ['秃', '图', '土', '兔'], traditional: ['禿', '圖', '土', '兔'] },
  { base: 'hu', chars: ['呼', '壶', '虎', '户'], traditional: ['呼', '壺', '虎', '戶'] },
];

export interface ToneDrillItem {
  simplified: string;
  traditional: string;
  pinyin: string;
  tones: ToneNumber[];
}

const TONE_VOWEL_MARKS: Record<string, string[]> = {
  a: ['ā', 'á', 'ǎ', 'à'], e: ['ē', 'é', 'ě', 'è'], i: ['ī', 'í', 'ǐ', 'ì'], o: ['ō', 'ó', 'ǒ', 'ò'], u: ['ū', 'ú', 'ǔ', 'ù'],
};

/** "tang", 2 -> "táng" (for the built-in sets, whose syllables have a single tone-carrying vowel group). */
export function markSyllable(base: string, tone: ToneNumber): string {
  if (tone === 5) return base;
  for (const v of ['a', 'e', 'ou']) {
    const i = base.indexOf(v);
    if (i >= 0) return base.slice(0, i) + TONE_VOWEL_MARKS[v[0]!]![tone - 1] + base.slice(i + 1);
  }
  for (let i = base.length - 1; i >= 0; i--) {
    const m = TONE_VOWEL_MARKS[base[i]!];
    if (m) return base.slice(0, i) + m[tone - 1] + base.slice(i + 1);
  }
  return base;
}

/** All built-in single-syllable drill items, one per set and tone. */
export function builtInToneItems(): ToneDrillItem[] {
  const items: ToneDrillItem[] = [];
  for (const set of TONE_DRILL_SETS) {
    set.chars.forEach((c, i) => {
      const tone = (i + 1) as ToneNumber;
      items.push({ simplified: c, traditional: set.traditional[i]!, pinyin: markSyllable(set.base, tone), tones: [tone] });
    });
  }
  return items;
}
