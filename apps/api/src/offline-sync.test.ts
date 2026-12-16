/**
 * Phase 6 acceptance check: "reviews done offline sync without loss".
 * Runs the real migrations in an in-memory Postgres (PGlite). A learner goes
 * offline for three days and keeps reviewing on the device (scheduled locally
 * with the same FSRS code the web app uses), while a second device answers some
 * of the same cards online and one card is deleted. Then the device syncs, and
 * the response is "lost" so the same batch is sent again.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { PGlite } from '@electric-sql/pglite';
import { pg_trgm } from '@electric-sql/pglite/contrib/pg_trgm';
import { newCardFields, ratingToNumber, scheduleReview, type Flashcard, type ReviewRating } from '@clp/shared';
import { mapFlashcard, srsFieldsToRow } from './lib/mappers';
import { applyOfflineReviews, type SyncStore } from './lib/sync';

const SUPABASE = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', 'supabase');
const USER = '00000000-0000-0000-0000-00000000c0de';
const WORDS = 20;
const START = Date.UTC(2026, 11, 1, 2, 0, 0);
const DAY_MS = 86_400_000;

type Row = Record<string, unknown>;
let db: PGlite;

async function q<T = Row>(sql: string, params: unknown[] = []): Promise<T[]> {
  return (await db.query<T>(sql, params)).rows;
}

const store: SyncStore = {
  loadCards: (ids) => q('select * from public.flashcards where id = any($1::uuid[])', [ids]),
  async recordReview(a) {
    try {
      const [row] = await q<{ r: Row }>('select public.record_review($1, $2, $3, $4::jsonb, $5, $6, $7) as r', [
        a.p_card_id, a.p_expected_reps, a.p_rating, JSON.stringify(a.p_card), a.p_reviewed_at, a.p_duration_ms, a.p_client_id,
      ]);
      return { data: row!.r as never, error: null };
    } catch (e) {
      const err = e as { code?: string; message: string };
      return { data: null, error: { code: err.code, message: err.message } };
    }
  },
};

const outbox: { clientId: string; cardId: string; rating: ReviewRating; durationMs: number; reviewedAt: string }[] = [];
let deletedCard = '';
let otherDeviceAnswers = 0;
const otherDeviceCards = new Set<string>();
let first: Awaited<ReturnType<typeof applyOfflineReviews>>;
let second: Awaited<ReturnType<typeof applyOfflineReviews>>;

beforeAll(async () => {
  const read = (p: string) => readFileSync(p, 'utf8').replace(/^\\.*$/gm, '');
  db = new PGlite({ extensions: { pg_trgm } });
  await db.exec(read(join(SUPABASE, 'tests/local/shim.sql')));
  for (const f of readdirSync(join(SUPABASE, 'migrations')).filter((f) => f.endsWith('.sql')).sort()) {
    await db.exec(read(join(SUPABASE, 'migrations', f)));
  }
  await q(`insert into auth.users (id, email) values ($1, 'offline@example.test')`, [USER]);
  await db.exec(`set role authenticated; select set_config('request.jwt.claim.sub', '${USER}', false);`);
  const deck = (await q<{ id: string }>(`insert into public.flashcard_decks (name, directions) values ('Offline', '{hanzi_pinyin}') returning id`))[0]!.id;
  for (let i = 0; i < WORDS; i++) {
    const v = (await q<{ id: string }>(`insert into public.vocabulary (simplified, traditional, pinyin) values ($1, $1, $2) returning id`, [`字${i}`, `zi${i}`]))[0]!.id;
    const f = srsFieldsToRow(newCardFields(new Date(START - DAY_MS)));
    await q(
      `insert into public.flashcards (deck_id, vocabulary_id, direction, state, due, stability, difficulty, elapsed_days, scheduled_days, learning_steps, reps, lapses)
       values ($1, $2, 'hanzi_pinyin', $3, $4, $5, $6, $7, $8, $9, $10, $11)`,
      [deck, v, f.state, f.due, f.stability, f.difficulty, f.elapsed_days, f.scheduled_days, f.learning_steps, f.reps, f.lapses],
    );
  }

  // The device downloads the cards, then loses its connection for three days.
  const local = new Map<string, Flashcard>((await q('select * from public.flashcards')).map((r) => [r.id as string, mapFlashcard(r, null)]));
  const ratings: ReviewRating[] = ['good', 'again', 'good', 'hard', 'easy', 'good'];
  let k = 0;
  for (let day = 0; day < 3; day++) {
    let now = START + day * DAY_MS;
    // Answer every card due today, twice round so learning steps come back
    for (let round = 0; round < 3; round++) {
      for (const card of [...local.values()].filter((c) => new Date(c.due).getTime() <= now + 20 * 60_000)) {
        const rating = ratings[k++ % ratings.length]!;
        const at = new Date(Math.max(now, new Date(card.due).getTime()));
        outbox.push({ clientId: randomUUID(), cardId: card.id, rating, durationMs: 6000, reviewedAt: at.toISOString() });
        local.set(card.id, { ...card, ...scheduleReview(card, rating, at) });
        now = at.getTime() + 6000;
      }
    }

    // Day 1: the learner also answers three cards on another device, online.
    if (day === 1) {
      for (const row of (await q('select * from public.flashcards order by id limit 3'))) {
        const card = mapFlashcard(row, null);
        const at = new Date(START + DAY_MS + 3 * 3_600_000);
        const next = scheduleReview(card, 'good', at);
        await q('select public.record_review($1, $2, $3, $4::jsonb, $5, $6)', [card.id, card.reps, ratingToNumber('good'), JSON.stringify(srsFieldsToRow(next)), at.toISOString(), 5000]);
        otherDeviceAnswers++;
        otherDeviceCards.add(card.id);
      }
    }
  }
  // Day 2: a word is deleted on the other device, taking its card with it.
  deletedCard = [...outbox].reverse().find((o) => !otherDeviceCards.has(o.cardId))!.cardId;
  await q('delete from public.flashcards where id = $1', [deletedCard]);

  // Back online: sync. The response is lost, so the device sends the same batch again.
  const now = new Date(START + 3 * DAY_MS);
  first = await applyOfflineReviews(store, outbox, { desiredRetention: 0.9, now });
  second = await applyOfflineReviews(store, outbox, { desiredRetention: 0.9, now });
}, 120_000);

afterAll(async () => {
  await db?.close();
});

describe('offline review sync', () => {
  it('produced a realistic offline backlog', () => {
    expect(outbox.length).toBeGreaterThan(WORDS * 2);
  });

  it('stores every offline answer exactly once', async () => {
    const forDeleted = outbox.filter((o) => o.cardId === deletedCard).length;
    expect(first.filter((r) => r.status === 'applied')).toHaveLength(outbox.length - forDeleted);
    expect(first.filter((r) => r.status === 'missing')).toHaveLength(forDeleted);
    const [{ n }] = (await q<{ n: number }>('select count(*)::int as n from public.review_logs where client_id is not null')) as [{ n: number }];
    expect(n).toBe(outbox.length - forDeleted);
    const [{ d }] = (await q<{ d: number }>('select count(distinct client_id)::int as d from public.review_logs where client_id is not null')) as [{ d: number }];
    expect(d).toBe(n);
  });

  it('treats a repeated batch as already received', () => {
    expect(second.every((r) => r.status === 'duplicate' || r.status === 'missing')).toBe(true);
    expect(second.filter((r) => r.status === 'duplicate')).toHaveLength(first.filter((r) => r.status === 'applied').length);
  });

  it('keeps answers from the other device too, and each card counts every answer', async () => {
    const rows = await q<{ reps: number; logs: number }>(
      `select f.reps, (select count(*)::int from public.review_logs l where l.card_id = f.id) as logs from public.flashcards f`,
    );
    expect(rows.every((r) => r.reps === r.logs)).toBe(true);
    const total = rows.reduce((s, r) => s + r.logs, 0);
    const forDeleted = outbox.filter((o) => o.cardId === deletedCard).length;
    expect(total).toBe(outbox.length - forDeleted + otherDeviceAnswers);
  });

  it('keeps the time each answer was given, in order per card', async () => {
    const logs = await q<{ card_id: string; reviewed_at: Date }>('select card_id, reviewed_at from public.review_logs order by card_id, reviewed_at');
    const offline = await q<{ reviewed_at: Date }>('select reviewed_at from public.review_logs where client_id is not null order by reviewed_at limit 1');
    expect(offline[0]!.reviewed_at.getTime()).toBe(START);
    for (let i = 1; i < logs.length; i++) {
      if (logs[i]!.card_id === logs[i - 1]!.card_id) expect(logs[i]!.reviewed_at.getTime()).toBeGreaterThanOrEqual(logs[i - 1]!.reviewed_at.getTime());
    }
  });

  it('leaves every card scheduled in the future of its last answer', async () => {
    const cards = await q<{ due: Date; last_review: Date | null }>('select due, last_review from public.flashcards');
    expect(cards.every((c) => c.last_review && c.due.getTime() > c.last_review.getTime())).toBe(true);
  });
});
