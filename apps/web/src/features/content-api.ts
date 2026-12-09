import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type {
  DictEntry,
  ExamLevelSummary,
  ExamSystem,
  ExerciseFeedback,
  ExerciseOverview,
  ExerciseSession,
  ExerciseSessionInput,
  ExerciseSessionSummary,
  GrammarPoint,
  GrammarPointSummary,
  PathUnit,
  PathWord,
  ReadingMaterial,
  ReadingMaterialInput,
  ReadingMaterialSummary,
  ReadingResult,
} from '@clp/shared';
import { api } from '@/lib/api';

// ---------------------------------------------------------------- reading

export function useReadingMaterials() {
  return useQuery({
    queryKey: ['reading', 'materials'],
    queryFn: () => api<{ items: ReadingMaterialSummary[] }>('/reading/materials'),
    select: (d) => d.items,
  });
}

export function useReadingMaterial(id: string | undefined) {
  return useQuery({
    queryKey: ['reading', 'materials', id],
    queryFn: () => api<ReadingMaterial & { text?: string }>(`/reading/materials/${id}`),
    enabled: !!id,
  });
}

export function useSaveReadingMaterial() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, ...body }: ReadingMaterialInput & { id?: string }) =>
      id
        ? api<ReadingMaterial>(`/reading/materials/${id}`, { method: 'PUT', json: body })
        : api<ReadingMaterial>('/reading/materials', { method: 'POST', json: body }),
    onSuccess: () => void qc.invalidateQueries({ queryKey: ['reading'] }),
  });
}

export function useDeleteReadingMaterial() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api(`/reading/materials/${id}`, { method: 'DELETE' }),
    onSuccess: () => void qc.invalidateQueries({ queryKey: ['reading'] }),
  });
}

export function useCompleteReading(id: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (answers: number[]) => api<ReadingResult>(`/reading/materials/${id}/complete`, { method: 'POST', json: { answers } }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['reading'] });
      void qc.invalidateQueries({ queryKey: ['paths'] });
    },
  });
}

export interface WordLookup {
  entries: DictEntry[];
  exam: { system: ExamSystem; level: number; label: string; pinyin: string; meaningEn: string | null }[];
}

export function useWordLookup(word: string | null) {
  return useQuery({
    queryKey: ['dictionary', 'lookup', word],
    queryFn: () => api<WordLookup>('/dictionary/lookup', { query: { w: word } }),
    enabled: !!word,
    staleTime: 60 * 60_000,
  });
}

// ---------------------------------------------------------------- grammar

export interface GrammarFilters {
  q?: string;
  level?: number;
  kind?: 'point' | 'comparison';
  status?: 'learning' | 'known' | 'bookmarked' | 'none';
}

export function useGrammarList(filters: GrammarFilters) {
  return useQuery({
    queryKey: ['grammar', 'list', filters],
    queryFn: () => api<{ items: GrammarPointSummary[] }>('/grammar', { query: { ...filters } }),
    select: (d) => d.items,
  });
}

export function useGrammarPoint(slug: string | undefined) {
  return useQuery({ queryKey: ['grammar', 'point', slug], queryFn: () => api<GrammarPoint>(`/grammar/${slug}`), enabled: !!slug });
}

export function useSetGrammarStatus(slug: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: { status?: 'learning' | 'known' | null; bookmarked?: boolean }) => api(`/grammar/${slug}/status`, { method: 'PUT', json: body }),
    onSuccess: () => void qc.invalidateQueries({ queryKey: ['grammar'] }),
  });
}

// ---------------------------------------------------------------- exercises

export function useStartExercise() {
  return useMutation({
    mutationFn: (body: Partial<ExerciseSessionInput> & Pick<ExerciseSessionInput, 'source'>) =>
      api<ExerciseSession>('/exercises/sessions', { method: 'POST', json: body }),
  });
}

export function useExerciseSession(id: string | undefined) {
  return useQuery({ queryKey: ['exercises', 'session', id], queryFn: () => api<ExerciseSession>(`/exercises/sessions/${id}`), enabled: !!id, staleTime: Infinity });
}

export function useAnswerExercise(id: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: { position: number; answer: string; durationMs: number }) =>
      api<ExerciseFeedback>(`/exercises/sessions/${id}/answers`, { method: 'POST', json: body }),
    onSuccess: (fb) => {
      if (fb.session.finished) {
        void qc.invalidateQueries({ queryKey: ['exercises', 'overview'] });
        void qc.invalidateQueries({ queryKey: ['exercises', 'sessions'] });
      }
    },
  });
}

export function useExerciseSessions(limit = 10) {
  return useQuery({
    queryKey: ['exercises', 'sessions', limit],
    queryFn: () => api<{ items: ExerciseSessionSummary[] }>('/exercises/sessions', { query: { limit } }),
    select: (d) => d.items,
  });
}

export function useExerciseOverview() {
  return useQuery({ queryKey: ['exercises', 'overview'], queryFn: () => api<ExerciseOverview>('/exercises/overview') });
}

// ---------------------------------------------------------------- paths

export function usePaths() {
  return useQuery({
    queryKey: ['paths'],
    queryFn: () => api<{ levels: ExamLevelSummary[]; target: { exam: 'hsk' | 'tocfl' | 'none'; level: number | null } }>('/paths'),
  });
}

export interface PathLevel {
  system: ExamSystem;
  level: number;
  label: string;
  unitSize: number;
  total: number;
  units: PathUnit[];
  unit: number;
  words: PathWord[];
  grammar: GrammarPointSummary[];
  reading: ReadingMaterialSummary[];
}

export function usePathLevel(system: string | undefined, level: string | undefined, unit: number | undefined) {
  return useQuery({
    queryKey: ['paths', system, level, unit ?? null],
    queryFn: () => api<PathLevel>(`/paths/${system}/${level}`, { query: { unit } }),
    enabled: !!system && !!level,
  });
}

export function useAddPathWords(system: string, level: string | number) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: { unit?: number; createDeck?: boolean }) =>
      api<{ added: number; existing: number; collectionId: string; deck: { id: string; created: number } | null }>(`/paths/${system}/${level}/add`, { method: 'POST', json: body }),
    onSuccess: () => {
      for (const key of ['paths', 'vocabulary', 'collections', 'decks', 'flashcards', 'dashboard']) void qc.invalidateQueries({ queryKey: [key] });
    },
  });
}
