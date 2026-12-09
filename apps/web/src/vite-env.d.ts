/// <reference types="vite/client" />
interface ImportMetaEnv {
  readonly VITE_SUPABASE_URL: string;
  readonly VITE_SUPABASE_ANON_KEY: string;
  readonly VITE_API_URL?: string;
  /** Optional self-hosted stroke data, e.g. "https://example.com/hanzi/{char}.json". */
  readonly VITE_HANZI_DATA_URL?: string;
}
