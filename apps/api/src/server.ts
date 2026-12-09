import { loadEnv } from './env';
import { createApp } from './app';
import { createSupabaseFactory } from './lib/supabase';
import { createAnthropicAi } from './lib/ai';

const env = loadEnv();
const ai = env.ANTHROPIC_API_KEY ? createAnthropicAi({ apiKey: env.ANTHROPIC_API_KEY, model: env.AI_MODEL }) : null;
if (!ai) console.log('ANTHROPIC_API_KEY is not set: AI tutor, explanations and photo OCR are turned off.');
const app = createApp(env, createSupabaseFactory(env), ai);
app.listen(env.PORT, () => {
  console.log(`API listening on http://localhost:${env.PORT}`);
});
