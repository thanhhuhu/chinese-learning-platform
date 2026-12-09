/**
 * Parsers for exam word lists.
 *
 * HSK 2.0 and 3.0: complete-hsk-vocabulary by Yanis Zafirópulos, MIT license
 * (https://github.com/drkameleon/complete-hsk-vocabulary). Its English meanings
 * come from CC-CEDICT (CC BY-SA 4.0). HSK 3.0 levels 7 to 9 are one list,
 * stored as level 7.
 *
 * TOCFL: the 2023 list published by SC-TOP (tocfl.edu.tw), as cleaned CSV in
 * https://github.com/ivankra/tocfl. Neither states a license, so the importer
 * loads it only when asked (--tocfl); see README.
 */
import { pinyinSearchKey, zhuyinOf, type ExamSystem } from '@clp/shared';

export const HSK_COMPLETE_URL = 'https://raw.githubusercontent.com/drkameleon/complete-hsk-vocabulary/main/complete.json';
export const TOCFL_URL = 'https://raw.githubusercontent.com/ivankra/tocfl/master/tocfl-202307.csv';

export interface ExamWordRow {
  system: ExamSystem;
  level: number;
  position: number;
  simplified: string;
  traditional: string;
  pinyin: string;
  zhuyin: string | null;
  part_of_speech: string | null;
  meaning_en: string | null;
  source: string;
}

interface HskEntry {
  simplified: string;
  level: string[];
  frequency?: number;
  pos?: string[];
  forms: { traditional: string; transcriptions: { pinyin: string; bopomofo?: string }; meanings?: string[] }[];
}

/** Drops duplicates of (system, simplified, pinyin), keeping the first. */
function unique(rows: ExamWordRow[]): ExamWordRow[] {
  const seen = new Set<string>();
  return rows.filter((r) => {
    const k = `${r.system}|${r.simplified}|${pinyinSearchKey(r.pinyin)}`;
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
}

/** Rows for HSK 2.0 ("old-N") and HSK 3.0 ("new-N"), most frequent words first in each level. */
export function parseHskComplete(json: string): ExamWordRow[] {
  const entries = JSON.parse(json) as HskEntry[];
  const byLevel = new Map<string, HskEntry[]>();
  for (const e of entries) {
    for (const tag of e.level) {
      const m = /^(old|new)-(\d)$/.exec(tag);
      if (!m) continue; // "newest-N" (2025 draft) is not used yet
      const key = `${m[1] === 'old' ? 'hsk2' : 'hsk3'}:${m[2]}`;
      if (!byLevel.has(key)) byLevel.set(key, []);
      byLevel.get(key)!.push(e);
    }
  }
  const rows: ExamWordRow[] = [];
  for (const [key, list] of byLevel) {
    const [system, level] = key.split(':') as [ExamSystem, string];
    list.sort((a, b) => (a.frequency ?? 1e9) - (b.frequency ?? 1e9) || a.simplified.localeCompare(b.simplified));
    list.forEach((e, position) => {
      const form = e.forms[0];
      if (!form) return;
      const pinyin = form.transcriptions.pinyin.trim();
      rows.push({
        system, level: Number(level), position,
        simplified: e.simplified, traditional: form.traditional || e.simplified,
        pinyin, zhuyin: zhuyinOf(pinyin) || form.transcriptions.bopomofo || null,
        part_of_speech: e.pos?.length ? e.pos.join(',') : null,
        meaning_en: form.meanings?.length ? form.meanings.slice(0, 3).join('; ').slice(0, 300) : null,
        source: 'complete-hsk-vocabulary',
      });
    });
  }
  return unique(rows);
}

/** Minimal CSV parser (quoted fields, doubled quotes). */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i]!;
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') { field += '"'; i++; }
      else if (c === '"') quoted = false;
      else field += c;
    } else if (c === '"') quoted = true;
    else if (c === ',') { row.push(field); field = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      row.push(field); field = '';
      if (row.some((f) => f !== '')) rows.push(row);
      row = [];
    } else field += c;
  }
  row.push(field);
  if (row.some((f) => f !== '')) rows.push(row);
  return rows;
}

const TOCFL_LEVEL: Record<string, number> = { 'L0-1': 1, 'L0-2': 2, L1: 3, L2: 4, L3: 5, L4: 6, L5: 7 };

/** TOCFL level from an ID such as "L0-1001" (Novice 1) or "L3-0042" (Intermediate). */
export function tocflLevel(id: string): number | null {
  const novice = /^L0-([12])/.exec(id);
  if (novice) return TOCFL_LEVEL[`L0-${novice[1]}`] ?? null;
  const m = /^(L[1-5])-/.exec(id);
  return m ? (TOCFL_LEVEL[m[1]!] ?? null) : null;
}

export function parseTocflCsv(text: string): ExamWordRow[] {
  const [header, ...rows] = parseCsv(text);
  if (!header) return [];
  const col = (name: string) => header.indexOf(name);
  const [iId, iTrad, iSimp, iPinyin, iPos] = ['ID', 'Traditional', 'Simplified', 'Pinyin', 'POS'].map(col) as number[];
  const counters = new Map<number, number>();
  const out: ExamWordRow[] = [];
  for (const r of rows) {
    const level = tocflLevel(r[iId!] ?? '');
    if (!level) continue;
    const first = (s: string | undefined) => (s ?? '').split('/')[0]!.trim();
    const simplified = first(r[iSimp!]);
    const pinyin = first(r[iPinyin!]);
    if (!simplified || !pinyin) continue;
    const position = counters.get(level) ?? 0;
    counters.set(level, position + 1);
    out.push({
      system: 'tocfl', level, position,
      simplified, traditional: first(r[iTrad!]) || simplified,
      pinyin, zhuyin: zhuyinOf(pinyin),
      part_of_speech: r[iPos!] || null, meaning_en: null, source: 'tocfl-202307',
    });
  }
  return unique(out);
}
