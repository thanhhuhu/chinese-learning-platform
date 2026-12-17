import { Router } from 'express';
import { pinyin } from 'pinyin-pro';
import {
  detectTranslateLang,
  translateInputSchema,
  type TranslateLang,
  type TranslateResult,
  type TranslateStatus,
} from '@clp/shared';
import { ctx } from '../middleware/auth';
import { HttpError, unwrap } from '../lib/errors';
import { aiError } from '../lib/ai';
import { toSimplified, toTraditional } from '../lib/annotate';
import type { Translator } from '../lib/translate';
import type { Db } from '../lib/supabase';

const PUNCT: Record<string, string> = { '，': ',', '。': '.', '？': '?', '！': '!', '：': ':', '；': ';', '、': ',', '“': '"', '”': '"', '（': '(', '）': ')' };

/** Pinyin with tone marks, line by line, with Latin punctuation; other text is kept as it is. */
export function pinyinOf(text: string): string {
  return text
    .split('\n')
    .map((line) =>
      line.trim()
        ? pinyin(line, { toneSandhi: true, nonZh: 'consecutive' })
            .replace(/[，。？！：；、“”（）]/g, (c) => PUNCT[c]!)
            .replace(/\s+/g, ' ')
            .replace(/ ([,.?!:;)])/g, '$1')
            .trim()
        : '',
    )
    .join('\n');
}

/** Recent results per server instance, so retyping the same text costs nothing. */
const CACHE_SIZE = 500;
const cache = new Map<string, TranslateResult>();
function remember(key: string, value: TranslateResult) {
  cache.delete(key);
  cache.set(key, value);
  if (cache.size > CACHE_SIZE) cache.delete(cache.keys().next().value!);
}
export const clearTranslateCache = () => cache.clear();

async function usedToday(db: Db): Promise<number> {
  const bounds = unwrap(await db.rpc('user_day_bounds')) as { day_start: string }[] | { day_start: string } | null;
  const start = (Array.isArray(bounds) ? bounds[0]?.day_start : bounds?.day_start) ?? new Date(Date.now() - 86_400_000).toISOString();
  const res = await db.from('ai_usage').select('id', { count: 'exact', head: true }).eq('kind', 'translate').gte('created_at', start);
  return res.error ? 0 : (res.count ?? 0);
}

export function translateRouter(translator: Translator | null, dailyLimit: number) {
  const r = Router();

  r.get('/status', (_req, res) => {
    const body: TranslateStatus = { enabled: !!translator, engine: translator?.engine ?? null, model: translator?.model ?? null };
    res.json(body);
  });

  r.post('/', async (req, res) => {
    const input = translateInputSchema.parse(req.body);
    if (!translator) throw new HttpError(503, 'translate_not_configured', 'Translation is not configured on this server');
    const from: TranslateLang = input.from === 'auto' ? detectTranslateLang(input.text) : input.from;
    const to: TranslateLang = from === 'vi' ? 'zh' : 'vi';
    const key = `${translator.engine}|${from}|${input.text}`;
    const hit = cache.get(key);
    if (hit) return void res.json(hit);

    const { db } = ctx(req);
    const metered = translator.engine === 'claude';
    if (metered && dailyLimit > 0 && (await usedToday(db)) >= dailyLimit) {
      throw new HttpError(429, 'translate_daily_limit', `Daily translation limit of ${dailyLimit} requests reached`);
    }

    const abort = new AbortController();
    res.on('close', () => {
      if (!res.writableFinished) abort.abort();
    });
    let text: string;
    try {
      const out = await translator.translate({ text: input.text, from, to, signal: abort.signal });
      text = out.text;
      if (out.usage) {
        // Best effort: before supabase/migrations/20261217000011_translator.sql (project file deploy/translator.sql) is run the database refuses the "translate" kind.
        const ins = await db.from('ai_usage').insert({ kind: 'translate', model: out.usage.model, input_tokens: out.usage.inputTokens, output_tokens: out.usage.outputTokens });
        if (ins.error) console.warn('Could not record translation usage:', ins.error.message);
      }
    } catch (err) {
      if (abort.signal.aborted) return;
      if (err instanceof HttpError) throw err;
      throw aiError(err);
    }
    if (!text) throw new HttpError(502, 'ai_empty', 'The translation came back empty.');

    const result: TranslateResult = { text, from, to, engine: translator.engine, model: translator.model };
    if (to === 'zh') {
      result.simplified = toSimplified(text);
      result.traditional = toTraditional(result.simplified);
      result.pinyin = pinyinOf(result.simplified);
    } else {
      result.sourcePinyin = pinyinOf(toSimplified(input.text));
    }
    remember(key, result);
    res.json(result);
  });

  return r;
}
