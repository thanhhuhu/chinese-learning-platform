import { useQueries } from '@tanstack/react-query';
import type { DictEntry, Vocabulary } from '@clp/shared';
import { api } from '@/lib/api';
import { isHanzi } from '@/lib/chinese';
import { loadCharacterData } from '@/lib/hanziData';
import { MAX_WORD_CHARS } from './layout';
import type { StrokeData } from './SheetPage';
import type { NewSheetWord } from './store';

export function vocabularyToSheetWord(v: Vocabulary): NewSheetWord {
  const vi = v.definitions.find((d) => d.lang === 'vi')?.text;
  const en = v.definitions.find((d) => d.lang === 'en')?.text;
  return { simplified: v.simplified, traditional: v.traditional || v.simplified, pinyin: v.pinyin, meaning: vi ?? en ?? '' };
}

/** Words typed by the user: Chinese runs separated by anything that is not a Chinese character. */
export function parseTypedWords(text: string): string[] {
  const out: string[] = [];
  let run = '';
  for (const ch of text + ' ') {
    if (isHanzi(ch)) run += ch;
    else if (run) {
      out.push(run);
      run = '';
    }
  }
  // Long runs (a whole sentence pasted without spaces) are cut into printable pieces.
  return [...new Set(out.flatMap((w) => (w.length <= MAX_WORD_CHARS ? [w] : chunk(w, 2))))];
}

function chunk(text: string, size: number): string[] {
  const chars = [...text];
  const parts: string[] = [];
  for (let i = 0; i < chars.length; i += size) parts.push(chars.slice(i, i + size).join(''));
  return parts;
}

/** Fills pinyin, the other script and a meaning from the dictionary; keeps the bare word when nothing matches. */
export async function lookUpWord(word: string): Promise<NewSheetWord> {
  try {
    const { items } = await api<{ items: DictEntry[] }>('/dictionary/search', { query: { q: word, mode: 'hanzi', limit: 10 } });
    const exact = items.filter((e) => e.simplified === word || e.traditional === word);
    const best = exact.find((e) => e.senses.some((s) => s.lang === 'vi')) ?? exact[0];
    if (best) {
      const meaning = best.senses.find((s) => s.lang === 'vi')?.gloss ?? best.senses.find((s) => s.lang === 'en')?.gloss ?? '';
      return { simplified: best.simplified, traditional: best.traditional, pinyin: best.pinyinMarked, meaning };
    }
  } catch {
    // Offline or no dictionary: the word is still printable without pinyin.
  }
  return { simplified: word, traditional: word, pinyin: '', meaning: '' };
}

/** Loads Hanzi Writer stroke data for every character on the sheet. */
export function useStrokeData(chars: string[]): { data: StrokeData; loading: number; missing: string[] } {
  const unique = [...new Set(chars)];
  const results = useQueries({
    queries: unique.map((c) => ({
      queryKey: ['hanzi-data', c],
      queryFn: () => loadCharacterData(c),
      staleTime: Infinity,
      gcTime: Infinity,
      retry: 1,
    })),
  });
  const data: StrokeData = {};
  const missing: string[] = [];
  let loading = 0;
  unique.forEach((c, i) => {
    const r = results[i]!;
    if (r.data) data[c] = r.data;
    else if (r.isError) {
      data[c] = null;
      missing.push(c);
    } else loading++;
  });
  return { data, loading, missing };
}
