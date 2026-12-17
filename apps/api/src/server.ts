import { loadEnv } from './env';
import { createApp } from './app';
import { createSupabaseFactory } from './lib/supabase';
import { createAnthropicAi } from './lib/ai';
import { createTranslator } from './lib/translate';

const env = loadEnv();
const ai = env.ANTHROPIC_API_KEY ? createAnthropicAi({ apiKey: env.ANTHROPIC_API_KEY, model: env.AI_MODEL }) : null;
if (!ai) console.log('ANTHROPIC_API_KEY is not set: AI tutor, explanations and photo OCR are turned off.');
const translator = createTranslator(env);
if (!translator) console.log('Neither ANTHROPIC_API_KEY nor GOOGLE_TRANSLATE_API_KEY is set: the translator is turned off.');
const app = createApp(env, createSupabaseFactory(env), ai, translator);
app.listen(env.PORT, () => {
  console.log(`API listening on http://localhost:${env.PORT}`);
});
