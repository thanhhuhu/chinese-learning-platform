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

export function createApp(env: Pick<Env, 'CORS_ORIGIN' | 'NODE_ENV'>, supabase: SupabaseFactory) {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);
  app.use(helmet());
  app.use(cors({ origin: env.CORS_ORIGIN.split(',').map((s) => s.trim()), credentials: false }));
  app.use(express.json({ limit: '2mb' }));
  if (env.NODE_ENV !== 'test') {
    app.use(rateLimit({ windowMs: 60_000, limit: 300, standardHeaders: 'draft-8', legacyHeaders: false }));
  }

  app.get('/health', (_req, res) => {
    res.json({ ok: true });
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

  app.use('/api/v1', v1);
  app.use(notFoundHandler);
  app.use(errorHandler);
  return app;
}
