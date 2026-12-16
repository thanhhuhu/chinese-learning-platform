import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { setI18nLanguage, type UiLanguage } from '@/lib/i18n';

export type Theme = 'light' | 'dark' | 'system';
export type Script = 'simplified' | 'traditional';
export type Phonetic = 'pinyin' | 'zhuyin' | 'both';

interface UiState {
  sidebarCollapsed: boolean;
  mobileNavOpen: boolean;
  theme: Theme;
  language: UiLanguage;
  script: Script;
  phonetic: Phonetic;
  toneColors: boolean;
  toggleSidebar: () => void;
  setMobileNav: (open: boolean) => void;
  setTheme: (t: Theme) => void;
  setLanguage: (l: UiLanguage) => void;
  setPreferences: (p: Partial<Pick<UiState, 'script' | 'phonetic' | 'toneColors' | 'theme' | 'language'>>) => void;
}

export function applyTheme(theme: Theme) {
  const dark = theme === 'dark' || (theme === 'system' && window.matchMedia('(prefers-color-scheme: dark)').matches);
  document.documentElement.classList.toggle('dark', dark);
}

export const useUi = create<UiState>()(
  persist(
    (set) => ({
      sidebarCollapsed: false,
      mobileNavOpen: false,
      theme: 'system',
      language: 'vi',
      script: 'simplified',
      phonetic: 'pinyin',
      toneColors: true,
      toggleSidebar: () => set((s) => ({ sidebarCollapsed: !s.sidebarCollapsed })),
      setMobileNav: (open) => set({ mobileNavOpen: open }),
      setTheme: (theme) => {
        applyTheme(theme);
        set({ theme });
      },
      setLanguage: (language) => {
        void setI18nLanguage(language);
        document.documentElement.lang = language;
        set({ language });
      },
      setPreferences: (p) => {
        if (p.theme) applyTheme(p.theme);
        if (p.language) {
          void setI18nLanguage(p.language);
          document.documentElement.lang = p.language;
        }
        set(p);
      },
    }),
    {
      name: 'clp-ui',
      partialize: ({ mobileNavOpen: _ignored, ...rest }) => rest,
    },
  ),
);
