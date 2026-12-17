import { z } from 'zod';

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(4000),
  CORS_ORIGIN: z.string().default('http://localhost:5173'),
  SUPABASE_URL: z.url(),
  SUPABASE_ANON_KEY: z.string().min(1),
  SUPABASE_SERVICE_ROLE_KEY: z.string().optional(),
  // AI tutor, word explanations and photo OCR. Optional: without a key these features say "not configured".
  ANTHROPIC_API_KEY: z.string().optional(),
  AI_MODEL: z.string().max(80).optional(),
  AI_DAILY_LIMIT: z.coerce.number().int().min(0).max(10000).default(100),
  // Translator page. Uses Claude when ANTHROPIC_API_KEY is set, else the Google Cloud Translation API key.
  TRANSLATE_PROVIDER: z.enum(['auto', 'claude', 'google']).default('auto'),
  TRANSLATE_MODEL: z.string().max(80).optional(),
  TRANSLATE_DAILY_LIMIT: z.coerce.number().int().min(0).max(100000).default(2000),
  GOOGLE_TRANSLATE_API_KEY: z.string().optional(),
});

export type Env = z.infer<typeof envSchema>;

export function loadEnv(source: NodeJS.ProcessEnv = process.env): Env {
  const parsed = envSchema.safeParse(source);
  if (!parsed.success) {
    const issues = parsed.error.issues.map((i) => `  ${i.path.join('.')}: ${i.message}`).join('\n');
    throw new Error(`Invalid environment configuration:\n${issues}`);
  }
  return parsed.data;
}
