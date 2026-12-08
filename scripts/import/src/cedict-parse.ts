import { pinyinNumberToMark, pinyinSearchKey, pinyinToZhuyin } from '@clp/shared';

export interface CedictEntry {
  traditional: string;
  simplified: string;
  pinyinNumbered: string;
  pinyinMarked: string;
  pinyinPlain: string;
  zhuyin: string;
  zhuyinPlain: string;
  glosses: string[];
}

const LINE = /^(\S+)\s+(\S+)\s+\[([^\]]*)\]\s+\/(.*)\/\s*$/;

/** Parses one CC-CEDICT line. Returns null for comments and malformed lines. */
export function parseCedictLine(line: string): CedictEntry | null {
  if (!line || line.startsWith('#')) return null;
  const m = LINE.exec(line.trim());
  if (!m) return null;
  const [, traditional, simplified, pinyin, rest] = m as unknown as [string, string, string, string, string];
  const glosses = rest.split('/').map((g) => g.trim()).filter(Boolean);
  if (glosses.length === 0) return null;
  const zhuyin = pinyinToZhuyin(pinyin);
  return {
    traditional,
    simplified,
    pinyinNumbered: pinyin,
    pinyinMarked: pinyinNumberToMark(pinyin),
    pinyinPlain: pinyinSearchKey(pinyin),
    zhuyin,
    zhuyinPlain: zhuyin.replace(/[\sˊˇˋ˙]/g, ''),
    glosses,
  };
}

/** Reads the "#! version=" / "#! date=" header lines. */
export function parseCedictHeader(text: string): { version?: string; date?: string } {
  const version = /^#!\s*version=(\S+)/m.exec(text)?.[1];
  const date = /^#!\s*date=(\S+)/m.exec(text)?.[1];
  return { version, date };
}
