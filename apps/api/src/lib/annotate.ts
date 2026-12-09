/**
 * Turns a pasted Chinese text into reading sentences: split into sentences
 * and words, with Pinyin and both scripts.
 * - Script conversion: opencc-js (MIT; OpenCC data Apache-2.0), Simplified to
 *   and from Taiwan standard Traditional.
 * - Pinyin: pinyin-pro (MIT), read in context with the tone changes of 一 and 不.
 * - Words: bidirectional longest match against the exam word lists and the
 *   dictionary (whatever of them is loaded).
 */
import * as OpenCC from 'opencc-js';
import { pinyin } from 'pinyin-pro';
import { isHan, segmentWords, splitSentencesWithParagraphs, wordCandidates, type ReadingSentence, type ReadingToken } from '@clp/shared';
import type { Db } from './supabase';
import { unwrap } from './errors';

const cnToTw = OpenCC.Converter({ from: 'cn', to: 'tw' });
const twToCn = OpenCC.Converter({ from: 'tw', to: 'cn' });

export const toTraditional = (s: string) => cnToTw(s).replace(/箇/g, '個');
export const toSimplified = (s: string) => twToCn(s);

/** Joins syllables into one word, with an apostrophe before a, o, e ("dì'èr"). */
export function joinSyllables(syl: string[]): string {
  return syl.reduce((acc, s, i) => acc + (i > 0 && /^[aoeāáǎàōóǒòēéěè]/.test(s) ? "'" : '') + s, '');
}

const ERHUA = new Set(['哪儿', '这儿', '那儿', '一点儿', '一会儿', '玩儿', '有点儿', '一块儿', '点儿']);
const PUNCT: Record<string, string> = { '，': ',', '。': '.', '？': '?', '！': '!', '：': ':', '；': ';', '、': ',', '“': ' "', '”': '"', '（': ' (', '）': ')' };

/** Words and Pinyin for one Simplified sentence. */
export function annotateSentence(simplified: string, isWord: (w: string) => boolean): Omit<ReadingSentence, 'para'> {
  const words = segmentWords(simplified, isWord);
  const syllables = pinyin(simplified, { type: 'array', toneSandhi: true, nonZh: 'removed' });
  const trad = [...toTraditional(simplified)];
  const sameLength = trad.length === [...simplified].length;
  let han = 0;
  let pos = 0;
  const tokens: ReadingToken[] = words.map((t) => {
    const chars = [...t];
    const token: ReadingToken = { t };
    const tt = sameLength ? trad.slice(pos, pos + chars.length).join('') : toTraditional(t);
    pos += chars.length;
    if (tt !== t) token.tt = tt;
    if (chars.some(isHan)) {
      const syl = chars.filter(isHan).map(() => syllables[han++] ?? '');
      token.p = ERHUA.has(t) && /^(ér|er)$/.test(syl.at(-1) ?? '') ? joinSyllables(syl.slice(0, -1)) + 'r' : joinSyllables(syl);
    }
    return token;
  });
  let py = '';
  for (const tok of tokens) {
    if (tok.p) py += (py && !/(^|\s)["(]$/.test(py) ? ' ' : '') + tok.p;
    else py += [...tok.t].map((c) => PUNCT[c] ?? c).join('');
  }
  py = py.trim();
  return {
    simplified,
    traditional: sameLength ? trad.join('') : toTraditional(simplified),
    pinyin: py.charAt(0).toUpperCase() + py.slice(1),
    tokens,
  };
}

/** Known words among the candidates: exam lists and dictionary entries. */
export async function knownWords(db: Db, candidates: string[]): Promise<Set<string>> {
  const found = new Set<string>();
  for (let i = 0; i < candidates.length; i += 300) {
    const chunk = candidates.slice(i, i + 300);
    const [exam, dict] = await Promise.all([
      db.from('exam_words').select('simplified').in('simplified', chunk),
      db.from('dict_entries').select('simplified').in('simplified', chunk),
    ]);
    for (const r of (unwrap(exam) ?? []) as { simplified: string }[]) found.add(r.simplified);
    for (const r of (unwrap(dict) ?? []) as { simplified: string }[]) found.add(r.simplified);
  }
  return found;
}

/**
 * Annotates a pasted text (Simplified or Traditional). Translation lines, if
 * given, are matched to sentences in order.
 */
export async function annotateText(db: Db, text: string, translationVi?: string | null): Promise<ReadingSentence[]> {
  const simplified = toSimplified(text);
  const parts = splitSentencesWithParagraphs(simplified);
  const words = await knownWords(db, wordCandidates(parts.map((p) => p.text).join('\n')));
  const vi = (translationVi ?? '').split('\n').map((l) => l.trim()).filter(Boolean);
  return parts.map((p, i) => ({ para: p.para, ...annotateSentence(p.text, (w) => words.has(w)), vi: vi[i] ?? null, en: null }));
}

/** The text back from its sentences, paragraphs separated by a blank line. */
export function sentencesToText(sentences: ReadingSentence[], script: 'simplified' | 'traditional' = 'simplified'): string {
  const paras: string[][] = [];
  for (const s of sentences) (paras[s.para] ??= []).push(s[script]);
  return paras.filter(Boolean).map((p) => p.join('')).join('\n\n');
}
