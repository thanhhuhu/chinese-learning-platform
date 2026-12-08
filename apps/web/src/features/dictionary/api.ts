import { useQuery } from '@tanstack/react-query';
import type { DictEntry } from '@clp/shared';
import { api } from '@/lib/api';

export type SearchMode = 'auto' | 'hanzi' | 'pinyin' | 'zhuyin' | 'english' | 'vietnamese';

export interface CharacterInfo {
  char: string;
  stroke_count: number | null;
  decomposition: string | null;
  simplified_form: string | null;
  traditional_form: string | null;
  definition_en: string | null;
  radicals: { id: number; char: string; pinyin: string | null; meaning_en: string | null; meaning_vi: string | null } | null;
}

export interface ExampleSentence {
  id: number;
  text_simplified: string;
  text_traditional: string | null;
  pinyin: string | null;
  translation_en: string | null;
  translation_vi: string | null;
  source: string;
}

export interface EntryDetail {
  entry: DictEntry;
  characters: CharacterInfo[];
  examples: ExampleSentence[];
  otherReadings: DictEntry[];
}

export function useDictionarySearch(q: string, mode: SearchMode = 'auto', limit = 20) {
  return useQuery({
    queryKey: ['dictionary', 'search', q, mode, limit],
    queryFn: () => api<{ mode: string; items: DictEntry[] }>('/dictionary/search', { query: { q, mode, limit } }),
    enabled: q.trim().length > 0,
    placeholderData: (prev) => prev,
    staleTime: 10 * 60_000,
  });
}

export function useDictionaryEntry(id: number | undefined) {
  return useQuery({
    queryKey: ['dictionary', 'entry', id],
    queryFn: () => api<EntryDetail>(`/dictionary/entries/${id}`),
    enabled: !!id,
    staleTime: 60 * 60_000,
  });
}
