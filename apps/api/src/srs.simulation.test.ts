/**
 * Phase 2 acceptance check: "the daily review queue works for 30 days of
 * simulated use". Runs the real migrations in an in-memory Postgres (PGlite),
 * then plays a learner through 30 days using the same pieces as production:
 * review_queue() and record_review() in SQL, the FSRS wrapper from
 * @clp/shared, and the API's mappers and queue ordering.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { PGlite } from '@electric-sql/pglite';
import { pg_trgm } from '@electric-sql/pglite/contrib/pg_trgm';
import { newCardFields, ratingToNumber, retrievability, scheduleReview, type ReviewRating, type ReviewStats } from '@clp/shared';
import { mapFlashcard, srsFieldsToRow } from './lib/mappers';
import { orderQueue } from './routes/reviews';

const SUPABASE = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', 'supabase');
const USER = '00000000-0000-0000-0000-00000000c0de';
const TZ = 'Asia/Ho_Chi_Minh'; // UTC+7, no DST
const WORDS = 120;
const NEW_PER_DAY = 10;
const REVIEWS_PER_DAY = 100;
const DAYS = 30;
// Day 0 starts on 2026-12-01 at 09:00 local time (02:00 UTC).
const START = Date.UTC(2026, 11, 1, 2, 0, 0);
const DAY_MS = 86_400_000;

/** Deterministic random numbers (mulberry32). */
function rng(seed: number) {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

type Row = Record<string, unknown>;

let db: PGlite;
const rand = rng(20261208);
const perDay: { day: number; newStarted: number; reviewAnswers: number; total: number; leftAfterSession: number; overdueAtEnd: number }[] = [];
let stats: ReviewStats;

async function q<T = Row>(sql: string, params: unknown[] = []): Promise<T[]> {
  return (await db.query<T>(sql, params)).rows;
}

/** A learner whose chance of remembering follows the model, with a few slips. */
function answer(card: ReturnType<typeof mapFlashcard>, now: Date): ReviewRating {
  const r = rand();
  if (card.state === 'new') return r < 0.2 ? 'again' : r < 0.3 ? 'hard' : r < 0.9 ? 'good' : 'easy';
  if (card.state !== 'review') return r < 0.15 ? 'again' : 'good';
  const p = retrievability(card, now);
  if (r > p) return 'again';
  const r2 = rand();
  return r2 < 0.1 ? 'hard' : r2 < 0.9 ? 'good' : 'easy';
}

async function queueAt(now: Date) {
  const rows = await q('select * from public.review_queue(null, $1)', [now.toISOString()]);
  return orderQueue(rows.map((r) => mapFlashcard(r, null)));
}

beforeAll(async () => {
  const read = (p: string) => readFileSync(p, 'utf8').replace(/^\\.*$/gm, '');
  db = new PGlite({ extensions: { pg_trgm } });
  await db.exec(read(join(SUPABASE, 'tests/local/shim.sql')));
  for (const f of readdirSync(join(SUPABASE, 'migrations')).filter((f) => f.endsWith('.sql')).sort()) {
    await db.exec(read(join(SUPABASE, 'migrations', f)));
  }
  await q(`insert into auth.users (id, email) values ($1, 'sim@example.test')`, [USER]);
  await q(`update public.user_settings set daily_new_words = $1, daily_review_cards = $2, timezone = $3`, [NEW_PER_DAY, REVIEWS_PER_DAY, TZ]);
  await db.exec(`set role authenticated; select set_config('request.jwt.claim.sub', '${USER}', false);`);

  // Words are placeholders for the simulation only; no dictionary content is implied.
  const deck = (await q<{ id: string }>(`insert into public.flashcard_decks (name, directions) values ('Simulation', '{hanzi_pinyin}') returning id`))[0]!.id;
  for (let i = 0; i < WORDS; i++) {
    const v = (await q<{ id: string }>(
      `insert into public.vocabulary (simplified, traditional, pinyin) values ($1, $1, $2) returning id`,
      [`字${i}`, `zi${i}`],
    ))[0]!.id;
    const created = new Date(START - DAY_MS + i * 1000);
    const f = srsFieldsToRow(newCardFields(created));
    await q(
      `insert into public.flashcards (deck_id, vocabulary_id, direction, created_at, state, due, stability, difficulty,
        elapsed_days, scheduled_days, learning_steps, reps, lapses, last_review)
       values ($1, $2, 'hanzi_pinyin', $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)`,
      [deck, v, created.toISOString(), f.state, f.due, f.stability, f.difficulty, f.elapsed_days, f.scheduled_days, f.learning_steps, f.reps, f.lapses, f.last_review],
    );
  }

  for (let day = 0; day < DAYS; day++) {
    let now = new Date(START + day * DAY_MS);
    const dayEnd = new Date(START + day * DAY_MS + 15 * 3_600_000); // local midnight
    let answered = 0;
    // A session: answer everything in the queue, fetch again (learning steps come back), repeat.
    for (let round = 0; round < 50; round++) {
      let queue = await queueAt(now);
      if (!queue.length) break;
      while (queue.length) {
        const card = queue.shift()!;
        // Wait for a learning step that is not due yet (the client shows it when its time comes).
        if (new Date(card.due) > now && card.state !== 'review' && card.state !== 'new') now = new Date(card.due);
        const rating = answer(card, now);
        const next = scheduleReview(card, rating, now);
        await q('select public.record_review($1, $2, $3, $4::jsonb, $5, $6)', [
          card.id, card.reps, ratingToNumber(rating), JSON.stringify(srsFieldsToRow(next)), now.toISOString(), 8000,
        ]);
        answered++;
        now = new Date(now.getTime() + 8000);
      }
    }
    const [counts] = await q<{ new_started: number; review_answers: number }>(
      `select count(*) filter (where state_before = 'new')::int as new_started,
              count(*) filter (where state_before = 'review')::int as review_answers
       from public.review_logs where reviewed_at >= $1 and reviewed_at < $2`,
      [new Date(START + day * DAY_MS - 9 * 3_600_000).toISOString(), dayEnd.toISOString()],
    );
    const [overdue] = await q<{ n: number }>(
      `select count(*)::int as n from public.flashcards where state = 'review' and due < $1`,
      [dayEnd.toISOString()],
    );
    perDay.push({
      day,
      newStarted: counts!.new_started,
      reviewAnswers: counts!.review_answers,
      total: answered,
      leftAfterSession: (await queueAt(now)).length,
      overdueAtEnd: overdue!.n,
    });
  }
  const last = new Date(START + (DAYS - 1) * DAY_MS + 12 * 3_600_000);
  stats = (await q<{ s: ReviewStats }>('select public.review_stats(30, null, $1) as s', [last.toISOString()]))[0]!.s;
}, 120_000);

afterAll(async () => {
  await db?.close();
});

describe('30 days of simulated reviews', () => {
  it('never starts more new cards than the daily limit', () => {
    for (const d of perDay) expect(d.newStarted, `day ${d.day}`).toBeLessThanOrEqual(NEW_PER_DAY);
  });

  it('introduces every card at the configured pace', () => {
    const started = perDay.reduce((n, d) => n + d.newStarted, 0);
    expect(started).toBe(WORDS);
    expect(perDay.slice(0, WORDS / NEW_PER_DAY).every((d) => d.newStarted === NEW_PER_DAY)).toBe(true);
  });

  it('keeps review answers within the daily limit', () => {
    for (const d of perDay) expect(d.reviewAnswers, `day ${d.day}`).toBeLessThanOrEqual(REVIEWS_PER_DAY);
  });

  it('empties the queue every day and leaves no overdue reviews', () => {
    for (const d of perDay) {
      expect(d.leftAfterSession, `day ${d.day}`).toBe(0);
      expect(d.overdueAtEnd, `day ${d.day}`).toBe(0);
    }
  });

  it('has a review to do on most days once cards are learned', () => {
    const active = perDay.slice(1).filter((d) => d.reviewAnswers > 0).length;
    expect(active).toBeGreaterThan(DAYS * 0.8);
  });

  it('spaces cards out: intervals grow and retention lands near the 90% target', () => {
    expect(stats.cards.total).toBe(WORDS);
    expect(stats.cards.new).toBe(0);
    expect(stats.cards.review + stats.cards.learning + stats.cards.relearning).toBe(WORDS);
    expect(stats.retention).not.toBeNull();
    expect(stats.retention!).toBeGreaterThan(0.8);
    expect(stats.retention!).toBeLessThan(0.98);
    expect(stats.totals.reviews).toBe(perDay.reduce((n, d) => n + d.total, 0));
    expect(stats.daily).toHaveLength(30);
    expect(stats.forecast).toHaveLength(14);
  });

  it('gives longer intervals to cards answered correctly many times', async () => {
    const [row] = await q<{ max: number; mature: number }>(
      `select max(scheduled_days)::int as max, count(*) filter (where scheduled_days >= 21)::int as mature from public.flashcards`,
    );
    expect(row!.max).toBeGreaterThanOrEqual(21);
    expect(row!.mature).toBeGreaterThan(0);
  });

  it('keeps word status in step with the cards', async () => {
    const rows = await q<{ status: string; n: number }>(`select status::text, count(*)::int as n from public.vocabulary group by status`);
    const by = Object.fromEntries(rows.map((r) => [r.status, r.n]));
    expect(by.new ?? 0).toBe(0);
    expect((by.review ?? 0) + (by.mastered ?? 0) + (by.learning ?? 0)).toBe(WORDS);
  });
});
