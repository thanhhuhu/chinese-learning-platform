import Papa from 'papaparse';

export type ImportField =
  | 'simplified' | 'traditional' | 'pinyin' | 'zhuyin' | 'meaningVi' | 'meaningEn'
  | 'partOfSpeech' | 'hskLevel' | 'tocflLevel' | 'notes' | 'example' | 'exampleVi';

export const IMPORT_FIELDS: ImportField[] = [
  'simplified', 'traditional', 'pinyin', 'zhuyin', 'meaningVi', 'meaningEn', 'partOfSpeech', 'hskLevel', 'tocflLevel', 'notes', 'example', 'exampleVi',
];

export interface ParsedTable {
  headers: string[];
  rows: string[][];
}

/** Header aliases (lowercase, no accents) used to guess the column mapping. */
const ALIASES: Record<ImportField, string[]> = {
  simplified: ['simplified', 'gian the', 'giản thể', 'chinese', 'hanzi', 'han tu', 'chữ hán', 'word', 'tu', 'từ', '简体', '词'],
  traditional: ['traditional', 'phon the', 'phồn thể', '繁体', '繁體'],
  pinyin: ['pinyin', 'phien am', 'phiên âm', '拼音'],
  zhuyin: ['zhuyin', 'bopomofo', 'chu am', 'chú âm', '注音'],
  meaningVi: ['meaning_vi', 'vietnamese', 'nghia', 'nghĩa', 'nghia tieng viet', 'nghĩa tiếng việt', 'tiếng việt', 'vi'],
  meaningEn: ['meaning_en', 'english', 'meaning', 'definition', 'nghĩa tiếng anh', 'en'],
  partOfSpeech: ['part_of_speech', 'pos', 'từ loại', 'tu loai', '词性'],
  hskLevel: ['hsk', 'hsk_level', 'hsk level'],
  tocflLevel: ['tocfl', 'tocfl_level', 'tocfl level'],
  notes: ['notes', 'note', 'ghi chú', 'ghi chu'],
  example: ['example', 'câu ví dụ', 'vi du', 'ví dụ', '例句'],
  exampleVi: ['example_vi', 'dịch ví dụ', 'example translation'],
};

export function guessMapping(headers: string[]): Partial<Record<ImportField, number>> {
  const norm = headers.map((h) => h.trim().toLowerCase());
  const out: Partial<Record<ImportField, number>> = {};
  for (const field of IMPORT_FIELDS) {
    const idx = norm.findIndex((h, i) => ALIASES[field].includes(h) && !Object.values(out).includes(i));
    if (idx >= 0) out[field] = idx;
  }
  return out;
}

export function parseCsv(text: string): ParsedTable {
  const res = Papa.parse<string[]>(text.replace(/^﻿/, ''), { skipEmptyLines: 'greedy' });
  if (res.errors.length && !res.data.length) throw new Error(res.errors[0]!.message);
  const [headers = [], ...rows] = res.data;
  return { headers, rows };
}

/** Accepts an array of objects, or { items: [...] } as produced by the app's JSON export. */
export function parseJson(text: string): ParsedTable {
  const data = JSON.parse(text) as unknown;
  const arr = (Array.isArray(data) ? data : (data as { items?: unknown[] }).items) as Record<string, unknown>[] | undefined;
  if (!Array.isArray(arr)) throw new Error('Expected an array of objects');
  // Flatten the app's own export format
  const flat = arr.map((o) => {
    const defs = (o.definitions as { lang: string; text: string }[] | undefined) ?? [];
    return {
      ...o,
      meaning_vi: o.meaning_vi ?? defs.filter((d) => d.lang === 'vi').map((d) => d.text).join('; '),
      meaning_en: o.meaning_en ?? defs.filter((d) => d.lang === 'en').map((d) => d.text).join('; '),
    } as Record<string, unknown>;
  });
  const headers = [...new Set(flat.flatMap((o) => Object.keys(o)))].filter((h) => flat.some((o) => typeof o[h] !== 'object' || o[h] === null));
  const rows = flat.map((o) => headers.map((h) => (o[h] === null || o[h] === undefined ? '' : String(o[h]))));
  return { headers, rows };
}

export function rowsToItems(table: ParsedTable, mapping: Partial<Record<ImportField, number>>) {
  const get = (row: string[], f: ImportField) => (mapping[f] === undefined ? '' : (row[mapping[f]!] ?? '').trim());
  const level = (s: string, max: number) => {
    const n = Number(s.replace(/\D/g, ''));
    return n >= 1 && n <= max ? n : undefined;
  };
  const valid = [];
  let invalid = 0;
  for (const row of table.rows) {
    const simplified = get(row, 'simplified') || get(row, 'traditional');
    const pinyin = get(row, 'pinyin');
    if (!simplified || !pinyin) {
      invalid++;
      continue;
    }
    const split = (s: string) => s.split(/\s*;\s*/).filter(Boolean).slice(0, 10);
    valid.push({
      simplified: simplified.slice(0, 64),
      traditional: (get(row, 'traditional') || simplified).slice(0, 64),
      pinyin: pinyin.slice(0, 200),
      zhuyin: get(row, 'zhuyin') || undefined,
      partOfSpeech: get(row, 'partOfSpeech') || undefined,
      hskLevel: level(get(row, 'hskLevel'), 9),
      tocflLevel: level(get(row, 'tocflLevel'), 7),
      notes: get(row, 'notes') || undefined,
      definitions: [
        ...split(get(row, 'meaningVi')).map((text) => ({ lang: 'vi' as const, text: text.slice(0, 500), source: 'user' as const })),
        ...split(get(row, 'meaningEn')).map((text) => ({ lang: 'en' as const, text: text.slice(0, 500), source: 'user' as const })),
      ],
      examples: get(row, 'example')
        ? [{ chinese: get(row, 'example').slice(0, 300), translationVi: get(row, 'exampleVi') || undefined, source: 'user' as const }]
        : [],
    });
  }
  return { valid, invalid };
}

export const CSV_TEMPLATE =
  '﻿simplified,traditional,pinyin,meaning_vi,meaning_en,hsk,example,example_vi\r\n' +
  '学习,學習,xué xí,học; học tập,to learn; to study,1,我在学习中文。,Tôi đang học tiếng Trung.\r\n';
