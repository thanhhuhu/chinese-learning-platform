/**
 * Offline review: keeps a pack of cards on the device, queues answers given
 * without a connection, and sends them when the connection comes back.
 */
import { create } from 'zustand';
import type { Flashcard, OfflinePack, ReviewSyncInput, ReviewSyncResult } from '@clp/shared';
import { api, ApiRequestError } from '@/lib/api';
import { supabase } from '@/lib/supabase';
import { queryClient } from '@/lib/query';
import {
  addToOutbox, clearPacks, countOutbox, getPack, listOutbox, onOfflineChange, removeFromOutbox, savePack, updatePackCard,
  type OutboxReview, type OutboxSession,
} from './store';

/** How far ahead the downloaded pack reaches, in days. */
export const PACK_DAYS = 7;
/** Re-download the pack when the saved one is older than this. */
const PACK_MAX_AGE_MS = 30 * 60_000;
const BATCH = 200;

interface OfflineState {
  online: boolean;
  pending: number;
  syncing: boolean;
  lastSyncAt: string | null;
  lastError: string | null;
  packSavedAt: string | null;
  packCards: number;
}

export const useOffline = create<OfflineState>(() => ({
  online: typeof navigator === 'undefined' ? true : navigator.onLine,
  pending: 0,
  syncing: false,
  lastSyncAt: (() => {
    try {
      return localStorage.getItem('clp-last-sync');
    } catch {
      return null;
    }
  })(),
  lastError: null,
  packSavedAt: null,
  packCards: 0,
}));

/** True when a request failed because there is no connection, not because the server said no. */
export function isNetworkError(e: unknown) {
  if (e instanceof ApiRequestError) return false;
  return e instanceof TypeError || (typeof navigator !== 'undefined' && !navigator.onLine);
}

export function newClientId() {
  return crypto.randomUUID();
}

async function currentUserId() {
  const { data } = await supabase.auth.getSession();
  return data.session?.user.id ?? null;
}

async function refreshCounts() {
  const userId = await currentUserId();
  if (!userId) return useOffline.setState({ pending: 0, packSavedAt: null, packCards: 0 });
  const [items, pack] = await Promise.all([listOutbox(userId), getPack(userId)]);
  // Counted for the learner: answers only (finished sessions travel with them)
  const pending = items.filter((x) => x.kind === 'review').length;
  useOffline.setState({ pending, packSavedAt: pack?.savedAt ?? null, packCards: pack?.cards.length ?? 0 });
}

// ---------------------------------------------------------------- answering offline

export async function queueReview(item: Omit<OutboxReview, 'kind' | 'userId'>) {
  const userId = await currentUserId();
  if (!userId) throw new Error('not signed in');
  await addToOutbox({ kind: 'review', userId, ...item });
}

export async function queueSession(item: Omit<OutboxSession, 'kind' | 'userId' | 'clientId'>) {
  const userId = await currentUserId();
  if (!userId) return;
  await addToOutbox({ kind: 'session', userId, clientId: newClientId(), ...item });
}

/** Keeps the downloaded copy of a card in step after an answer. */
export async function rememberCard(card: Flashcard) {
  const userId = await currentUserId();
  if (userId) await updatePackCard(userId, card);
}

/** Cards from the downloaded pack that are due now, for a deck or for all decks. */
export async function offlineQueue(deckId: string | undefined, now = Date.now(), learnAheadMs = 20 * 60_000) {
  const userId = await currentUserId();
  const pack = userId ? await getPack(userId) : undefined;
  if (!pack) return null;
  const cards = pack.cards
    .filter((c) => !deckId || c.deckId === deckId)
    .filter((c) => !c.suspended && (c.state === 'new' || new Date(c.due).getTime() <= now + learnAheadMs));
  const short = cards.filter((c) => c.state === 'learning' || c.state === 'relearning').sort((a, b) => a.due.localeCompare(b.due));
  const rest = cards.filter((c) => c.state === 'new' || c.state === 'review');
  return { ...pack, cards: [...short, ...rest] };
}

// ---------------------------------------------------------------- sending

let running: Promise<void> | null = null;

/** Sends everything waiting in the outbox. Safe to call often; runs one at a time. */
export function syncNow(): Promise<void> {
  running ??= doSync().finally(() => {
    running = null;
  });
  return running;
}

async function doSync() {
  const userId = await currentUserId();
  if (!userId) return;
  const items = await listOutbox(userId);
  if (!items.length) {
    await refreshCounts();
    return;
  }
  useOffline.setState({ syncing: true, lastError: null });
  try {
    let sentAny = false;
    for (let i = 0; i < items.length; i += BATCH) {
      const chunk = items.slice(i, i + BATCH);
      const reviews = chunk.filter((x): x is OutboxReview => x.kind === 'review');
      const sessions = chunk.filter((x): x is OutboxSession => x.kind === 'session');
      const body: ReviewSyncInput = {
        reviews: reviews.map(({ clientId, cardId, rating, durationMs, reviewedAt }) => ({ clientId, cardId, rating, durationMs, reviewedAt })),
        sessions: sessions.map(({ clientId, startedAt, durationSeconds, itemsDone }) => ({ clientId, startedAt, durationSeconds, itemsDone })),
      };
      const res = await api<ReviewSyncResult>('/reviews/sync', { method: 'POST', json: body });
      // Only what the server confirmed leaves the device
      const confirmed = new Set(res.results.map((r) => r.clientId));
      await removeFromOutbox([...reviews.filter((r) => confirmed.has(r.clientId)).map((r) => r.clientId), ...sessions.map((s) => s.clientId)]);
      for (const r of res.results) if (r.card) await updatePackCard(userId, r.card);
      sentAny = true;
    }
    const at = new Date().toISOString();
    useOffline.setState({ lastSyncAt: at });
    try {
      localStorage.setItem('clp-last-sync', at);
    } catch {
      /* private mode */
    }
    if (sentAny) {
      void queryClient.invalidateQueries({ queryKey: ['flashcards'] });
      void queryClient.invalidateQueries({ queryKey: ['reviews'] });
      void queryClient.invalidateQueries({ queryKey: ['dashboard'] });
      void queryClient.invalidateQueries({ queryKey: ['vocabulary'] });
    }
  } catch (e) {
    useOffline.setState({ lastError: isNetworkError(e) ? 'offline' : e instanceof Error ? e.message : String(e) });
  } finally {
    useOffline.setState({ syncing: false });
    await refreshCounts();
  }
}

/** Downloads (or refreshes) the cards kept on the device for offline review. */
export async function downloadPack({ force = false } = {}) {
  const userId = await currentUserId();
  if (!userId) return;
  if (!force) {
    const pack = await getPack(userId);
    if (pack && Date.now() - new Date(pack.savedAt).getTime() < PACK_MAX_AGE_MS) return;
  }
  // Send queued answers first so the pack reflects them
  await syncNow();
  if ((await countOutbox(userId)) > 0) return;
  const pack = await api<OfflinePack>('/reviews/offline', { query: { days: PACK_DAYS } });
  await savePack(userId, pack);
  await refreshCounts();
}

// ---------------------------------------------------------------- lifecycle

let started = false;

/** Starts background syncing. Called once when the app loads. */
export function startOfflineSync() {
  if (started || typeof window === 'undefined') return;
  started = true;
  onOfflineChange(() => void refreshCounts());

  const goOnline = () => {
    useOffline.setState({ online: true });
    void syncNow().then(() => downloadPack().catch(() => undefined));
  };
  window.addEventListener('online', goOnline);
  window.addEventListener('offline', () => useOffline.setState({ online: false }));
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && navigator.onLine) goOnline();
  });
  window.setInterval(() => {
    if (navigator.onLine && useOffline.getState().pending > 0) void syncNow();
  }, 60_000);

  supabase.auth.onAuthStateChange((event, session) => {
    if (event === 'SIGNED_OUT') {
      // Downloaded cards are private: remove them. Unsent answers stay until that user signs in again.
      void clearPacks();
      if (typeof caches !== 'undefined') void caches.delete('clp-api').catch(() => undefined);
      useOffline.setState({ pending: 0, packSavedAt: null, packCards: 0 });
    } else if (session && (event === 'SIGNED_IN' || event === 'INITIAL_SESSION')) {
      void clearPacks(session.user.id);
      if (navigator.onLine) goOnline();
      else void refreshCounts();
    }
  });
}
