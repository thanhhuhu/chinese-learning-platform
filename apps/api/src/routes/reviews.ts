import { Router } from 'express';
import { z } from 'zod';
import {
  DEFAULT_DESIRED_RETENTION,
  ratingToNumber,
  offlinePackQuerySchema,
  reviewHistoryQuerySchema,
  reviewInputSchema,
  reviewQueueQuerySchema,
  reviewSessionSchema,
  reviewStatsQuerySchema,
  reviewSyncSchema,
  scheduleReview,
  type Flashcard,
  type OfflinePack,
  type ReviewQueue,
  type ReviewResult,
  type ReviewStats,
  type ReviewSyncResult,
} from '@clp/shared';
import { ctx } from '../middleware/auth';
import { notFound, unwrap } from '../lib/errors';
import { CARD_SELECT, CARD_WORD_SELECT, mapFlashcard, mapReviewLog, mapSrsFields, srsFieldsToRow } from '../lib/mappers';
import type { Db } from '../lib/supabase';
import { applyOfflineReviews, type RecordReviewOutput } from '../lib/sync';

type Row = Record<string, unknown>;

async function settingsFor(db: Db, userId: string) {
  const s = unwrap(
    await db.from('user_settings').select('daily_new_words, daily_review_cards, desired_retention').eq('user_id', userId).maybeSingle(),
  ) as { daily_new_words: number; daily_review_cards: number; desired_retention: number } | null;
  return {
    newPerDay: s?.daily_new_words ?? 10,
    reviewsPerDay: s?.daily_review_cards ?? 30,
    desiredRetention: Number(s?.desired_retention ?? DEFAULT_DESIRED_RETENTION),
  };
}

const STATE_ORDER: Record<string, number> = { learning: 0, relearning: 0, review: 1, new: 2 };

/**
 * Session order: learning cards first (they are short-term), then reviews by
 * due date, with new cards spread among the reviews (one new after every few
 * reviews) so a session does not end on a block of unseen words.
 */
export function orderQueue(cards: Flashcard[]): Flashcard[] {
  const byDue = (a: Flashcard, b: Flashcard) => a.due.localeCompare(b.due);
  const learning = cards.filter((c) => STATE_ORDER[c.state] === 0).sort(byDue);
  const reviews = cards.filter((c) => c.state === 'review').sort(byDue);
  const fresh = cards.filter((c) => c.state === 'new').sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  const mixed: Flashcard[] = [];
  const gap = fresh.length ? Math.max(1, Math.floor(reviews.length / fresh.length)) : 0;
  let r = 0;
  for (const n of fresh) {
    for (let k = 0; k < gap && r < reviews.length; k++) mixed.push(reviews[r++]!);
    mixed.push(n);
  }
  while (r < reviews.length) mixed.push(reviews[r++]!);
  return [...learning, ...mixed];
}

async function buildQueue(db: Db, userId: string, deckId: string | undefined): Promise<ReviewQueue> {
  const settings = await settingsFor(db, userId);
  const queued = unwrap(await db.rpc('review_queue', { p_deck_id: deckId ?? null })) as Row[] | null;
  const ids = (queued ?? []).map((c) => c.id as string);

  // Load the words for the cards (the RPC returns plain card rows)
  const full = new Map<string, Row>();
  for (let i = 0; i < ids.length; i += 100) {
    const rows = unwrap(await db.from('flashcards').select(CARD_SELECT).in('id', ids.slice(i, i + 100))) as Row[];
    for (const row of rows) full.set(row.id as string, row);
  }
  const cards = ids.map((id) => full.get(id)).filter((c): c is Row => !!c).map((c) => mapFlashcard(c));

  const bounds = unwrap(await db.rpc('user_day_bounds').single()) as { day_start: string; day_end: string };
  const today = unwrap(
    await db.from('review_logs').select('state_before').gte('reviewed_at', bounds.day_start).lt('reviewed_at', bounds.day_end),
  ) as { state_before: string }[];

  return {
    cards: orderQueue(cards),
    limits: {
      newPerDay: settings.newPerDay,
      reviewsPerDay: settings.reviewsPerDay,
      newDoneToday: today.filter((l) => l.state_before === 'new').length,
      reviewsDoneToday: today.filter((l) => l.state_before === 'review').length,
    },
    desiredRetention: settings.desiredRetention,
  };
}

export function reviewsRouter() {
  const r = Router();

  // Today's queue, already limited by the daily settings
  r.get('/queue', async (req, res) => {
    const { db, userId } = ctx(req);
    const { deckId } = reviewQueueQuerySchema.parse(req.query);
    res.json(await buildQueue(db, userId, deckId));
  });

  // Everything needed to keep reviewing offline: today's queue for all decks, plus
  // cards already in study that fall due over the next few days.
  r.get('/offline', async (req, res) => {
    const { db, userId } = ctx(req);
    const { days } = offlinePackQuerySchema.parse(req.query);
    const now = new Date();
    const queue = await buildQueue(db, userId, undefined);
    const seen = new Set(queue.cards.map((c) => c.id));
    const until = new Date(now.getTime() + days * 86_400_000).toISOString();
    const upcoming = unwrap(
      await db.from('flashcards').select(CARD_SELECT).eq('suspended', false).neq('state', 'new').lt('due', until).order('due').limit(1500),
    ) as Row[];
    const extra = upcoming.filter((r) => !seen.has(r.id as string)).map((r) => mapFlashcard(r));
    const body: OfflinePack = { ...queue, cards: [...queue.cards, ...extra], createdAt: now.toISOString(), days };
    res.json(body);
  });

  // Answer a card
  r.post('/', async (req, res) => {
    const { db, userId } = ctx(req);
    const input = reviewInputSchema.parse(req.body);
    const row = unwrap(await db.from('flashcards').select('*').eq('id', input.cardId).maybeSingle()) as Row | null;
    if (!row) throw notFound('Card');
    const settings = await settingsFor(db, userId);
    const now = new Date();
    const next = scheduleReview(mapSrsFields(row), input.rating, now, { desiredRetention: settings.desiredRetention });

    const result = unwrap(
      await db.rpc('record_review', {
        p_card_id: input.cardId,
        p_expected_reps: input.expectedReps,
        p_rating: ratingToNumber(input.rating),
        p_card: srsFieldsToRow(next),
        p_reviewed_at: now.toISOString(),
        p_duration_ms: input.durationMs,
        p_client_id: input.clientId ?? null,
      }),
    ) as { logId: string; card: Row };
    const body: ReviewResult = { logId: result.logId, card: mapFlashcard(result.card, null) };
    res.json(body);
  });

  // Answers given offline, sent in one batch when the device is back online.
  // Each answer is applied on top of the card's current state on the server, in the
  // order the answers were given, so nothing is lost even if the card changed meanwhile
  // (for example it was reviewed on another device). Sending a batch twice is harmless.
  r.post('/sync', async (req, res) => {
    const { db, userId } = ctx(req);
    const input = reviewSyncSchema.parse(req.body);
    const settings = await settingsFor(db, userId);
    const results = await applyOfflineReviews(
      {
        loadCards: async (ids) => {
          const out: Row[] = [];
          for (let i = 0; i < ids.length; i += 100) {
            out.push(...((unwrap(await db.from('flashcards').select('*').in('id', ids.slice(i, i + 100))) as Row[]) ?? []));
          }
          return out;
        },
        recordReview: async (args) => {
          const { data, error } = await db.rpc('record_review', args);
          return { data: data as RecordReviewOutput | null, error };
        },
      },
      input.reviews,
      { desiredRetention: settings.desiredRetention, now: new Date() },
    );

    if (input.sessions.length) {
      unwrap(
        await db.from('study_sessions').upsert(
          input.sessions.map((x) => ({
            user_id: userId,
            client_id: x.clientId,
            kind: 'review',
            started_at: x.startedAt,
            ended_at: new Date(new Date(x.startedAt).getTime() + x.durationSeconds * 1000).toISOString(),
            duration_seconds: x.durationSeconds,
            items_done: x.itemsDone,
          })),
          { onConflict: 'user_id,client_id', ignoreDuplicates: true },
        ),
      );
    }

    const body: ReviewSyncResult = { results, sessions: input.sessions.length };
    res.json(body);
  });

  // Undo the latest answer on a card
  r.post('/:id/undo', async (req, res) => {
    const { db } = ctx(req);
    const { id } = z.object({ id: z.uuid() }).parse(req.params);
    const card = unwrap(await db.rpc('undo_review', { p_log_id: id })) as Row;
    res.json(mapFlashcard(card, null));
  });

  // Record a finished study session (feeds study time and the streak)
  r.post('/session', async (req, res) => {
    const { db, userId } = ctx(req);
    const input = reviewSessionSchema.parse(req.body);
    unwrap(
      await db.from('study_sessions').insert({
        user_id: userId,
        kind: 'review',
        started_at: input.startedAt,
        ended_at: new Date().toISOString(),
        duration_seconds: input.durationSeconds,
        items_done: input.itemsDone,
      }),
    );
    res.status(204).end();
  });

  // Review history, newest first
  r.get('/history', async (req, res) => {
    const { db } = ctx(req);
    const q = reviewHistoryQuerySchema.parse(req.query);
    let query = db
      .from('review_logs')
      .select(`id, card_id, deck_id, rating, state_before, scheduled_days, stability, difficulty, reviewed_at, duration_ms, flashcards(direction, front, ${CARD_WORD_SELECT})`, { count: 'exact' });
    if (q.deckId) query = query.eq('deck_id', q.deckId);
    if (q.cardId) query = query.eq('card_id', q.cardId);
    const from = (q.page - 1) * q.pageSize;
    const { data, error, count } = await query.order('reviewed_at', { ascending: false }).range(from, from + q.pageSize - 1);
    if (error) unwrap({ data, error });
    res.json({ items: ((data ?? []) as Row[]).map(mapReviewLog), page: q.page, pageSize: q.pageSize, total: count ?? 0 });
  });

  r.get('/stats', async (req, res) => {
    const { db } = ctx(req);
    const q = reviewStatsQuerySchema.parse(req.query);
    const stats = unwrap(await db.rpc('review_stats', { p_days: q.days, p_deck_id: q.deckId ?? null })) as ReviewStats;
    res.json(stats);
  });

  return r;
}
