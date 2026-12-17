import { Router, type Request, type Response } from 'express';
import { z } from 'zod';
import {
  aiConversationInputSchema,
  aiExplainInputSchema,
  aiMessageInputSchema,
  aiOcrInputSchema,
  cleanExtractedText,
  type AiConversation,
  type AiMessage,
  type AiStatus,
} from '@clp/shared';
import { ctx } from '../middleware/auth';
import { HttpError, notFound, unwrap, unwrapOne } from '../lib/errors';
import { aiError, type AiService, type AiUsage } from '../lib/ai';
import type { Db } from '../lib/supabase';

/* eslint-disable @typescript-eslint/no-explicit-any */
type Row = Record<string, any>;

const DEFAULT_TITLE = 'Cuộc trò chuyện mới';
/** Turns of history sent with each tutor message. */
const HISTORY_TURNS = 40;

export const mapConversation = (r: Row): AiConversation => ({ id: r.id, title: r.title, createdAt: r.created_at, updatedAt: r.updated_at });
export const mapMessage = (r: Row): AiMessage => ({ id: r.id, role: r.role, content: r.content, model: r.model ?? null, createdAt: r.created_at });

async function usedToday(db: Db): Promise<number> {
  const bounds = unwrap(await db.rpc('user_day_bounds')) as { day_start: string }[] | { day_start: string } | null;
  const start = (Array.isArray(bounds) ? bounds[0]?.day_start : bounds?.day_start) ?? new Date(Date.now() - 86_400_000).toISOString();
  const res = await db.from('ai_usage').select('id', { count: 'exact', head: true }).neq('kind', 'translate').gte('created_at', start);
  if (res.error) throw res.error;
  return res.count ?? 0;
}

async function recordUsage(db: Db, kind: 'chat' | 'explain' | 'ocr', usage: AiUsage) {
  unwrap(await db.from('ai_usage').insert({ kind, model: usage.model, input_tokens: usage.inputTokens, output_tokens: usage.outputTokens }));
}

/** A short title from the learner's first message. */
export function titleFrom(text: string): string {
  const line = text.replace(/\s+/g, ' ').trim();
  return [...line].length > 60 ? `${[...line].slice(0, 57).join('')}…` : line || DEFAULT_TITLE;
}

function sse(res: Response, event: string, data: unknown) {
  res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
}

export function aiRouter(ai: AiService | null, dailyLimit: number) {
  const r = Router();

  const requireAi = async (req: Request) => {
    if (!ai) throw new HttpError(503, 'ai_not_configured', 'AI features are not configured on this server');
    const { db } = ctx(req);
    if (dailyLimit > 0 && (await usedToday(db)) >= dailyLimit) {
      throw new HttpError(429, 'ai_daily_limit', `Daily AI limit of ${dailyLimit} requests reached`);
    }
    return ai;
  };

  r.get('/status', async (req, res) => {
    const { db } = ctx(req);
    const body: AiStatus = { enabled: !!ai, model: ai?.model ?? null, dailyLimit, usedToday: ai ? await usedToday(db) : 0 };
    res.json(body);
  });

  // ------------------------------------------------------------ conversations
  r.get('/conversations', async (req, res) => {
    const { db } = ctx(req);
    const rows = unwrap(await db.from('ai_conversations').select('*').order('updated_at', { ascending: false }).limit(100)) as Row[];
    res.json({ items: rows.map(mapConversation) });
  });

  r.post('/conversations', async (req, res) => {
    const { db } = ctx(req);
    const input = aiConversationInputSchema.parse(req.body ?? {});
    const row = unwrapOne<Row>(await db.from('ai_conversations').insert({ title: input.title ?? DEFAULT_TITLE }).select('*').single());
    res.status(201).json(mapConversation(row));
  });

  r.get('/conversations/:id', async (req, res) => {
    const { db } = ctx(req);
    const id = z.uuid().parse(req.params.id);
    const conv = unwrap(await db.from('ai_conversations').select('*').eq('id', id).maybeSingle()) as Row | null;
    if (!conv) throw notFound('Conversation');
    const msgs = unwrap(await db.from('ai_messages').select('*').eq('conversation_id', id).order('created_at', { ascending: true }).limit(500)) as Row[];
    res.json({ ...mapConversation(conv), messages: msgs.map(mapMessage) });
  });

  r.patch('/conversations/:id', async (req, res) => {
    const { db } = ctx(req);
    const id = z.uuid().parse(req.params.id);
    const { title } = z.object({ title: z.string().trim().min(1).max(120) }).parse(req.body);
    const row = unwrapOne<Row>(await db.from('ai_conversations').update({ title }).eq('id', id).select('*').single());
    res.json(mapConversation(row));
  });

  r.delete('/conversations/:id', async (req, res) => {
    const { db } = ctx(req);
    const id = z.uuid().parse(req.params.id);
    unwrap(await db.from('ai_conversations').delete().eq('id', id));
    res.status(204).end();
  });

  /**
   * POST /ai/conversations/:id/messages
   * Saves the learner's message, then streams the reply as server-sent events:
   *   event: user   data: AiMessage (the saved question)
   *   event: delta  data: { text }
   *   event: done   data: AiMessage (the saved reply)
   *   event: error  data: { code, message }
   */
  r.post('/conversations/:id/messages', async (req, res) => {
    const { db } = ctx(req);
    const id = z.uuid().parse(req.params.id);
    const { content } = aiMessageInputSchema.parse(req.body);
    const service = await requireAi(req);
    const conv = unwrap(await db.from('ai_conversations').select('*').eq('id', id).maybeSingle()) as Row | null;
    if (!conv) throw notFound('Conversation');

    const previous = (unwrap(
      await db.from('ai_messages').select('role, content').eq('conversation_id', id).order('created_at', { ascending: false }).limit(HISTORY_TURNS),
    ) as Row[]).reverse();
    const userRow = unwrapOne<Row>(await db.from('ai_messages').insert({ conversation_id: id, role: 'user', content }).select('*').single());
    if (conv.title === DEFAULT_TITLE && previous.length === 0) {
      unwrap(await db.from('ai_conversations').update({ title: titleFrom(content) }).eq('id', id));
    }

    // The history must start with the learner and alternate; drop a dangling turn left by a failed reply.
    const history: { role: 'user' | 'assistant'; content: string }[] = [];
    for (const m of [...previous, { role: 'user', content }]) {
      const last = history.at(-1);
      if (last && last.role === m.role) last.content = m.role === 'user' ? `${last.content}\n\n${m.content}` : m.content;
      else history.push({ role: m.role, content: m.content });
    }
    while (history[0]?.role === 'assistant') history.shift();

    res.status(200);
    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders();
    sse(res, 'user', mapMessage(userRow));

    const abort = new AbortController();
    res.on('close', () => {
      if (!res.writableFinished) abort.abort();
    });
    try {
      const { text, usage } = await service.chat({ history, signal: abort.signal, onText: (t) => sse(res, 'delta', { text: t }) });
      await recordUsage(db, 'chat', usage);
      if (!text) throw new HttpError(502, 'ai_empty', 'The AI returned an empty reply.');
      const row = unwrapOne<Row>(
        await db
          .from('ai_messages')
          .insert({ conversation_id: id, role: 'assistant', content: text.slice(0, 20000), model: usage.model, input_tokens: usage.inputTokens, output_tokens: usage.outputTokens })
          .select('*')
          .single(),
      );
      unwrap(await db.from('ai_conversations').update({ updated_at: new Date().toISOString() }).eq('id', id));
      sse(res, 'done', mapMessage(row));
    } catch (err) {
      if (!abort.signal.aborted) {
        const e = aiError(err);
        sse(res, 'error', { code: e.code, message: e.message });
      }
    }
    res.end();
  });

  // ------------------------------------------------------------ one-shot helpers
  r.post('/explain', async (req, res) => {
    const { db } = ctx(req);
    const input = aiExplainInputSchema.parse(req.body);
    const service = await requireAi(req);
    try {
      const { result, usage } = await service.explain(input);
      await recordUsage(db, 'explain', usage);
      res.json({ ...result, model: usage.model, source: 'ai' });
    } catch (err) {
      throw aiError(err);
    }
  });

  r.post('/ocr', async (req, res) => {
    const { db } = ctx(req);
    const { image } = aiOcrInputSchema.parse(req.body);
    const service = await requireAi(req);
    const [, mediaType, data] = /^data:(image\/[a-z]+);base64,(.*)$/.exec(image)!;
    try {
      const { text, usage } = await service.ocr({ mediaType: mediaType as 'image/png', data: data! });
      await recordUsage(db, 'ocr', usage);
      res.json({ text: cleanExtractedText(text), model: usage.model });
    } catch (err) {
      throw aiError(err);
    }
  });

  return r;
}
