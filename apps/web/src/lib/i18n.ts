import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';
import vi from '@/locales/vi';
import en from '@/locales/en';
import zh from '@/locales/zh';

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

void i18n.use(initReactI18next).init({
  resources: { vi: { translation: vi }, en: { translation: en }, zh: { translation: zh } },
  lng: saved ?? 'vi',
  fallbackLng: 'vi',
  interpolation: { escapeValue: false },
});

export default i18n;
