import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';
import vi from '@/locales/vi';

export const LANGUAGES = [
  { code: 'vi', label: 'Tiếng Việt' },
  { code: 'en', label: 'English' },
  { code: 'zh', label: '中文' },
] as const;
export type UiLanguage = (typeof LANGUAGES)[number]['code'];

const saved = (() => {
  try {
    return JSON.parse(localStorage.getItem('clp-ui') ?? '{}').state?.language as UiLanguage | undefined;
  } catch {
    return undefined;
  }
})();

// Vietnamese is built in (it is also the fallback); English and Chinese load only when chosen,
// so the first download does not carry three copies of every label.
const loaders: Record<Exclude<UiLanguage, 'vi'>, () => Promise<{ default: unknown }>> = {
  en: () => import('@/locales/en'),
  zh: () => import('@/locales/zh'),
};

void i18n.use(initReactI18next).init({
  resources: { vi: { translation: vi } },
  partialBundledLanguages: true,
  lng: 'vi',
  fallbackLng: 'vi',
  interpolation: { escapeValue: false },
});

/** Loads a language's labels if needed, then switches to it. */
export async function setI18nLanguage(lng: UiLanguage) {
  if (lng !== 'vi' && !i18n.hasResourceBundle(lng, 'translation')) {
    const mod = await loaders[lng]();
    i18n.addResourceBundle(lng, 'translation', mod.default as object, true, true);
  }
  await i18n.changeLanguage(lng);
}

/** Resolves once the saved language is ready; the app renders after this. */
export const i18nReady = setI18nLanguage(saved && saved in loaders ? saved : 'vi').catch(() => undefined);

export default i18n;
