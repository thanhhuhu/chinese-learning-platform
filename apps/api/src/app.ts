import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import { rateLimit } from 'express-rate-limit';
import type { Env } from './env';
import type { SupabaseFactory } from './lib/supabase';
import { requireAuth } from './middleware/auth';
import { errorHandler, notFoundHandler } from './middleware/error';
import { dictionaryRouter } from './routes/dictionary';
import { vocabularyRouter } from './routes/vocabulary';
import { collectionsRouter, foldersRouter, tagsRouter } from './routes/collections';
import { meRouter } from './routes/me';
import { flashcardsRouter } from './routes/flashcards';
import { reviewsRouter } from './routes/reviews';
import { listeningRouter, practiceRouter, writingRouter } from './routes/skills';
import { exercisesRouter, grammarRouter, pathsRouter, readingRouter } from './routes/content';
import { aiRouter } from './routes/ai';
import { analyticsRouter, gamificationRouter, plannerRouter, textRouter } from './routes/assist';
import type { AiService } from './lib/ai';
import { translateRouter } from './routes/translate';
import type { Translator } from './lib/translate';

export function createApp(
  env: Pick<Env, 'CORS_ORIGIN' | 'NODE_ENV'> & Partial<Pick<Env, 'AI_DAILY_LIMIT' | 'TRANSLATE_DAILY_LIMIT'>>,
  supabase: SupabaseFactory,
  ai: AiService | null = null,
  translator: Translator | null = null,
) {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);
  app.use(helmet());
  app.use(cors({ origin: env.CORS_ORIGIN.split(',').map((s) => s.trim()), credentials: false }));
  // Photos for OCR are larger than any other request body.
  const bigJson = express.json({ limit: '8mb' });
  const json = express.json({ limit: '2mb' });
  app.use((req, res, next) => (req.path === '/api/v1/ai/ocr' ? bigJson : json)(req, res, next));
  if (env.NODE_ENV !== 'test') {
    app.use(rateLimit({ windowMs: 60_000, limit: 300, standardHeaders: 'draft-8', legacyHeaders: false }));
  }

  app.get('/health', async (req, res) => {
    if (req.query.check !== 'speed') return res.json({ ok: true });
    // Speed check: where the API runs and how long one tiny database call takes from there.
    // The first call also opens the connection, so the second one is the honest number.
    const ping = async () => {
      const t = performance.now();
      await supabase.anon().from('radicals').select('id').limit(1);
      return Math.round(performance.now() - t);
    };
    const first = await ping();
    const second = await ping();
    res.json({ ok: true, apiRegion: process.env.VERCEL_REGION ?? 'local', dbMsFirst: first, dbMs: second });
  });

  const v1 = express.Router();
  v1.use('/dictionary', dictionaryRouter(supabase));

  const auth = requireAuth(supabase);
  v1.use('/vocabulary', auth, vocabularyRouter());
  v1.use('/collections', auth, collectionsRouter());
  v1.use('/folders', auth, foldersRouter());
  v1.use('/tags', auth, tagsRouter());
  v1.use('/me', auth, meRouter(supabase));
  v1.use('/flashcards', auth, flashcardsRouter());
  v1.use('/reviews', auth, reviewsRouter());
  v1.use('/writing', auth, writingRouter());
  v1.use('/practice', auth, practiceRouter());
  v1.use('/listening', auth, listeningRouter());
  v1.use('/reading', auth, readingRouter());
  v1.use('/grammar', auth, grammarRouter());
  v1.use('/exercises', auth, exercisesRouter());
  v1.use('/paths', auth, pathsRouter());
  v1.use('/ai', auth, aiRouter(ai, env.AI_DAILY_LIMIT ?? 100));
  v1.use('/translate', auth, translateRouter(translator, env.TRANSLATE_DAILY_LIMIT ?? 2000));
  v1.use('/gamification', auth, gamificationRouter());
  v1.use('/planner', auth, plannerRouter());
  v1.use('/analytics', auth, analyticsRouter());
  v1.use('/text', auth, textRouter());

  app.use('/api/v1', v1);
  app.use(notFoundHandler);
  app.use(errorHandler);
  return app;
}
