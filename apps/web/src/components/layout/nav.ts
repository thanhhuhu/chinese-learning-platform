import {
  BookA, BookMarked, BookOpen, Bot, CalendarDays, Dumbbell, Headphones, Languages, Layers, LayoutDashboard,
  Library, PenLine, Route, ScanText, Settings, SpellCheck, Trophy, type LucideIcon,
} from 'lucide-react';

export interface NavItem {
  key: string;
  to: string;
  icon: LucideIcon;
  /** Roadmap phase in which the section ships. */
  phase: number;
}

export const NAV_ITEMS: NavItem[] = [
  { key: 'dashboard', to: '/', icon: LayoutDashboard, phase: 1 },
  { key: 'vocabulary', to: '/vocabulary', icon: BookMarked, phase: 1 },
  { key: 'collections', to: '/collections', icon: Library, phase: 1 },
  { key: 'dictionary', to: '/dictionary', icon: BookA, phase: 1 },
  { key: 'textImport', to: '/import-text', icon: ScanText, phase: 5 },
  { key: 'flashcards', to: '/flashcards', icon: Layers, phase: 2 },
  { key: 'writing', to: '/writing', icon: PenLine, phase: 3 },
  { key: 'listening', to: '/listening', icon: Headphones, phase: 3 },
  { key: 'reading', to: '/reading', icon: BookOpen, phase: 4 },
  { key: 'grammar', to: '/grammar', icon: SpellCheck, phase: 4 },
  { key: 'exercises', to: '/exercises', icon: Dumbbell, phase: 4 },
  { key: 'paths', to: '/paths', icon: Route, phase: 4 },
  { key: 'tutor', to: '/tutor', icon: Bot, phase: 5 },
  // Statistics moved to the Flashcards page (link there); its menu slot is the translator.
  { key: 'translate', to: '/translate', icon: Languages, phase: 2 },
  { key: 'achievements', to: '/achievements', icon: Trophy, phase: 5 },
  { key: 'planner', to: '/planner', icon: CalendarDays, phase: 5 },
  { key: 'settings', to: '/settings', icon: Settings, phase: 1 },
];

/** Latest roadmap phase that has shipped; later sections show "coming soon". */
export const SHIPPED_PHASE = 5;

/** Shown in the mobile bottom bar. */
export const MOBILE_TABS = ['dashboard', 'vocabulary', 'dictionary', 'flashcards', 'settings'];
