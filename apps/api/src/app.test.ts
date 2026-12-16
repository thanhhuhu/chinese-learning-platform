import { describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import { createApp } from './app';
import type { SupabaseFactory } from './lib/supabase';

/**
 * Minimal stand-in for the Supabase query builder: every chained call returns
 * the builder, and awaiting it resolves to the queued result.
 */
function fakeDb(results: Record<string, unknown>) {
  const calls: { table?: string; rpc?: string; args?: unknown; ops: [string, unknown[]][] }[] = [];
  const builder = (entry: (typeof calls)[number], result: unknown) => {
    const b: Record<string, unknown> = {};
    for (const op of ['select', 'eq', 'neq', 'in', 'or', 'ilike', 'order', 'range', 'limit', 'gte', 'gt', 'lt', 'not', 'is', 'insert', 'update', 'upsert', 'delete', 'single', 'maybeSingle']) {
      b[op] = (...args: unknown[]) => {
        entry.ops.push([op, args]);
        return b;
      };
    }
    b.then = (resolve: (v: unknown) => void) => resolve({ data: result, error: null, count: Array.isArray(result) ? result.length : null });
    return b;
  };
  return {
    calls,
    client: {
      from(table: string) {
        const entry = { table, ops: [] as [string, unknown[]][] };
        calls.push(entry);
        return builder(entry, results[table] ?? []);
      },
      rpc(name: string, args: unknown) {
        const entry = { rpc: name, args, ops: [] as [string, unknown[]][] };
        calls.push(entry);
        return builder(entry, results[`rpc:${name}`] ?? []);
      },
    },
  };
}

function setup(results: Record<string, unknown> = {}) {
  const db = fakeDb(results);
  const factory: SupabaseFactory = {
    forUser: () => db.client as never,
    anon: () => db.client as never,
    verify: vi.fn(async (token: string) => (token === 'good' ? { id: '11111111-1111-4111-8111-111111111111' } : null)),
    deleteUser: vi.fn(async () => {}),
  };
  const app = createApp({ CORS_ORIGIN: 'http://localhost:5173', NODE_ENV: 'test' }, factory);
  return { app, db, factory };
}

describe('API', () => {
  it('reports health', async () => {
    const { app } = setup();
    await request(app).get('/health').expect(200, { ok: true });
  });

  it('rejects requests without a valid token', async () => {
    const { app } = setup();
    await request(app).get('/api/v1/vocabulary').expect(401);
    await request(app).get('/api/v1/vocabulary').set('Authorization', 'Bearer bad').expect(401);
  });

  it('validates vocabulary input', async () => {
    const { app } = setup();
    const res = await request(app)
      .post('/api/v1/vocabulary')
      .set('Authorization', 'Bearer good')
      .send({ simplified: '', pinyin: 'ni3' })
      .expect(400);
    expect(res.body.error.code).toBe('validation_error');
  });

  it('searches the dictionary with the detected mode and a normalised key', async () => {
    const entry = { id: 7, simplified: '你好', traditional: '你好', pinyin_numbered: 'ni3 hao3', pinyin_marked: 'nǐ hǎo', zhuyin: 'ㄋㄧˇ ㄏㄠˇ', source: 'cc_cedict', dict_senses: [{ lang: 'en', gloss: 'hello', position: 0, source: 'cc_cedict', verified: true }], word_levels: [] };
    const { app, db } = setup({ 'rpc:search_dictionary': [{ entry_id: 7, rank: 1 }], dict_entries: [entry] });
    const res = await request(app).get('/api/v1/dictionary/search').query({ q: 'Nǐ hǎo' }).expect(200);
    expect(db.calls[0]).toMatchObject({ rpc: 'search_dictionary', args: { p_mode: 'latin', p_key: 'nihao' } });
    expect(res.body.items[0]).toMatchObject({ id: 7, pinyinMarked: 'nǐ hǎo', senses: [{ gloss: 'hello' }] });
  });

  it('stores tone marks, a search key and derived zhuyin when creating a word', async () => {
    const { app, db } = setup({ vocabulary: { id: '22222222-2222-4222-8222-222222222222', simplified: '你好', traditional: '你好', pinyin: 'ni3 hao3', status: 'new', is_favorite: false } });
    await request(app)
      .post('/api/v1/vocabulary')
      .set('Authorization', 'Bearer good')
      .send({ simplified: '你好', traditional: '你好', pinyin: 'ni3 hao3', definitions: [{ lang: 'vi', text: 'xin chào' }] })
      .expect(201);
    const insert = db.calls.find((c) => c.table === 'vocabulary')!.ops.find(([op]) => op === 'insert')!;
    expect(insert[1][0]).toMatchObject({ pinyin_plain: 'nihao', zhuyin: 'ㄋㄧˇ ㄏㄠˇ', user_id: '11111111-1111-4111-8111-111111111111' });
    const defs = db.calls.find((c) => c.table === 'vocabulary_definitions' && c.ops.some(([op]) => op === 'insert'))!;
    expect(defs.ops.find(([op]) => op === 'insert')![1][0]).toEqual([
      expect.objectContaining({ lang: 'vi', text: 'xin chào', source: 'user', position: 0 }),
    ]);
  });

  it('requires an explicit confirmation to delete the account', async () => {
    const { app, factory } = setup();
    await request(app).delete('/api/v1/me').set('Authorization', 'Bearer good').send({}).expect(400);
    await request(app).delete('/api/v1/me').set('Authorization', 'Bearer good').send({ confirm: 'DELETE' }).expect(204);
    expect(factory.deleteUser).toHaveBeenCalledWith('11111111-1111-4111-8111-111111111111');
  });

  it('returns JSON 404 for unknown routes', async () => {
    const { app } = setup();
    const res = await request(app).get('/api/v1/nope').expect(404);
    expect(res.body.error.code).toBe('not_found');
  });

  it('schedules an answer with FSRS and records it atomically', async () => {
    const card = {
      id: '33333333-3333-4333-8333-333333333333', deck_id: '44444444-4444-4444-8444-444444444444', vocabulary_id: null, direction: 'custom',
      front: 'a', back: 'b', state: 'new', due: '2026-12-08T00:00:00Z', stability: 0, difficulty: 0, elapsed_days: 0, scheduled_days: 0,
      learning_steps: 0, reps: 0, lapses: 0, last_review: null, suspended: false, correct_count: 0, incorrect_count: 0, created_at: '2026-12-08T00:00:00Z',
    };
    const { app, db } = setup({
      flashcards: card,
      user_settings: { daily_new_words: 10, daily_review_cards: 30, desired_retention: 0.9 },
      'rpc:record_review': { logId: '55555555-5555-4555-8555-555555555555', card: { ...card, state: 'learning', reps: 1 } },
    });
    const res = await request(app)
      .post('/api/v1/reviews')
      .set('Authorization', 'Bearer good')
      .send({ cardId: card.id, rating: 'good', durationMs: 5000, expectedReps: 0 })
      .expect(200);
    const call = db.calls.find((c) => c.rpc === 'record_review')!;
    expect(call.args).toMatchObject({ p_card_id: card.id, p_expected_reps: 0, p_rating: 3, p_duration_ms: 5000, p_card: { state: 'learning', reps: 1 } });
    expect(res.body).toMatchObject({ logId: '55555555-5555-4555-8555-555555555555', card: { state: 'learning', reps: 1 } });
  });

  it('syncs answers given offline and the sessions they belong to', async () => {
    const card = {
      id: '33333333-3333-4333-8333-333333333333', deck_id: '44444444-4444-4444-8444-444444444444', vocabulary_id: null, direction: 'custom',
      front: 'a', back: 'b', state: 'new', due: '2026-12-08T00:00:00Z', stability: 0, difficulty: 0, elapsed_days: 0, scheduled_days: 0,
      learning_steps: 0, reps: 0, lapses: 0, last_review: null, suspended: false, correct_count: 0, incorrect_count: 0, created_at: '2026-12-08T00:00:00Z',
    };
    const { app, db } = setup({
      flashcards: [card],
      user_settings: { daily_new_words: 10, daily_review_cards: 30, desired_retention: 0.9 },
      'rpc:record_review': { logId: '55555555-5555-4555-8555-555555555555', card: { ...card, state: 'learning', reps: 1 }, duplicate: false },
    });
    const clientId = '77777777-7777-4777-8777-777777777777';
    const res = await request(app)
      .post('/api/v1/reviews/sync')
      .set('Authorization', 'Bearer good')
      .send({
        reviews: [{ clientId, cardId: card.id, rating: 'good', durationMs: 4000, reviewedAt: '2026-12-10T08:00:00.000Z' }],
        sessions: [{ clientId: '88888888-8888-4888-8888-888888888888', startedAt: '2026-12-10T07:58:00.000Z', durationSeconds: 120, itemsDone: 1 }],
      })
      .expect(200);
    const call = db.calls.find((c) => c.rpc === 'record_review')!;
    expect(call.args).toMatchObject({ p_card_id: card.id, p_expected_reps: 0, p_rating: 3, p_client_id: clientId, p_reviewed_at: '2026-12-10T08:00:00.000Z' });
    expect(res.body.results).toMatchObject([{ clientId, status: 'applied', card: { state: 'learning', reps: 1 } }]);
    const upsert = db.calls.filter((c) => c.table === 'study_sessions').flatMap((c) => c.ops).find(([op]) => op === 'upsert')!;
    expect(upsert[1][1]).toMatchObject({ onConflict: 'user_id,client_id', ignoreDuplicates: true });
  });

  it('rejects an unknown rating', async () => {
    const { app } = setup();
    await request(app)
      .post('/api/v1/reviews')
      .set('Authorization', 'Bearer good')
      .send({ cardId: '33333333-3333-4333-8333-333333333333', rating: 'perfect', expectedReps: 0 })
      .expect(400);
  });

  it('skips words that lack the content a card direction needs', async () => {
    const deckId = '44444444-4444-4444-8444-444444444444';
    const words = [
      { id: '66666666-6666-4666-8666-666666666661', vocabulary_definitions: [{ lang: 'vi' }, { lang: 'en' }] },
      { id: '66666666-6666-4666-8666-666666666662', vocabulary_definitions: [{ lang: 'en' }] },
    ];
    const { app, db } = setup({ flashcard_decks: { id: deckId, directions: ['hanzi_vi', 'hanzi_pinyin'], source_collection_id: null }, vocabulary: words, flashcards: [] });
    const res = await request(app)
      .post(`/api/v1/flashcards/decks/${deckId}/cards`)
      .set('Authorization', 'Bearer good')
      .send({ vocabularyIds: words.map((w) => w.id) })
      .expect(201);
    const upsert = db.calls.filter((c) => c.table === 'flashcards').flatMap((c) => c.ops).find(([op]) => op === 'upsert')!;
    const rows = upsert[1][0] as { vocabulary_id: string; direction: string; state: string }[];
    expect(rows.map((r) => `${r.vocabulary_id.slice(-1)}:${r.direction}`)).toEqual(['1:hanzi_vi', '1:hanzi_pinyin', '2:hanzi_pinyin']);
    expect(rows.every((r) => r.state === 'new')).toBe(true);
    // The fake database returns no inserted rows, so they count as already present; the skip count is what matters here.
    expect(res.body.skippedMissingContent).toBe(1);
  });

  it('scores a writing attempt on the server from the stroke misses', async () => {
    const row = { id: '77777777-7777-4777-8777-777777777777', hanzi: '好', mode: 'memory', vocabulary_id: null, stroke_count: 6, mistakes: 3, score: 75, duration_ms: 5000, created_at: '2026-12-09T00:00:00Z' };
    const { app, db } = setup({ writing_practice: row, 'rpc:writing_progress': [{ hanzi: '好', attempts: 1, best_score: 75, last_score: 75, recent_average: 75, last_practiced_at: '2026-12-09T00:00:00Z' }] });
    const res = await request(app)
      .post('/api/v1/writing/attempts')
      .set('Authorization', 'Bearer good')
      .send({ char: '好', mode: 'memory', mistakesPerStroke: [3, 0, 0, 0, 0, 0], durationMs: 5000, score: 100 })
      .expect(201);
    const insert = db.calls.find((c) => c.table === 'writing_practice')!.ops.find(([op]) => op === 'insert')!;
    expect(insert[1][0]).toMatchObject({ hanzi: '好', stroke_count: 6, mistakes: 3, score: 83, mistakes_per_stroke: [3, 0, 0, 0, 0, 0] });
    expect(res.body.progress).toMatchObject({ char: '好', attempts: 1 });
  });

  it('accepts only one Chinese character per writing attempt', async () => {
    const { app } = setup();
    for (const char of ['好人', 'a', '']) {
      await request(app).post('/api/v1/writing/attempts').set('Authorization', 'Bearer good').send({ char, mode: 'trace', mistakesPerStroke: [0] }).expect(400);
    }
  });

  it('keeps lesson audio inside the user folder', async () => {
    const { app } = setup();
    await request(app)
      .post('/api/v1/listening/materials')
      .set('Authorization', 'Bearer good')
      .send({ title: 'Bài 1', lines: [{ simplified: '你好' }], audioPath: 'someone-else/audio.mp3' })
      .expect(400);
  });

  it('cannot edit a lesson it does not own', async () => {
    // RLS hides other users' lessons and built-in ones from updates and deletes, so no row comes back
    const { app, db } = setup({ listening_materials: [] });
    await request(app).delete('/api/v1/listening/materials/88888888-8888-4888-8888-888888888888').set('Authorization', 'Bearer good').expect(404);
    const del = db.calls.find((c) => c.table === 'listening_materials')!;
    expect(del.ops.filter(([op]) => op === 'eq').map(([, a]) => a[0])).toEqual(['id', 'user_id']);
  });
  it('grades exercise answers on the server and never trusts the client', async () => {
    const session = {
      id: '77777777-7777-4777-8777-777777777777', source: 'vocabulary', source_ref: null, title: 'vocabulary', types: ['meaning'],
      total: 2, answered: 1, correct: 1, score: null, created_at: '2026-12-09T00:00:00Z', finished_at: null,
      questions: [
        { position: 0, type: 'meaning', input: 'choice', prompt: { hanzi: '你好' }, options: [{ text: 'a' }, { text: 'b' }], item: '你好', vocabularyId: null, answer: { index: 0 }, reveal: { hanzi: '你好' } },
        { position: 1, type: 'meaning', input: 'choice', prompt: { hanzi: '谢谢' }, options: [{ text: 'a' }, { text: 'b' }], item: '谢谢', vocabularyId: null, answer: { index: 1 }, reveal: { hanzi: '谢谢', meaning: 'cảm ơn' } },
      ],
    };
    const { app, db } = setup({ exercise_sessions: session, exercise_answers: [] });
    const res = await request(app)
      .post(`/api/v1/exercises/sessions/${session.id}/answers`)
      .set('Authorization', 'Bearer good')
      .send({ position: 1, answer: '0', correct: true })
      .expect(200);
    expect(res.body).toMatchObject({ correct: false, answerIndex: 1, reveal: { meaning: 'cảm ơn' }, session: { answered: 2, correct: 1, finished: true, score: 50 } });
    const insert = db.calls.find((c) => c.table === 'exercise_answers')!.ops.find(([op]) => op === 'insert')!;
    expect(insert[1][0]).toMatchObject({ position: 1, correct: false });
    const update = db.calls.filter((c) => c.table === 'exercise_sessions').flatMap((c) => c.ops).find(([op]) => op === 'update')!;
    expect(update[1][0]).toMatchObject({ answered: 2, correct: 1, score: 50 });
  });

  it('does not reveal exercise answers when starting a session', async () => {
    const words = ['你好', '谢谢', '老师', '学生'].map((w, i) => ({
      id: `0000000${i}-0000-4000-8000-000000000000`, simplified: w, traditional: w, pinyin: 'x', status: 'new',
      vocabulary_definitions: [{ lang: 'vi', text: `nghĩa ${i}`, position: 0 }], vocabulary_examples: [],
    }));
    const { app } = setup({ vocabulary: words, exercise_sessions: { id: 's', source: 'vocabulary', title: 'vocabulary', types: ['meaning'], total: 4, answered: 0, correct: 0, created_at: 'now' } });
    const res = await request(app).post('/api/v1/exercises/sessions').set('Authorization', 'Bearer good').send({ source: 'vocabulary', types: ['meaning'], count: 4 }).expect(201);
    expect(res.body.questions).toHaveLength(4);
    expect(JSON.stringify(res.body.questions)).not.toContain('"answer"');
  });

  it('reports when there is not enough content for an exercise', async () => {
    const { app } = setup({ vocabulary: [] });
    const res = await request(app).post('/api/v1/exercises/sessions').set('Authorization', 'Bearer good').send({ source: 'vocabulary' }).expect(422);
    expect(res.body.error.code).toBe('not_enough_content');
  });

  it('scores a reading quiz from the stored answers', async () => {
    const { app, db } = setup({
      reading_materials: { id: 'r', questions: [{ answer: 1 }, { answer: 0 }] },
      reading_progress: [{ material_id: '66666666-6666-4666-8666-666666666666', times_read: 2, best_score: 50 }],
    });
    const res = await request(app)
      .post('/api/v1/reading/materials/66666666-6666-4666-8666-666666666666/complete')
      .set('Authorization', 'Bearer good')
      .send({ answers: [1, 1] })
      .expect(200);
    expect(res.body).toMatchObject({ score: 50, results: [{ correct: true }, { correct: false, answer: 0 }] });
    const upsert = db.calls.filter((c) => c.table === 'reading_progress').flatMap((c) => c.ops).find(([op]) => op === 'upsert')!;
    expect(upsert[1][0]).toMatchObject({ quiz_score: 50 });
  });

  it('rejects path levels a system does not have', async () => {
    const { app } = setup();
    await request(app).get('/api/v1/paths/hsk2/7').set('Authorization', 'Bearer good').expect(404);
    await request(app).post('/api/v1/paths/tocfl/8/add').set('Authorization', 'Bearer good').send({}).expect(404);
  });

  it('looks up a word for tap-to-define without signing in', async () => {
    const { app } = setup({ dict_entries: [], exam_words: [{ system: 'hsk2', level: 1, pinyin: 'nǐ hǎo', meaning_en: 'hello' }] });
    const res = await request(app).get('/api/v1/dictionary/lookup').query({ w: '你好' }).expect(200);
    expect(res.body.exam).toEqual([{ system: 'hsk2', level: 1, label: 'HSK 1', pinyin: 'nǐ hǎo', meaningEn: 'hello' }]);
  });
});
