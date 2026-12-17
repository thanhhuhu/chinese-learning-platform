import { beforeEach, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import { detectTranslateLang } from '@clp/shared';
import { createApp } from '../app';
import type { SupabaseFactory } from '../lib/supabase';
import { createTranslator, translateSystem, type Translator } from '../lib/translate';
import { clearTranslateCache, pinyinOf } from './translate';

function setup(translator: Translator | null, used = 0) {
  const inserts: unknown[] = [];
  const chain = (table?: string) => {
    let insert = false;
    const b: Record<string, unknown> = {};
    for (const op of ['select', 'eq', 'neq', 'gte', 'insert']) {
      b[op] = (...args: unknown[]) => {
        if (op === 'insert') {
          insert = true;
          inserts.push(args[0]);
        }
        return b;
      };
    }
    b.then = (resolve: (v: unknown) => void) =>
      resolve(table === undefined ? { data: [{ day_start: new Date().toISOString() }], error: null } : { data: insert ? null : [], error: null, count: used });
    return b;
  };
  const db = { from: (t: string) => chain(t), rpc: () => chain() };
  const factory: SupabaseFactory = {
    forUser: () => db as never,
    anon: () => db as never,
    verify: vi.fn(async () => ({ id: '11111111-1111-4111-8111-111111111111' })),
    deleteUser: vi.fn(async () => {}),
  };
  return { app: createApp({ CORS_ORIGIN: 'http://localhost:5173', NODE_ENV: 'test', TRANSLATE_DAILY_LIMIT: 3 }, factory, null, translator), inserts };
}

const auth = { Authorization: 'Bearer good' };
const usage = { model: 'claude-opus-5-5', inputTokens: 20, outputTokens: 8 };

beforeEach(() => clearTranslateCache());

describe('translator', () => {
  it('detects the source language', () => {
    expect(detectTranslateLang('Tôi đang học tiếng Trung')).toBe('vi');
    expect(detectTranslateLang('我在学习中文。')).toBe('zh');
    expect(detectTranslateLang('Tôi thích 中文')).toBe('vi');
    expect(detectTranslateLang('123')).toBe('vi');
  });

  it('writes Pinyin line by line with tone changes', () => {
    expect(pinyinOf('我不是老师。\n你好')).toBe('wǒ bú shì lǎo shī.\nnǐ hǎo');
  });

  it('asks Claude for the translation only', () => {
    expect(translateSystem('vi', 'zh')).toContain('from Vietnamese into Simplified Chinese');
    expect(translateSystem('zh', 'vi')).toContain('from Chinese into Vietnamese');
  });

  it('picks the engine from the environment', () => {
    expect(createTranslator({})).toBeNull();
    expect(createTranslator({ GOOGLE_TRANSLATE_API_KEY: 'g' })?.engine).toBe('google');
    expect(createTranslator({ ANTHROPIC_API_KEY: 'a', GOOGLE_TRANSLATE_API_KEY: 'g' })?.engine).toBe('claude');
    expect(createTranslator({ ANTHROPIC_API_KEY: 'a', GOOGLE_TRANSLATE_API_KEY: 'g', TRANSLATE_PROVIDER: 'google' })?.engine).toBe('google');
    expect(createTranslator({ ANTHROPIC_API_KEY: 'a', AI_MODEL: 'x', TRANSLATE_MODEL: 'claude-haiku-5-5' })?.model).toBe('claude-haiku-5-5');
  });

  it('says when it is not configured', async () => {
    const { app } = setup(null);
    expect((await request(app).get('/api/v1/translate/status').set(auth).expect(200)).body).toEqual({ enabled: false, engine: null, model: null });
    const res = await request(app).post('/api/v1/translate').set(auth).send({ text: 'xin chào' }).expect(503);
    expect(res.body.error.code).toBe('translate_not_configured');
  });

  it('translates Vietnamese to Chinese with Pinyin and Traditional, and caches it', async () => {
    const translate = vi.fn<Translator['translate']>(async () => ({ text: '我们学习汉语。', usage }));
    const { app, inserts } = setup({ engine: 'claude', model: 'claude-opus-5-5', translate });
    const res = await request(app).post('/api/v1/translate').set(auth).send({ text: 'Chúng tôi học tiếng Hán.' }).expect(200);
    expect(translate).toHaveBeenCalledWith(expect.objectContaining({ text: 'Chúng tôi học tiếng Hán.', from: 'vi', to: 'zh' }));
    expect(res.body).toMatchObject({
      text: '我们学习汉语。', from: 'vi', to: 'zh', engine: 'claude',
      simplified: '我们学习汉语。', traditional: '我們學習漢語。', pinyin: 'wǒ men xué xí hàn yǔ.',
    });
    expect(inserts).toEqual([{ kind: 'translate', model: 'claude-opus-5-5', input_tokens: 20, output_tokens: 8 }]);
    await request(app).post('/api/v1/translate').set(auth).send({ text: 'Chúng tôi học tiếng Hán.' }).expect(200);
    expect(translate).toHaveBeenCalledTimes(1);
  });

  it('translates Chinese to Vietnamese with the source Pinyin', async () => {
    const translate = vi.fn<Translator['translate']>(async () => ({ text: 'Xin chào' }));
    const { app, inserts } = setup({ engine: 'google', model: null, translate });
    const res = await request(app).post('/api/v1/translate').set(auth).send({ text: '你好', from: 'auto' }).expect(200);
    expect(res.body).toMatchObject({ text: 'Xin chào', from: 'zh', to: 'vi', engine: 'google', sourcePinyin: 'nǐ hǎo' });
    expect(res.body.pinyin).toBeUndefined();
    expect(inserts).toEqual([]);
  });

  it('stops Claude translations at the daily limit', async () => {
    const translate = vi.fn<Translator['translate']>(async () => ({ text: 'x', usage }));
    const { app } = setup({ engine: 'claude', model: 'm', translate }, 3);
    const res = await request(app).post('/api/v1/translate').set(auth).send({ text: 'một' }).expect(429);
    expect(res.body.error.code).toBe('translate_daily_limit');
    expect(translate).not.toHaveBeenCalled();
  });

  it('rejects empty and overlong text', async () => {
    const { app } = setup({ engine: 'google', model: null, translate: vi.fn() });
    await request(app).post('/api/v1/translate').set(auth).send({ text: '   ' }).expect(400);
    await request(app).post('/api/v1/translate').set(auth).send({ text: 'a'.repeat(3001) }).expect(400);
  });
});
