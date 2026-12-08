import { loadEnv } from './env';
import { createApp } from './app';
import { createSupabaseFactory } from './lib/supabase';

const env = loadEnv();
const app = createApp(env, createSupabaseFactory(env));
app.listen(env.PORT, () => {
  console.log(`API listening on http://localhost:${env.PORT}`);
});
