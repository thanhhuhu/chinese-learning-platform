/// <reference types="vite/client" />
/// <reference types="vite-plugin-pwa/client" />
interface ImportMetaEnv {
  readonly VITE_SUPABASE_URL: string;
  readonly VITE_SUPABASE_ANON_KEY: string;
  readonly VITE_API_URL?: string;
  /** Optional self-hosted stroke data, e.g. "https://example.com/hanzi/{char}.json". */
  readonly VITE_HANZI_DATA_URL?: string;
  /** Optional self-hosted Tesseract language data folder (holds chi_sim.traineddata.gz, chi_tra.traineddata.gz). */
  readonly VITE_TESSERACT_LANG_PATH?: string;
  /** Optional self-hosted tesseract.js-core folder. */
  readonly VITE_TESSERACT_CORE_PATH?: string;
}
