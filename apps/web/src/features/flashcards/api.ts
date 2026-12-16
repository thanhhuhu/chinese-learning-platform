import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type {
  CardDirection,
  CardQuery,
  Deck,
  Flashcard,
  GenerateCardsResult,
  Paginated,
  ReviewLogEntry,
  ReviewQueue,
  ReviewRating,
  ReviewResult,
  ReviewStats,
} from '@clp/shared';
import { api } from '@/lib/api';

type Query = Record<string, string | number | boolean | undefined>;

function useInvalidateFlashcards() {
  const qc = useQueryClient();
  return () => {
    void qc.invalidateQueries({ queryKey: ['flashcards'] });
    void qc.invalidateQueries({ queryKey: ['reviews'] });
    void qc.invalidateQueries({ queryKey: ['dashboard'] });
    void qc.invalidateQueries({ queryKey: ['vocabulary'] });
  };
}

export function useDecks() {
  return useQuery({ queryKey: ['flashcards', 'decks'], queryFn: () => api<{ items: Deck[] }>('/flashcards/decks'), select: (d) => d.items });
}

export function useDeck(id: string | undefined) {
  return useQuery({ queryKey: ['flashcards', 'decks', id], queryFn: () => api<Deck>(`/flashcards/decks/${id}`), enabled: !!id });
}

export function useSaveDeck() {
  const invalidate = useInvalidateFlashcards();
  return useMutation({
    mutationFn: ({ id, ...body }: { id?: string; name?: string; description?: string; directions?: CardDirection[]; sourceCollectionId?: string | null }) =>
      id
        ? api<Deck>(`/flashcards/decks/${id}`, { method: 'PATCH', json: body }).then((deck) => ({ deck, generated: null }))
        : api<{ deck: Deck; generated: GenerateCardsResult | null }>('/flashcards/decks', { method: 'POST', json: body }),
    onSuccess: invalidate,
  });
}

export function useDeleteDeck() {
  const invalidate = useInvalidateFlashcards();
  return useMutation({ mutationFn: (id: string) => api(`/flashcards/decks/${id}`, { method: 'DELETE' }), onSuccess: invalidate });
}

export function useDeckCards(deckId: string | undefined, query: Partial<CardQuery>) {
  return useQuery({
    queryKey: ['flashcards', 'cards', deckId, query],
    queryFn: () => api<Paginated<Flashcard>>(`/flashcards/decks/${deckId}/cards`, { query: query as Query }),
    enabled: !!deckId,
    placeholderData: keepPreviousData,
  });
}

export function useAddWordCards(deckId: string) {
  const invalidate = useInvalidateFlashcards();
  return useMutation({
    mutationFn: (body: { vocabularyIds: string[]; directions?: CardDirection[] }) =>
      api<GenerateCardsResult>(`/flashcards/decks/${deckId}/cards`, { method: 'POST', json: body }),
    onSuccess: invalidate,
  });
}

export function useAddCustomCard(deckId: string) {
  const invalidate = useInvalidateFlashcards();
  return useMutation({
    mutationFn: (body: { front: string; back: string }) => api<Flashcard>(`/flashcards/decks/${deckId}/custom-cards`, { method: 'POST', json: body }),
    onSuccess: invalidate,
  });
}

export function useGenerateCards(deckId: string) {
  const invalidate = useInvalidateFlashcards();
  return useMutation({
    mutationFn: (body: { collectionId?: string; directions?: CardDirection[] }) =>
      api<GenerateCardsResult>(`/flashcards/decks/${deckId}/generate`, { method: 'POST', json: body }),
    onSuccess: invalidate,
  });
}

export function useUpdateCard() {
  const invalidate = useInvalidateFlashcards();
  return useMutation({
    mutationFn: ({ id, ...body }: { id: string; suspended?: boolean; front?: string; back?: string; reset?: true }) =>
      api<Flashcard>(`/flashcards/cards/${id}`, { method: 'PATCH', json: body }),
    onSuccess: invalidate,
  });
}

export function useDeleteCards() {
  const invalidate = useInvalidateFlashcards();
  return useMutation({
    mutationFn: (ids: string[]) =>
      ids.length === 1 ? api(`/flashcards/cards/${ids[0]}`, { method: 'DELETE' }) : api('/flashcards/cards/bulk-delete', { method: 'POST', json: { ids } }),
    onSuccess: invalidate,
  });
}

// ---------------------------------------------------------------- reviews

/** Loaded once per session; the session keeps its own queue afterwards. */
export function useReviewQueue(deckId: string | undefined) {
  return useQuery({
    queryKey: ['reviews', 'queue', deckId ?? 'all'],
    queryFn: () => api<ReviewQueue>('/reviews/queue', { query: { deckId } }),
    staleTime: Infinity,
    refetchOnWindowFocus: false,
  });
}

export function submitReview(body: { cardId: string; rating: ReviewRating; durationMs: number; expectedReps: number; clientId?: string }) {
  return api<ReviewResult>('/reviews', { method: 'POST', json: body });
}

export function undoReview(logId: string) {
  return api<Flashcard>(`/reviews/${logId}/undo`, { method: 'POST' });
}

export function fetchReviewQueue(deckId: string | undefined) {
  return api<ReviewQueue>('/reviews/queue', { query: { deckId } });
}

export function useRecordSession() {
  const invalidate = useInvalidateFlashcards();
  return useMutation({
    mutationFn: (body: { startedAt: string; durationSeconds: number; itemsDone: number }) => api('/reviews/session', { method: 'POST', json: body }),
    onSuccess: invalidate,
  });
}

export function useReviewHistory(query: { deckId?: string; cardId?: string; page: number; pageSize: number }, enabled = true) {
  return useQuery({
    queryKey: ['reviews', 'history', query],
    queryFn: () => api<Paginated<ReviewLogEntry>>('/reviews/history', { query }),
    placeholderData: keepPreviousData,
    enabled,
  });
}

export function useReviewStats(days: number, deckId?: string) {
  return useQuery({ queryKey: ['reviews', 'stats', days, deckId], queryFn: () => api<ReviewStats>('/reviews/stats', { query: { days, deckId } }) });
}
