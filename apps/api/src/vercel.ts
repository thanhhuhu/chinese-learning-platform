import type { IncomingMessage, ServerResponse } from 'node:http';
import { loadEnv } from './env';
import { createApp } from './app';
import { createSupabaseFactory } from './lib/supabase';

/** Vercel serverless entry: the same Express app as server.ts, without app.listen(). */
let app: ReturnType<typeof createApp> | undefined;

export default function handler(req: IncomingMessage, res: ServerResponse) {
  if (!app) {
    const env = loadEnv();
    app = createApp(env, createSupabaseFactory(env));
  }
  return app(req as never, res as never);
}
