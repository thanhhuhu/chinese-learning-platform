import type { IncomingMessage, ServerResponse } from 'node:http';
import { loadEnv } from './env';
import { createApp } from './app';
import { createSupabaseFactory } from './lib/supabase';
import { createAnthropicAi } from './lib/ai';
import { createTranslator } from './lib/translate';

/** Vercel serverless entry: the same Express app as server.ts, without app.listen(). */
let app: ReturnType<typeof createApp> | undefined;

export default function handler(req: IncomingMessage, res: ServerResponse) {
  if (!app) {
    const env = loadEnv();
    const ai = env.ANTHROPIC_API_KEY ? createAnthropicAi({ apiKey: env.ANTHROPIC_API_KEY, model: env.AI_MODEL }) : null;
    app = createApp(env, createSupabaseFactory(env), ai, createTranslator(env));
  }
  return app(req as never, res as never);
}
