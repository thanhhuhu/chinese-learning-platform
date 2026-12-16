/**
 * Device storage for offline study (IndexedDB).
 *
 * - "packs": the cards downloaded for offline review, one pack per user.
 * - "outbox": answers and study sessions made offline, waiting to be sent.
 *   Items are only removed after the server confirms them, so closing the tab,
 *   losing power or signing out never drops an answer.
 */
import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import type { Flashcard, OfflinePack, ReviewRating } from '@clp/shared';

export interface OutboxReview {
  kind: 'review';
  clientId: string;
  userId: string;
  cardId: string;
  rating: ReviewRating;
  durationMs: number;
  reviewedAt: string;
}

export interface OutboxSession {
  kind: 'session';
  clientId: string;
  userId: string;
  startedAt: string;
  durationSeconds: number;
  itemsDone: number;
}

export type OutboxItem = OutboxReview | OutboxSession;

export interface StoredPack extends OfflinePack {
  userId: string;
  /** When the device saved it. */
  savedAt: string;
}

interface OfflineDb extends DBSchema {
  packs: { key: string; value: StoredPack };
  outbox: { key: string; value: OutboxItem & { seq: number }; indexes: { byUser: string } };
}

let dbPromise: Promise<IDBPDatabase<OfflineDb>> | null = null;

function db() {
  dbPromise ??= openDB<OfflineDb>('clp-offline', 1, {
    upgrade(d) {
      d.createObjectStore('packs', { keyPath: 'userId' });
      const out = d.createObjectStore('outbox', { keyPath: 'clientId' });
      out.createIndex('byUser', 'userId');
    },
  });
  return dbPromise;
}

/** For tests: forget the open connection. */
export function resetOfflineDbForTests() {
  dbPromise = null;
}

// ---------------------------------------------------------------- change notifications

const listeners = new Set<() => void>();
export function onOfflineChange(fn: () => void) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}
function changed() {
  for (const fn of listeners) fn();
}

// ---------------------------------------------------------------- outbox

let seq = 0;

export async function addToOutbox(item: OutboxItem) {
  await (await db()).put('outbox', { ...item, seq: Date.now() * 1000 + (seq++ % 1000) });
  changed();
}

/** Everything waiting to be sent for a user, oldest first. */
export async function listOutbox(userId: string): Promise<OutboxItem[]> {
  const rows = await (await db()).getAllFromIndex('outbox', 'byUser', userId);
  return rows.sort((a, b) => a.seq - b.seq).map(({ seq: _seq, ...item }) => item as OutboxItem);
}

export async function countOutbox(userId: string) {
  return (await db()).countFromIndex('outbox', 'byUser', userId);
}

export async function removeFromOutbox(clientIds: string[]) {
  if (!clientIds.length) return;
  const tx = (await db()).transaction('outbox', 'readwrite');
  await Promise.all([...clientIds.map((id) => tx.store.delete(id)), tx.done]);
  changed();
}

/** Takes one answer back out of the queue (undo before it was sent). True if it was still there. */
export async function takeBackFromOutbox(clientId: string) {
  const d = await db();
  const tx = d.transaction('outbox', 'readwrite');
  const found = await tx.store.get(clientId);
  if (found) await tx.store.delete(clientId);
  await tx.done;
  if (found) changed();
  return !!found;
}

// ---------------------------------------------------------------- packs

export async function savePack(userId: string, pack: OfflinePack) {
  await (await db()).put('packs', { ...pack, userId, savedAt: new Date().toISOString() });
  changed();
}

export async function getPack(userId: string): Promise<StoredPack | undefined> {
  return (await db()).get('packs', userId);
}

/** Keeps the saved copy of a card in step with an answer, so a reload shows the right state. */
export async function updatePackCard(userId: string, card: Flashcard) {
  const d = await db();
  const tx = d.transaction('packs', 'readwrite');
  const pack = await tx.store.get(userId);
  if (pack) {
    const i = pack.cards.findIndex((c) => c.id === card.id);
    if (i >= 0) {
      pack.cards[i] = { ...card, word: card.word ?? pack.cards[i]!.word };
      await tx.store.put(pack);
    }
  }
  await tx.done;
}

/** Removes downloaded cards (not unsent answers) for everyone but the given user. */
export async function clearPacks(exceptUserId?: string) {
  const d = await db();
  const keys = await d.getAllKeys('packs');
  for (const k of keys) if (k !== exceptUserId) await d.delete('packs', k);
  changed();
}
