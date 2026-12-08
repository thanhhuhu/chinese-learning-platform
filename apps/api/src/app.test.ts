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
    for (const op of ['select', 'eq', 'neq', 'in', 'or', 'ilike', 'order', 'range', 'limit', 'insert', 'update', 'upsert', 'delete', 'single', 'maybeSingle']) {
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
});
