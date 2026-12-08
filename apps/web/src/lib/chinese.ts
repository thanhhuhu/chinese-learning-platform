import { pinyinNumberToMark, toneOf } from '@clp/shared';

export type Tone = 1 | 2 | 3 | 4 | 5;

/** Tone of a tone-marked syllable ("hǎo" -> 3). */
export function markedTone(syllable: string): Tone {
  const d = syllable.normalize('NFD');
  if (d.includes('̄')) return 1;
  if (d.includes('́')) return 2;
  if (d.includes('̌')) return 3;
  if (d.includes('̀')) return 4;
  return 5;
}

export interface Syllable {
  text: string;
  tone: Tone;
}

/** Splits pinyin (marks or numbers) into display syllables with tones. */
export function splitPinyin(pinyin: string): Syllable[] {
  return pinyin
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .map((tok) =>
      /[1-5]$/.test(tok) || /u:|v/i.test(tok)
        ? { text: pinyinNumberToMark(tok), tone: toneOf(tok) }
        : { text: tok, tone: markedTone(tok) },
    );
}

export const TONE_CLASS: Record<Tone, string> = {
  1: 'text-tone-1',
  2: 'text-tone-2',
  3: 'text-tone-3',
  4: 'text-tone-4',
  5: 'text-tone-5',
};

const CJK = /[㐀-鿿豈-﫿]/;
export const isHanzi = (ch: string) => CJK.test(ch);
