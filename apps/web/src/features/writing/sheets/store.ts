import i18n from 'i18next';
import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { DEFAULT_SETTINGS, type SheetSettings, type SheetWord } from './layout';

/**
 * Word lists for printable practice sheets. They are kept in this browser
 * (localStorage), so no database change is needed.
 */
export interface SheetList {
  id: string;
  name: string;
  words: SheetWord[];
  updatedAt: string;
}

export type NewSheetWord = Omit<SheetWord, 'id'>;

interface SheetState {
  lists: SheetList[];
  activeId: string | null;
  settings: SheetSettings;
  createList: (name: string) => string;
  renameList: (id: string, name: string) => void;
  deleteList: (id: string) => void;
  setActive: (id: string) => void;
  /** Adds words to a list (the active one by default), skipping words already in it. Returns how many were added. */
  addWords: (words: NewSheetWord[], listId?: string) => number;
  updateWord: (id: string, patch: Partial<NewSheetWord>) => void;
  removeWord: (id: string) => void;
  moveWord: (id: string, delta: -1 | 1) => void;
  clearWords: () => void;
  setSettings: (patch: Partial<SheetSettings>) => void;
}

const uid = () => (globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2)}`);
const now = () => new Date().toISOString();

function touch(lists: SheetList[], id: string | null, change: (l: SheetList) => SheetList): SheetList[] {
  return lists.map((l) => (l.id === id ? { ...change(l), updatedAt: now() } : l));
}

export const useSheets = create<SheetState>()(
  persist(
    (set, get) => ({
      lists: [],
      activeId: null,
      settings: DEFAULT_SETTINGS,
      createList: (name) => {
        const list: SheetList = { id: uid(), name, words: [], updatedAt: now() };
        set((s) => ({ lists: [list, ...s.lists], activeId: list.id }));
        return list.id;
      },
      renameList: (id, name) => set((s) => ({ lists: touch(s.lists, id, (l) => ({ ...l, name })) })),
      deleteList: (id) =>
        set((s) => {
          const lists = s.lists.filter((l) => l.id !== id);
          return { lists, activeId: s.activeId === id ? (lists[0]?.id ?? null) : s.activeId };
        }),
      setActive: (activeId) => set({ activeId }),
      addWords: (words, listId) => {
        let targetId = listId ?? get().activeId;
        if (!targetId || !get().lists.some((l) => l.id === targetId)) targetId = get().createList(defaultListName());
        let added = 0;
        set((s) => ({
          lists: touch(s.lists, targetId, (l) => {
            const seen = new Set(l.words.map((w) => w.simplified + '|' + w.traditional));
            const fresh: SheetWord[] = [];
            for (const w of words) {
              const key = w.simplified + '|' + w.traditional;
              if (!w.simplified || seen.has(key)) continue;
              seen.add(key);
              fresh.push({ ...w, id: uid() });
            }
            added = fresh.length;
            return { ...l, words: [...l.words, ...fresh] };
          }),
        }));
        return added;
      },
      updateWord: (id, patch) =>
        set((s) => ({ lists: touch(s.lists, s.activeId, (l) => ({ ...l, words: l.words.map((w) => (w.id === id ? { ...w, ...patch } : w)) })) })),
      removeWord: (id) => set((s) => ({ lists: touch(s.lists, s.activeId, (l) => ({ ...l, words: l.words.filter((w) => w.id !== id) })) })),
      moveWord: (id, delta) =>
        set((s) => ({
          lists: touch(s.lists, s.activeId, (l) => {
            const i = l.words.findIndex((w) => w.id === id);
            const j = i + delta;
            if (i < 0 || j < 0 || j >= l.words.length) return l;
            const words = [...l.words];
            [words[i], words[j]] = [words[j]!, words[i]!];
            return { ...l, words };
          }),
        })),
      clearWords: () => set((s) => ({ lists: touch(s.lists, s.activeId, (l) => ({ ...l, words: [] })) })),
      setSettings: (patch) => set((s) => ({ settings: { ...s.settings, ...patch } })),
    }),
    { name: 'clp-practice-sheets', version: 1, merge: (persisted, current) => mergeState(persisted, current) },
  ),
);

function mergeState(persisted: unknown, current: SheetState): SheetState {
  const p = (persisted ?? {}) as Partial<SheetState>;
  return { ...current, ...p, settings: { ...DEFAULT_SETTINGS, ...(p.settings ?? {}) } };
}

export function defaultListName() {
  return i18n.t('sheets.defaultName', { date: new Date().toLocaleDateString(i18n.language) });
}

export function useActiveList(): SheetList | null {
  return useSheets((s) => s.lists.find((l) => l.id === s.activeId) ?? null);
}
