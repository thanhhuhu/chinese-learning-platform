import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { Collection, DashboardStats, Paginated, Tag, Vocabulary, VocabularyInput, VocabularyQuery, VocabularyUpdate } from '@clp/shared';
import { api } from '@/lib/api';

export type VocabularyFilters = Partial<VocabularyQuery>;

export function useVocabularyList(filters: VocabularyFilters, options: { enabled?: boolean } = {}) {
  return useQuery({
    enabled: options.enabled ?? true,
    queryKey: ['vocabulary', 'list', filters],
    queryFn: () => api<Paginated<Vocabulary>>('/vocabulary', { query: filters as Record<string, string | number | boolean | undefined> }),
    placeholderData: keepPreviousData,
  });
}

export function useVocabulary(id: string | undefined) {
  return useQuery({ queryKey: ['vocabulary', 'item', id], queryFn: () => api<Vocabulary>(`/vocabulary/${id}`), enabled: !!id });
}

function useInvalidateVocabulary() {
  const qc = useQueryClient();
  return () => {
    void qc.invalidateQueries({ queryKey: ['vocabulary'] });
    void qc.invalidateQueries({ queryKey: ['dashboard'] });
    void qc.invalidateQueries({ queryKey: ['collections'] });
  };
}

export function useCreateVocabulary() {
  const invalidate = useInvalidateVocabulary();
  return useMutation({ mutationFn: (input: Partial<VocabularyInput>) => api<Vocabulary>('/vocabulary', { method: 'POST', json: input }), onSuccess: invalidate });
}

export function useUpdateVocabulary(id: string) {
  const invalidate = useInvalidateVocabulary();
  return useMutation({ mutationFn: (input: VocabularyUpdate) => api<Vocabulary>(`/vocabulary/${id}`, { method: 'PATCH', json: input }), onSuccess: invalidate });
}

export function useToggleFavorite() {
  const invalidate = useInvalidateVocabulary();
  return useMutation({
    mutationFn: ({ id, isFavorite }: { id: string; isFavorite: boolean }) => api(`/vocabulary/${id}`, { method: 'PATCH', json: { isFavorite } }),
    onSuccess: invalidate,
  });
}

export function useDeleteVocabulary() {
  const invalidate = useInvalidateVocabulary();
  return useMutation({
    mutationFn: (ids: string[]) =>
      ids.length === 1 ? api(`/vocabulary/${ids[0]}`, { method: 'DELETE' }) : api('/vocabulary/bulk-delete', { method: 'POST', json: { ids } }),
    onSuccess: invalidate,
  });
}

export function useImportVocabulary() {
  const invalidate = useInvalidateVocabulary();
  return useMutation({
    mutationFn: (body: { items: Partial<VocabularyInput>[]; collectionId?: string }) =>
      api<{ received: number; imported: number; skipped: number }>('/vocabulary/bulk', { method: 'POST', json: body }),
    onSuccess: invalidate,
  });
}

export function useDashboard() {
  return useQuery({ queryKey: ['dashboard'], queryFn: () => api<DashboardStats>('/me/dashboard') });
}

// Collections and tags
export function useCollections() {
  return useQuery({ queryKey: ['collections'], queryFn: () => api<{ items: Collection[] }>('/collections'), select: (d) => d.items });
}

export function useCollection(id: string | undefined) {
  return useQuery({ queryKey: ['collections', id], queryFn: () => api<Collection>(`/collections/${id}`), enabled: !!id });
}

export function useSaveCollection() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, ...body }: { id?: string; name: string; description?: string }) =>
      id ? api<Collection>(`/collections/${id}`, { method: 'PATCH', json: body }) : api<Collection>('/collections', { method: 'POST', json: body }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['collections'] }),
  });
}

export function useDeleteCollection() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api(`/collections/${id}`, { method: 'DELETE' }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['collections'] }),
  });
}

export function useAddToCollection() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ collectionId, vocabularyIds }: { collectionId: string; vocabularyIds: string[] }) =>
      api(`/collections/${collectionId}/items`, { method: 'POST', json: { vocabularyIds } }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['collections'] });
      void qc.invalidateQueries({ queryKey: ['vocabulary'] });
    },
  });
}

export function useRemoveFromCollection() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ collectionId, vocabularyIds }: { collectionId: string; vocabularyIds: string[] }) =>
      api(`/collections/${collectionId}/items`, { method: 'DELETE', json: { vocabularyIds } }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['collections'] });
      void qc.invalidateQueries({ queryKey: ['vocabulary'] });
    },
  });
}

export function useTags() {
  return useQuery({ queryKey: ['tags'], queryFn: () => api<{ items: Tag[] }>('/tags'), select: (d) => d.items });
}

export function useCreateTag() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: { name: string; color?: string }) => api<Tag>('/tags', { method: 'POST', json: body }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['tags'] }),
  });
}

export function useDeleteTag() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api(`/tags/${id}`, { method: 'DELETE' }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['tags'] });
      void qc.invalidateQueries({ queryKey: ['vocabulary'] });
    },
  });
}
