import { isHanzi, splitPinyin } from '@/lib/chinese';

/**
 * Geometry of a printable handwriting sheet, in millimetres on an A4 page.
 * The proportions follow the "Luyện viết từ vựng" template: 12 practice squares
 * across, each word in its own box with a pinyin strip, the model characters,
 * the stroke order of each character, then rows of empty squares.
 */
export const PAGE = { width: 210, height: 297 } as const;
export const COLUMNS = 12;
export const CELL = 14.5;
export const PINYIN_H = 7;
/** Space between two word boxes. */
export const GAP = 1.2;
/** Space between the page frame and the word boxes. */
export const PAD = 1.8;
export const GRID_WIDTH = COLUMNS * CELL;
export const FRAME_X = (PAGE.width - GRID_WIDTH) / 2 - PAD;
export const FRAME_Y = 15;
export const FRAME_BOTTOM = 18;
/** Longest word that fits the left columns of a word box. */
export const MAX_WORD_CHARS = 6;

export type GridStyle = 'tian' | 'mi';
export type GridColor = 'green' | 'red' | 'blue' | 'gray';
export type TraceMode = 'model' | 'row' | 'none';
export type SheetScript = 'simplified' | 'traditional';

export const GRID_COLORS: Record<GridColor, { line: string; guide: string }> = {
  green: { line: '#1fa85a', guide: '#3cc27a' },
  red: { line: '#d9443a', guide: '#e8857e' },
  blue: { line: '#2f6fd6', guide: '#7ea6ea' },
  gray: { line: '#8a8f98', guide: '#b5b9c0' },
};

export interface SheetSettings {
  script: SheetScript;
  gridStyle: GridStyle;
  color: GridColor;
  /** Rows of practice squares under each word. */
  practiceRows: number;
  /** model: one faded copy under each model character (as in the template); row: fill the first row; none: blank. */
  trace: TraceMode;
  showStrokeOrder: boolean;
  showMeaning: boolean;
  /** Printed small above the frame; empty prints nothing. */
  title: string;
}

export const DEFAULT_SETTINGS: SheetSettings = {
  script: 'traditional',
  gridStyle: 'tian',
  color: 'green',
  practiceRows: 1,
  trace: 'model',
  showStrokeOrder: true,
  showMeaning: false,
  title: '',
};

export interface SheetWord {
  id: string;
  simplified: string;
  traditional: string;
  pinyin: string;
  meaning: string;
}

export function wordChars(word: Pick<SheetWord, 'simplified' | 'traditional'>, script: SheetScript): string[] {
  const text = script === 'traditional' ? word.traditional || word.simplified : word.simplified || word.traditional;
  return [...text].filter(isHanzi).slice(0, MAX_WORD_CHARS);
}

/**
 * Pinyin for each character when the syllables line up with the characters,
 * otherwise null (the whole pinyin is then centred over the word).
 */
export function pinyinPerChar(pinyin: string, count: number): string[] | null {
  const syllables = splitPinyin(pinyin.replace(/[,，·'’-]/g, ' ')).map((s) => s.text);
  return syllables.length === count ? syllables : null;
}

export function blockHeight(practiceRows: number) {
  return PINYIN_H + CELL + practiceRows * CELL;
}

export function wordsPerPage(practiceRows: number) {
  const usable = PAGE.height - FRAME_Y - FRAME_BOTTOM - 2 * PAD + GAP;
  return Math.max(1, Math.floor(usable / (blockHeight(practiceRows) + GAP)));
}

export function paginate<T>(items: T[], perPage: number): T[][] {
  const pages: T[][] = [];
  for (let i = 0; i < items.length; i += perPage) pages.push(items.slice(i, i + perPage));
  return pages;
}

/**
 * Size and spacing of the small stroke-order glyphs for one word, so that the
 * longest character still fits on one line of the stroke-order area.
 */
export function strokeStepLayout(charCount: number, strokeCounts: number[], reserveRight = 0) {
  const areaWidth = (COLUMNS - charCount) * CELL - reserveRight;
  const lineHeight = (PINYIN_H + CELL) / Math.max(1, charCount);
  const labelWidth = 11;
  const available = areaWidth - labelWidth - 2;
  const most = Math.max(1, ...strokeCounts);
  const pitch = Math.min(6.4, available / most);
  const size = Math.min(pitch * 0.92, lineHeight * 0.78, 5.8);
  return { areaWidth, lineHeight, labelWidth, pitch, size };
}
