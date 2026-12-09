/**
 * Claude, through the official Anthropic SDK. Everything the AI writes is
 * labelled as AI output by the callers and is never stored as dictionary data.
 *
 * Configuration (all optional; without a key the AI features report
 * "not configured" and the rest of the app works as before):
 *   ANTHROPIC_API_KEY  key from the Claude Console
 *   AI_MODEL           defaults to claude-opus-5-5
 *   AI_DAILY_LIMIT     AI requests per learner per day (default 100)
 */
import Anthropic from '@anthropic-ai/sdk';
import { betaZodOutputFormat } from '@anthropic-ai/sdk/helpers/beta/zod';
import { aiExplanationSchema, type AiExplainInput, type AiExplanation } from '@clp/shared';
import { HttpError } from './errors';

export interface AiUsage {
  model: string;
  inputTokens: number;
  outputTokens: number;
}

export interface ChatTurn {
  role: 'user' | 'assistant';
  content: string;
}

export interface AiService {
  readonly model: string;
  /** Streams a tutor reply; onText receives each piece of text as it arrives. */
  chat(opts: { history: ChatTurn[]; onText: (text: string) => void; signal?: AbortSignal }): Promise<{ text: string; usage: AiUsage }>;
  /** Vietnamese meanings, usage and examples for one word. */
  explain(input: AiExplainInput): Promise<{ result: AiExplanation; usage: AiUsage }>;
  /** Text read from a photo or scan. */
  ocr(image: { mediaType: 'image/jpeg' | 'image/png' | 'image/webp' | 'image/gif'; data: string }): Promise<{ text: string; usage: AiUsage }>;
}

export const DEFAULT_AI_MODEL = 'claude-opus-5-5';

/** On a policy decline the API retries the same request on a fallback model chosen by refusal category. */
const FALLBACK = { betas: ['server-side-fallback-2026-07-01'] as Anthropic.Beta.AnthropicBeta[], fallbacks: 'default' as const };

export const TUTOR_SYSTEM = `You are a patient Chinese tutor inside a study app for Vietnamese learners.

- Answer in Vietnamese unless the learner writes in another language; then answer in that language.
- Write Chinese in Simplified characters, and give Traditional in brackets when it differs and matters. Put Pinyin with tone marks after every Chinese word or sentence you introduce, and a Vietnamese meaning.
- Mention the Sino-Vietnamese reading (âm Hán Việt) when it helps the learner remember a word.
- Keep answers short and concrete: a direct answer first, then at most three short examples. Use simple Markdown (bold, lists); no tables wider than three columns.
- When correcting a sentence, show the corrected sentence, then explain each change in one line.
- If you are not sure about a fact (a rare reading, an exam level, a regional usage), say so instead of guessing. You are not a dictionary; do not invent HSK levels.
- Stay on learning Chinese. Politely decline unrelated tasks.`;

const EXPLAIN_SYSTEM = `You explain Chinese words to Vietnamese learners. Be accurate and brief. If a word has several common meanings, list the most common first. Examples must be natural, short (under 15 characters when possible) and use the word itself. Use Simplified characters and Pinyin with tone marks.`;

const OCR_PROMPT = `Transcribe all Chinese text in this image exactly as written, in reading order. Keep the original characters (Simplified or Traditional; do not convert). Put each paragraph or line of a list on its own line, with a blank line between paragraphs. Include punctuation. Leave out page numbers, furigana-style Pinyin printed above characters, and decorative text. Reply with the transcription only; if there is no Chinese text, reply with an empty message.`;

function usageOf(msg: { model: string; usage: { input_tokens: number; output_tokens: number } }): AiUsage {
  return { model: msg.model, inputTokens: msg.usage.input_tokens, outputTokens: msg.usage.output_tokens };
}

function textOf(content: Anthropic.Beta.BetaContentBlock[]): string {
  return content
    .filter((b): b is Anthropic.Beta.BetaTextBlock => b.type === 'text')
    .map((b) => b.text)
    .join('')
    .trim();
}

/** Maps SDK errors to API errors the web app can show. */
export function aiError(err: unknown): HttpError {
  if (err instanceof HttpError) return err;
  if (err instanceof Anthropic.RateLimitError) return new HttpError(429, 'ai_busy', 'The AI service is busy. Try again in a minute.');
  if (err instanceof Anthropic.AuthenticationError || err instanceof Anthropic.PermissionDeniedError) {
    return new HttpError(503, 'ai_unavailable', 'The AI key on the server is not valid.');
  }
  if (err instanceof Anthropic.BadRequestError) return new HttpError(400, 'ai_bad_request', err.message);
  if (err instanceof Anthropic.APIError) return new HttpError(502, 'ai_error', 'The AI service returned an error.', err.message);
  return new HttpError(502, 'ai_error', 'Could not reach the AI service.', String(err));
}

function refused(msg: { stop_reason: string | null }) {
  if (msg.stop_reason === 'refusal') throw new HttpError(422, 'ai_refused', 'The AI declined to answer this request.');
}

export function createAnthropicAi(opts: { apiKey: string; model?: string; fetch?: typeof fetch }): AiService {
  const client = new Anthropic({ apiKey: opts.apiKey, maxRetries: 1, ...(opts.fetch ? { fetch: opts.fetch } : {}) });
  const model = opts.model || DEFAULT_AI_MODEL;

  return {
    model,

    async chat({ history, onText, signal }) {
      const stream = client.beta.messages.stream(
        {
          ...FALLBACK,
          model,
          max_tokens: 8000,
          output_config: { effort: 'medium' },
          system: [{ type: 'text', text: TUTOR_SYSTEM, cache_control: { type: 'ephemeral' } }],
          messages: history.map((m) => ({ role: m.role, content: m.content })),
        },
        { signal },
      );
      stream.on('text', (t) => onText(t));
      const msg = await stream.finalMessage();
      refused(msg);
      return { text: textOf(msg.content), usage: usageOf(msg) };
    },

    async explain(input) {
      const lines = [
        `Word: ${input.word}`,
        input.pinyin ? `Pinyin: ${input.pinyin}` : null,
        input.meanings?.length ? `Dictionary meanings (English, CC-CEDICT): ${input.meanings.join('; ')}` : null,
        input.context ? `Sentence where the learner met it: ${input.context}` : null,
      ].filter(Boolean);
      const msg = await client.beta.messages.parse({
        ...FALLBACK,
        model,
        max_tokens: 4000,
        output_config: { effort: 'low', format: betaZodOutputFormat(aiExplanationSchema) },
        system: EXPLAIN_SYSTEM,
        messages: [{ role: 'user', content: lines.join('\n') }],
      });
      refused(msg);
      if (!msg.parsed_output) throw new HttpError(502, 'ai_error', 'The AI reply could not be read.');
      return { result: msg.parsed_output, usage: usageOf(msg) };
    },

    async ocr(image) {
      const msg = await client.beta.messages.create({
        ...FALLBACK,
        model,
        max_tokens: 8000,
        output_config: { effort: 'low' },
        messages: [
          {
            role: 'user',
            content: [
              { type: 'image', source: { type: 'base64', media_type: image.mediaType, data: image.data } },
              { type: 'text', text: OCR_PROMPT },
            ],
          },
        ],
      });
      refused(msg);
      return { text: textOf(msg.content), usage: usageOf(msg) };
    },
  };
}
