import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Flashcard, OfflinePack } from '@clp/shared';

const USER = 'user-1';
const apiMock = vi.fn();

vi.mock('@/lib/supabase', () => ({
  supabase: { auth: { getSession: async () => ({ data: { session: { user: { id: USER } } } }), onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }) } },
}));
vi.mock('@/lib/api', async () => {
  class ApiRequestError extends Error {
    constructor(public status: number, public code: string, message: string) {
      super(message);
    }
  }
  return { api: (...args: unknown[]) => apiMock(...args), ApiRequestError };
});
vi.mock('@/lib/query', () => ({ queryClient: { invalidateQueries: vi.fn() } }));

const { queueReview, queueSession, syncNow, offlineQueue, useOffline, newClientId } = await import('./sync');
const store = await import('./store');

function card(id: string, patch: Partial<Flashcard> = {}): Flashcard {
  return {
    id, deckId: 'deck-1', vocabularyId: null, direction: 'custom', front: 'a', back: 'b', suspended: false,
    state: 'review', due: new Date(Date.now() - 60_000).toISOString(), stability: 3, difficulty: 5, elapsedDays: 3, scheduledDays: 3,
    learningSteps: 0, reps: 2, lapses: 0, lastReview: new Date(Date.now() - 3 * 86_400_000).toISOString(),
    correctCount: 2, incorrectCount: 0, createdAt: new Date().toISOString(), word: null, ...patch,
  } as Flashcard;
}

beforeEach(async () => {
  apiMock.mockReset();
  for (const item of await store.listOutbox(USER)) await store.removeFromOutbox([item.clientId]);
});

describe('offline outbox', () => {
  it('keeps answers on the device until the server confirms them', async () => {
    const ids = [newClientId(), newClientId()];
    await queueReview({ clientId: ids[0]!, cardId: 'c1', rating: 'good', durationMs: 3000, reviewedAt: '2026-12-10T08:00:00.000Z' });
    await queueReview({ clientId: ids[1]!, cardId: 'c2', rating: 'again', durationMs: 3000, reviewedAt: '2026-12-10T08:01:00.000Z' });
    await queueSession({ startedAt: '2026-12-10T07:59:00.000Z', durationSeconds: 120, itemsDone: 2 });
    expect(await store.countOutbox(USER)).toBe(3);

    // No connection: nothing is lost
    apiMock.mockRejectedValueOnce(new TypeError('Failed to fetch'));
    await syncNow();
    expect(await store.countOutbox(USER)).toBe(3);
    expect(useOffline.getState().lastError).toBe('offline');

    // Back online: the server confirms both answers and the session
    apiMock.mockImplementationOnce(async (_path: string, init: { json: { reviews: { clientId: string }[]; sessions: unknown[] } }) => {
      expect(init.json.reviews.map((r) => r.clientId)).toEqual(ids);
      expect(init.json.sessions).toHaveLength(1);
      return { results: ids.map((clientId) => ({ clientId, status: 'applied', card: null })), sessions: 1 };
    });
    await syncNow();
    expect(await store.countOutbox(USER)).toBe(0);
    expect(useOffline.getState().pending).toBe(0);
  });

  it('keeps an answer the server did not report back', async () => {
    const [a, b] = [newClientId(), newClientId()];
    await queueReview({ clientId: a, cardId: 'c1', rating: 'good', durationMs: 0, reviewedAt: '2026-12-10T08:00:00.000Z' });
    await queueReview({ clientId: b, cardId: 'c2', rating: 'good', durationMs: 0, reviewedAt: '2026-12-10T08:00:01.000Z' });
    apiMock.mockResolvedValueOnce({ results: [{ clientId: a, status: 'duplicate', card: null }], sessions: 0 });
    await syncNow();
    expect((await store.listOutbox(USER)).map((x) => x.clientId)).toEqual([b]);
  });

  it('undo takes an unsent answer back', async () => {
    const id = newClientId();
    await queueReview({ clientId: id, cardId: 'c1', rating: 'easy', durationMs: 0, reviewedAt: '2026-12-10T08:00:00.000Z' });
    expect(await store.takeBackFromOutbox(id)).toBe(true);
    expect(await store.takeBackFromOutbox(id)).toBe(false);
  });
});

describe('offline pack', () => {
  it('serves due cards for a deck and keeps answered cards in step', async () => {
    const pack: OfflinePack = {
      cards: [
        card('due'),
        card('later', { due: new Date(Date.now() + 2 * 86_400_000).toISOString() }),
        card('learning', { state: 'learning', due: new Date(Date.now() + 5 * 60_000).toISOString() }),
        card('new', { state: 'new', reps: 0, lastReview: null }),
        card('other-deck', { deckId: 'deck-2' }),
      ],
      limits: { newPerDay: 10, reviewsPerDay: 30, newDoneToday: 0, reviewsDoneToday: 0 },
      desiredRetention: 0.9,
      createdAt: new Date().toISOString(),
      days: 7,
    };
    await store.savePack(USER, pack);
    const q = await offlineQueue('deck-1');
    expect(q!.cards.map((c) => c.id)).toEqual(['learning', 'due', 'new']);

    await store.updatePackCard(USER, card('due', { due: new Date(Date.now() + 5 * 86_400_000).toISOString(), reps: 3 }));
    const after = await offlineQueue('deck-1');
    expect(after!.cards.map((c) => c.id)).toEqual(['learning', 'new']);
    expect((await offlineQueue(undefined))!.cards.map((c) => c.id)).toContain('other-deck');
  });
});
