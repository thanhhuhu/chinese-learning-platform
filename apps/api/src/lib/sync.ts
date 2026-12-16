import { ratingToNumber, scheduleReview, type OfflineReview, type ReviewSyncResult } from '@clp/shared';
import { unwrap } from './errors';
import { mapFlashcard, mapSrsFields, srsFieldsToRow } from './mappers';

type Row = Record<string, unknown>;
type DbError = { code?: string; message: string; details?: string | null } | null;

export interface RecordReviewOutput {
  logId: string;
  card: Row;
  duplicate?: boolean;
}

/** The two database calls the sync needs; the route passes Supabase, tests pass Postgres directly. */
export interface SyncStore {
  loadCards(ids: string[]): Promise<Row[]>;
  recordReview(args: {
    p_card_id: string;
    p_expected_reps: number;
    p_rating: number;
    p_card: Row;
    p_reviewed_at: string;
    p_duration_ms: number;
    p_client_id: string;
  }): Promise<{ data: RecordReviewOutput | null; error: DbError }>;
}

/**
 * Applies answers given offline. Each answer goes on top of the card's current
 * state on the server, in the order the answers were given, so none is lost even
 * when the card changed meanwhile (for example it was reviewed on another device).
 * Every answer carries a client id, so sending the same batch twice is harmless.
 */
export async function applyOfflineReviews(
  store: SyncStore,
  reviews: (Omit<OfflineReview, 'durationMs'> & { durationMs: number })[],
  opts: { desiredRetention: number; now: Date },
): Promise<ReviewSyncResult['results']> {
  const cards = new Map<string, Row>();
  for (const row of await store.loadCards([...new Set(reviews.map((x) => x.cardId))])) cards.set(row.id as string, row);

  const ordered = [...reviews].sort((a, b) => a.reviewedAt.localeCompare(b.reviewedAt));
  const results: ReviewSyncResult['results'] = [];
  for (const item of ordered) {
    let row = cards.get(item.cardId);
    if (!row) {
      results.push({ clientId: item.clientId, status: 'missing', card: null });
      continue;
    }
    // Two tries: if another request moved the card between our read and our write, read it again.
    for (let attempt = 0; ; attempt++) {
      const lastReview = row.last_review ? new Date(row.last_review as string).getTime() : 0;
      // A device clock ahead of the server is pulled back; an answer older than the
      // card's latest review is applied as if given right after it.
      const at = new Date(Math.max(Math.min(new Date(item.reviewedAt).getTime(), opts.now.getTime()), lastReview));
      const next = scheduleReview(mapSrsFields(row), item.rating, at, { desiredRetention: opts.desiredRetention });
      const { data, error } = await store.recordReview({
        p_card_id: item.cardId,
        p_expected_reps: row.reps as number,
        p_rating: ratingToNumber(item.rating),
        p_card: srsFieldsToRow(next),
        p_reviewed_at: at.toISOString(),
        p_duration_ms: item.durationMs,
        p_client_id: item.clientId,
      });
      if (error?.code === '23505') {
        // The same answer arrived through a parallel request
        results.push({ clientId: item.clientId, status: 'duplicate', card: null });
        break;
      }
      if (error?.code === 'P0002') {
        cards.delete(item.cardId);
        results.push({ clientId: item.clientId, status: 'missing', card: null });
        break;
      }
      if (error?.code === '40001' && attempt === 0) {
        const [fresh] = await store.loadCards([item.cardId]);
        if (!fresh) {
          results.push({ clientId: item.clientId, status: 'missing', card: null });
          break;
        }
        row = fresh;
        continue;
      }
      const out = unwrap({ data, error });
      cards.set(item.cardId, out.card);
      row = out.card;
      results.push({ clientId: item.clientId, status: out.duplicate ? 'duplicate' : 'applied', card: mapFlashcard(out.card, null) });
      break;
    }
  }
  return results;
}
