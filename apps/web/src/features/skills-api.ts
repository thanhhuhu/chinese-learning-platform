import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type {
  CharacterProgress,
  ListeningMaterial,
  ListeningMaterialInput,
  ListeningMaterialSummary,
  Paginated,
  PracticeAttempt,
  PracticeAttemptInput,
  PracticeStats,
  PracticeWord,
  WritingAttempt,
  WritingItem,
  WritingMode,
  WritingOverview,
} from '@clp/shared';
import { api } from '@/lib/api';

export type PracticeSource = 'vocabulary' | 'collection' | 'weak';
export interface SourceQuery {
  source: PracticeSource;
  collectionId?: string;
  limit?: number;
}

// ---------------------------------------------------------------- writing

export function useWritingOverview() {
  return useQuery({ queryKey: ['writing', 'overview'], queryFn: () => api<WritingOverview>('/writing/overview') });
}

export function fetchWritingItems(q: SourceQuery & { script: 'simplified' | 'traditional' }) {
  return api<{ items: WritingItem[] }>('/writing/items', { query: { ...q } }).then((r) => r.items);
}

export function useWritingHistory(char: string | undefined, page = 1) {
  return useQuery({
    queryKey: ['writing', 'attempts', char, page],
    queryFn: () => api<Paginated<WritingAttempt>>('/writing/attempts', { query: { char, page, pageSize: 10 } }),
    enabled: !!char,
    placeholderData: keepPreviousData,
  });
}

export function useSaveWritingAttempt() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: { char: string; mode: WritingMode; vocabularyId?: string | null; mistakesPerStroke: number[]; durationMs: number }) =>
      api<{ attempt: WritingAttempt; progress: CharacterProgress | null }>('/writing/attempts', { method: 'POST', json: body }),
    onSuccess: () => void qc.invalidateQueries({ queryKey: ['writing'] }),
  });
}

// ---------------------------------------------------------------- practice

export function fetchPracticeWords(q: Omit<SourceQuery, 'source'> & { source: 'vocabulary' | 'collection' }) {
  return api<{ items: PracticeWord[] }>('/practice/words', { query: { ...q } }).then((r) => r.items);
}

export function useSavePracticeAttempt() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: PracticeAttemptInput) => api<PracticeAttempt>('/practice/attempts', { method: 'POST', json: body }),
    onSuccess: (_d, v) => {
      void qc.invalidateQueries({ queryKey: ['practice'] });
      if (v.kind === 'listening') void qc.invalidateQueries({ queryKey: ['listening'] });
    },
  });
}

export function usePracticeStats(days = 30) {
  return useQuery({ queryKey: ['practice', 'stats', days], queryFn: () => api<PracticeStats>('/practice/stats', { query: { days } }) });
}

/** Records study time for the dashboard. */
export function useRecordStudy() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: { kind: 'writing' | 'listening' | 'reading' | 'grammar' | 'exercise'; startedAt: string; durationSeconds: number; itemsDone: number }) =>
      api('/me/study-sessions', { method: 'POST', json: body }),
    onSuccess: () => void qc.invalidateQueries({ queryKey: ['dashboard'] }),
  });
}

// ---------------------------------------------------------------- listening

export function useListeningMaterials() {
  return useQuery({
    queryKey: ['listening', 'materials'],
    queryFn: () => api<{ items: ListeningMaterialSummary[] }>('/listening/materials'),
    select: (d) => d.items,
  });
}

export function useListeningMaterial(id: string | undefined) {
  return useQuery({ queryKey: ['listening', 'materials', id], queryFn: () => api<ListeningMaterial>(`/listening/materials/${id}`), enabled: !!id });
}

export function useSaveListeningMaterial() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, ...body }: ListeningMaterialInput & { id?: string }) =>
      id
        ? api<ListeningMaterial>(`/listening/materials/${id}`, { method: 'PATCH', json: body })
        : api<ListeningMaterial>('/listening/materials', { method: 'POST', json: body }),
    onSuccess: () => void qc.invalidateQueries({ queryKey: ['listening'] }),
  });
}

export function useDeleteListeningMaterial() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api(`/listening/materials/${id}`, { method: 'DELETE' }),
    onSuccess: () => void qc.invalidateQueries({ queryKey: ['listening'] }),
  });
}
