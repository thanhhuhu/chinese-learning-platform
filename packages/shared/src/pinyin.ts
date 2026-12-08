/**
 * Pinyin and Zhuyin utilities.
 *
 * Input conventions follow CC-CEDICT: syllables with tone numbers 1-5
 * ("ni3 hao3"), "u:" or "v" for ü, and 5 for the neutral tone.
 */

const TONE_MARKS: Record<string, string[]> = {
  a: ['ā', 'á', 'ǎ', 'à'],
  e: ['ē', 'é', 'ě', 'è'],
  i: ['ī', 'í', 'ǐ', 'ì'],
  o: ['ō', 'ó', 'ǒ', 'ò'],
  u: ['ū', 'ú', 'ǔ', 'ù'],
  ü: ['ǖ', 'ǘ', 'ǚ', 'ǜ'],
};

const SYLLABLE_RE = /^([a-zü:]+?)([1-5])?$/i;

function normaliseU(s: string): string {
  return s.replace(/u:/gi, (m) => (m[0] === 'U' ? 'Ü' : 'ü')).replace(/v/g, 'ü').replace(/V/g, 'Ü');
}

/** Index of the vowel that carries the tone mark, using the standard rules. */
function markIndex(syl: string): number {
  const lower = syl.toLowerCase();
  const a = lower.indexOf('a');
  if (a >= 0) return a;
  const e = lower.indexOf('e');
  if (e >= 0) return e;
  const ou = lower.indexOf('ou');
  if (ou >= 0) return ou;
  for (let i = lower.length - 1; i >= 0; i--) {
    if ('iouü'.includes(lower.charAt(i))) return i;
  }
  return -1;
}

/** "ni3" -> "nǐ". Unknown tokens are returned unchanged. */
export function syllableNumberToMark(token: string): string {
  const m = SYLLABLE_RE.exec(token);
  if (!m || !m[1]) return token;
  const syl = normaliseU(m[1]);
  const tone = m[2] ? Number(m[2]) : 5;
  if (tone === 5) return syl;
  const idx = markIndex(syl);
  if (idx < 0) return syl;
  const ch = syl.charAt(idx);
  const marks = TONE_MARKS[ch.toLowerCase()];
  if (!marks) return syl;
  let marked = marks[tone - 1] ?? ch;
  if (ch !== ch.toLowerCase()) marked = marked.toUpperCase();
  return syl.slice(0, idx) + marked + syl.slice(idx + 1);
}

/** "ni3 hao3" -> "nǐ hǎo" */
export function pinyinNumberToMark(pinyin: string): string {
  return pinyin
    .split(/(\s+|,|·)/)
    .map((part) => (/^[a-zü:]+[1-5]?$/i.test(part) ? syllableNumberToMark(part) : part))
    .join('');
}

/** Tone of a numbered syllable, 5 for neutral or missing. */
export function toneOf(token: string): 1 | 2 | 3 | 4 | 5 {
  const m = /([1-5])$/.exec(token);
  return (m ? Number(m[1]) : 5) as 1 | 2 | 3 | 4 | 5;
}

/**
 * Search key: lowercase, no tones, no spaces, ü written as "v".
 * Accepts tone marks ("nǐ hǎo"), tone numbers ("ni3 hao3") or plain ("nihao").
 */
export function pinyinSearchKey(input: string): string {
  return input
    .normalize('NFD')
    .replace(/[\u0300\u0301\u0304\u030C]/g, '')
    .normalize('NFC')
    .toLowerCase()
    .replace(/u:/g, 'v')
    .replace(/ü/g, 'v')
    .replace(/[1-5]/g, '')
    .replace(/[^a-z]/g, '');
}

const INITIALS: [string, string][] = [
  ['zh', 'ㄓ'], ['ch', 'ㄔ'], ['sh', 'ㄕ'],
  ['b', 'ㄅ'], ['p', 'ㄆ'], ['m', 'ㄇ'], ['f', 'ㄈ'], ['d', 'ㄉ'], ['t', 'ㄊ'],
  ['n', 'ㄋ'], ['l', 'ㄌ'], ['g', 'ㄍ'], ['k', 'ㄎ'], ['h', 'ㄏ'], ['j', 'ㄐ'],
  ['q', 'ㄑ'], ['x', 'ㄒ'], ['r', 'ㄖ'], ['z', 'ㄗ'], ['c', 'ㄘ'], ['s', 'ㄙ'],
];

const FINALS: Record<string, string> = {
  a: 'ㄚ', o: 'ㄛ', e: 'ㄜ', ê: 'ㄝ', ai: 'ㄞ', ei: 'ㄟ', ao: 'ㄠ', ou: 'ㄡ',
  an: 'ㄢ', en: 'ㄣ', ang: 'ㄤ', eng: 'ㄥ', ong: 'ㄨㄥ', er: 'ㄦ',
  i: 'ㄧ', ia: 'ㄧㄚ', ie: 'ㄧㄝ', iao: 'ㄧㄠ', iu: 'ㄧㄡ', ian: 'ㄧㄢ', in: 'ㄧㄣ',
  iang: 'ㄧㄤ', ing: 'ㄧㄥ', iong: 'ㄩㄥ',
  u: 'ㄨ', ua: 'ㄨㄚ', uo: 'ㄨㄛ', uai: 'ㄨㄞ', ui: 'ㄨㄟ', uan: 'ㄨㄢ', un: 'ㄨㄣ',
  uang: 'ㄨㄤ', ueng: 'ㄨㄥ',
  ü: 'ㄩ', üe: 'ㄩㄝ', üan: 'ㄩㄢ', ün: 'ㄩㄣ',
};

const ZERO_INITIAL: Record<string, string> = {
  yi: 'ㄧ', ya: 'ㄧㄚ', yo: 'ㄧㄛ', ye: 'ㄧㄝ', yai: 'ㄧㄞ', yao: 'ㄧㄠ', you: 'ㄧㄡ', yan: 'ㄧㄢ',
  yin: 'ㄧㄣ', yang: 'ㄧㄤ', ying: 'ㄧㄥ', yong: 'ㄩㄥ',
  wu: 'ㄨ', wa: 'ㄨㄚ', wo: 'ㄨㄛ', wai: 'ㄨㄞ', wei: 'ㄨㄟ', wan: 'ㄨㄢ', wen: 'ㄨㄣ',
  wang: 'ㄨㄤ', weng: 'ㄨㄥ',
  yu: 'ㄩ', yue: 'ㄩㄝ', yuan: 'ㄩㄢ', yun: 'ㄩㄣ',
};

const TONE_ZHUYIN = ['', 'ˊ', 'ˇ', 'ˋ'];
const SIBILANTS = new Set(['zh', 'ch', 'sh', 'r', 'z', 'c', 's']);

/** "hao3" -> "ㄏㄠˇ"; returns null when the syllable is not valid Pinyin. */
export function syllableToZhuyin(token: string): string | null {
  const m = SYLLABLE_RE.exec(token.toLowerCase());
  if (!m || !m[1]) return null;
  const syl = normaliseU(m[1]);
  const tone = m[2] ? Number(m[2]) : 5;

  let body: string | undefined;
  if (syl === 'r') body = 'ㄦ'; // erhua suffix in CC-CEDICT, e.g. "r5"
  else if (ZERO_INITIAL[syl]) body = ZERO_INITIAL[syl];
  else if (FINALS[syl] && !/^(i|u|ü|ia|ie|iao|iu|ian|in|iang|ing|iong|ua|uo|uai|ui|uan|un|uang|ueng|üe|üan|ün)$/.test(syl)) {
    body = FINALS[syl];
  } else {
    const init = INITIALS.find(([p]) => syl.startsWith(p));
    if (!init) return null;
    let fin = syl.slice(init[0].length);
    if (fin === 'i' && SIBILANTS.has(init[0])) {
      body = init[1];
    } else {
      if ('jqx'.includes(init[0]) && fin.startsWith('u')) fin = 'ü' + fin.slice(1);
      const f = FINALS[fin];
      if (!f) return null;
      body = init[1] + f;
    }
  }
  if (!body) return null;
  if (tone === 5) return '˙' + body;
  return body + (TONE_ZHUYIN[tone - 1] ?? '');
}

/** "ni3 hao3" -> "ㄋㄧˇ ㄏㄠˇ". Unconvertible tokens are kept as-is. */
export function pinyinToZhuyin(pinyin: string): string {
  return pinyin
    .trim()
    .split(/\s+/)
    .map((t) => syllableToZhuyin(t) ?? t)
    .join(' ');
}
