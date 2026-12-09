/**
 * Runs the real Anthropic SDK against a stubbed fetch, to check the requests
 * we send (model, fallbacks, effort, structured output) and that streamed and
 * structured replies are read correctly. No network, no key.
 */
import { describe, expect, it } from 'vitest';
import { createAnthropicAi } from './ai';

type Captured = { url: string; headers: Headers; body: Record<string, unknown> };

function stubFetch(reply: (body: Record<string, unknown>) => Response) {
  const calls: Captured[] = [];
  const f = (async (input: string | URL | Request, init?: RequestInit) => {
    const body = JSON.parse(String(init?.body ?? '{}'));
    calls.push({ url: String(input), headers: new Headers(init?.headers), body });
    return reply(body);
  }) as typeof fetch;
  return { f, calls };
}

const message = (content: unknown[], stop = 'end_turn') => ({
  id: 'msg_1', type: 'message', role: 'assistant', model: 'claude-opus-5-5', content, stop_reason: stop, stop_sequence: null,
  usage: { input_tokens: 12, output_tokens: 7 },
});
const json = (o: unknown) => new Response(JSON.stringify(o), { status: 200, headers: { 'content-type': 'application/json' } });

function sseBody(text: string[]) {
  const events: [string, unknown][] = [
    ['message_start', { type: 'message_start', message: { ...message([]), usage: { input_tokens: 12, output_tokens: 0 } } }],
    ['content_block_start', { type: 'content_block_start', index: 0, content_block: { type: 'text', text: '' } }],
    ...text.map((t): [string, unknown] => ['content_block_delta', { type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text: t } }]),
    ['content_block_stop', { type: 'content_block_stop', index: 0 }],
    ['message_delta', { type: 'message_delta', delta: { stop_reason: 'end_turn', stop_sequence: null }, usage: { output_tokens: 7 } }],
    ['message_stop', { type: 'message_stop' }],
  ];
  return new Response(events.map(([e, d]) => `event: ${e}\ndata: ${JSON.stringify(d)}\n\n`).join(''), { status: 200, headers: { 'content-type': 'text/event-stream' } });
}

describe('Anthropic AI service', () => {
  it('streams a tutor reply with fallbacks and a cached system prompt', async () => {
    const { f, calls } = stubFetch(() => sseBody(['Xin ', 'chào']));
    const ai = createAnthropicAi({ apiKey: 'test', fetch: f });
    const pieces: string[] = [];
    const out = await ai.chat({ history: [{ role: 'user', content: '你好' }], onText: (t) => pieces.push(t) });
    expect(pieces.join('')).toBe('Xin chào');
    expect(out).toEqual({ text: 'Xin chào', usage: { model: 'claude-opus-5-5', inputTokens: 12, outputTokens: 7 } });
    const req = calls[0]!;
    expect(req.body).toMatchObject({ model: 'claude-opus-5-5', stream: true, fallbacks: 'default', output_config: { effort: 'medium' } });
    expect((req.body.system as { cache_control?: unknown }[])[0]!.cache_control).toEqual({ type: 'ephemeral' });
    expect(req.headers.get('anthropic-beta')).toContain('server-side-fallback-2026-07-01');
  });

  it('asks for structured output when explaining a word', async () => {
    const result = { meaningsVi: ['học tập'], hanViet: 'học tập', usageVi: 'Động từ.', examples: [{ chinese: '我学习中文。', pinyin: 'Wǒ xuéxí Zhōngwén.', vi: 'Tôi học tiếng Trung.' }] };
    const { f, calls } = stubFetch(() => json(message([{ type: 'text', text: JSON.stringify(result) }])));
    const ai = createAnthropicAi({ apiKey: 'test', model: 'claude-sonnet-5-5', fetch: f });
    const out = await ai.explain({ word: '学习', meanings: ['to learn'] });
    expect(out.result).toEqual(result);
    const cfg = calls[0]!.body.output_config as { format: { type: string } };
    expect(cfg.format.type).toBe('json_schema');
    expect(calls[0]!.body.model).toBe('claude-sonnet-5-5');
  });

  it('reports a refusal instead of returning empty text', async () => {
    const { f } = stubFetch(() => json(message([], 'refusal')));
    const ai = createAnthropicAi({ apiKey: 'test', fetch: f });
    await expect(ai.ocr({ mediaType: 'image/png', data: 'AAAA' })).rejects.toMatchObject({ code: 'ai_refused' });
  });
});
