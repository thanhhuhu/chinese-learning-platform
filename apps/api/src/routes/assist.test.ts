import { describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import { createApp } from '../app';
import type { SupabaseFactory } from '../lib/supabase';
import type { AiService } from '../lib/ai';
import { buildGamification, countWords, localDate } from './assist';
import { titleFrom } from './ai';

const day = (date: string, over: Partial<Record<string, number>> = {}) => ({
  date, words: 0, reviews: 0, reviewsCorrect: 0, writing: 0, writingPassed: 0, practice: 0, practiceCorrect: 0,
  exercises: 0, exercisesCorrect: 0, readings: 0, studySeconds: 0, ...over,
});
const noExtras = { masteredWords: 0, perfectExercises: 0, grammarKnown: 0, charactersPassed: 0, aiMessages: 0 };

describe('gamification', () => {
  it('sums XP, streaks, goal days and achievements from daily activity', () => {
    const g = buildGamification(
      [day('2026-12-07', { words: 10 }), day('2026-12-08', { reviews: 30, reviewsCorrect: 25 }), day('2026-12-09', { words: 1 })],
      noExtras,
      { today: '2026-12-09', dailyGoal: 30, enabled: true, unlocked: new Map([['words_1', '2026-12-07T10:00:00Z']]) },
    );
    expect(g.totalXp).toBe(20 + 55 + 2);
    expect(g.todayXp).toBe(2);
    expect(g.streak).toEqual({ current: 3, longest: 3 });
    expect(g.metrics.goalDays).toBe(1);
    expect(g.level).toEqual({ level: 1, current: 77, needed: 100 });
    expect(g.days).toHaveLength(365);
    expect(g.days.at(-1)).toEqual({ date: '2026-12-09', xp: 2 });
    expect(g.achieved).toEqual(['words_1', 'streak_3', 'goal_1']);
    expect(g.achievements.find((a) => a.key === 'words_1')?.unlockedAt).toBe('2026-12-07T10:00:00Z');
    expect(g.achievements.find((a) => a.key === 'words_50')?.progress).toBeCloseTo(11 / 50);
  });

  it('formats today in the learner time zone', () => {
    expect(localDate('Asia/Ho_Chi_Minh', new Date('2026-12-08T18:30:00Z'))).toBe('2026-12-09');
    expect(localDate('Not/AZone', new Date('2026-12-08T18:30:00Z'))).toBe('2026-12-09');
  });
});

describe('text import', () => {
  it('counts the Chinese words of a text', () => {
    const known = new Set(['我们', '图书馆']);
    expect(countWords('我们在图书馆。我们看书 abc', (w) => known.has(w))).toEqual([
      { word: '我们', count: 2 }, { word: '在', count: 1 }, { word: '图书馆', count: 1 }, { word: '看', count: 1 }, { word: '书', count: 1 },
    ]);
  });

  it('titles a conversation from the first message', () => {
    expect(titleFrom('  了 dùng\nthế nào? ')).toBe('了 dùng thế nào?');
    expect([...titleFrom('字'.repeat(80))]).toHaveLength(58);
  });
});

/** Query-builder stand-in: awaiting a chain resolves to whatever `respond` returns for it. */
function fakeDb(respond: (call: { table?: string; rpc?: string; ops: string[] }) => unknown) {
  const calls: { table?: string; rpc?: string; ops: string[]; args: unknown[][] }[] = [];
  const make = (entry: (typeof calls)[number]) => {
    const b: Record<string, unknown> = {};
    for (const op of ['select', 'eq', 'neq', 'in', 'order', 'limit', 'gte', 'lte', 'insert', 'update', 'upsert', 'delete', 'single', 'maybeSingle']) {
      b[op] = (...args: unknown[]) => {
        entry.ops.push(op);
        entry.args.push(args);
        return b;
      };
    }
    b.then = (resolve: (v: unknown) => void) => {
      const data = respond(entry);
      resolve({ data, error: null, count: Array.isArray(data) ? data.length : 0 });
    };
    return b;
  };
  return {
    calls,
    client: {
      from: (table: string) => { const e = { table, ops: [], args: [] }; calls.push(e); return make(e); },
      rpc: (rpc: string) => { const e = { rpc, ops: [], args: [] }; calls.push(e); return make(e); },
    },
  };
}

const CONV = '22222222-2222-4222-8222-222222222222';

function setup(ai: AiService | null) {
  const db = fakeDb((c) => {
    if (c.rpc === 'user_day_bounds') return [{ day_start: new Date().toISOString() }];
    if (c.table === 'ai_usage') return c.ops.includes('insert') ? null : [];
    if (c.table === 'ai_conversations') return c.ops.includes('maybeSingle') ? { id: CONV, title: 'Cuộc trò chuyện mới', created_at: 'x', updated_at: 'x' } : null;
    if (c.table === 'ai_messages') {
      if (c.ops.includes('insert')) return { id: c.ops.length + '-m', role: 'assistant', content: 'ok', created_at: 'now' };
      return [];
    }
    return [];
  });
  const factory: SupabaseFactory = {
    forUser: () => db.client as never,
    anon: () => db.client as never,
    verify: vi.fn(async () => ({ id: '11111111-1111-4111-8111-111111111111' })),
    deleteUser: vi.fn(async () => {}),
  };
  return { app: createApp({ CORS_ORIGIN: 'http://localhost:5173', NODE_ENV: 'test', AI_DAILY_LIMIT: 5 }, factory, ai), db };
}

const auth = { Authorization: 'Bearer good' };

describe('AI routes', () => {
  it('reports when AI is not configured, and refuses AI calls', async () => {
    const { app } = setup(null);
    const status = await request(app).get('/api/v1/ai/status').set(auth).expect(200);
    expect(status.body).toEqual({ enabled: false, model: null, dailyLimit: 5, usedToday: 0 });
    const res = await request(app).post('/api/v1/ai/explain').set(auth).send({ word: '学习' }).expect(503);
    expect(res.body.error.code).toBe('ai_not_configured');
  });

  it('streams a tutor reply and stores both messages', async () => {
    const chat = vi.fn<AiService['chat']>(async ({ onText, history }) => {
      expect(history).toEqual([{ role: 'user', content: '了 là gì?' }]);
      onText('“了” ');
      onText('chỉ sự hoàn thành.');
      return { text: '“了” chỉ sự hoàn thành.', usage: { model: 'claude-opus-5-5', inputTokens: 10, outputTokens: 5 } };
    });
    const ai: AiService = { model: 'claude-opus-5-5', chat, explain: vi.fn(), ocr: vi.fn() };
    const { app, db } = setup(ai);
    const res = await request(app).post(`/api/v1/ai/conversations/${CONV}/messages`).set(auth).send({ content: '了 là gì?' }).expect(200);
    expect(res.headers['content-type']).toContain('text/event-stream');
    const events = res.text.split('\n\n').filter(Boolean).map((b) => b.split('\n')[0]);
    expect(events).toEqual(['event: user', 'event: delta', 'event: delta', 'event: done']);
    const inserts = db.calls.filter((c) => c.ops.includes('insert')).map((c) => c.table);
    expect(inserts).toEqual(['ai_messages', 'ai_usage', 'ai_messages']);
    // The first message names the conversation
    expect(db.calls.some((c) => c.table === 'ai_conversations' && c.ops.includes('update') && (c.args[0]![0] as { title?: string }).title === '了 là gì?')).toBe(true);
  });

  it('cleans OCR text and validates the image', async () => {
    const ocr = vi.fn<AiService['ocr']>(async () => ({ text: '我 们 在\n图书馆。', usage: { model: 'm', inputTokens: 1, outputTokens: 1 } }));
    const { app } = setup({ model: 'm', chat: vi.fn(), explain: vi.fn(), ocr });
    await request(app).post('/api/v1/ai/ocr').set(auth).send({ image: 'not an image' }).expect(400);
    const res = await request(app).post('/api/v1/ai/ocr').set(auth).send({ image: 'data:image/png;base64,iVBORw0KGgo=' }).expect(200);
    expect(res.body.text).toBe('我们在图书馆。');
    expect(ocr).toHaveBeenCalledWith({ mediaType: 'image/png', data: 'iVBORw0KGgo=' });
  });
});

describe('vocabulary PATCH (regression)', () => {
  it('toggling a favourite does not delete meanings, examples, tags or collections', async () => {
    const { app, db } = setup(null);
    await request(app).patch('/api/v1/vocabulary/33333333-3333-4333-8333-333333333333').set(auth).send({ isFavorite: true });
    const update = db.calls.find((c) => c.table === 'vocabulary' && c.ops.includes('update'));
    expect(update?.args[0]).toEqual([{ is_favorite: true }]);
    expect(db.calls.filter((c) => c.ops.includes('delete'))).toEqual([]);
  });
});
