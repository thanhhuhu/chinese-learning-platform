import { pinyinSearchKey } from '@clp/shared';

const CJK = /[㐀-鿿豈-﫿\u{20000}-\u{2ffff}]/u;
const BOPOMOFO = /[㄀-ㄯㆠ-ㆿ]/;
// Letters and tone marks that occur in Vietnamese but never in Pinyin.
const VIETNAMESE = /[đăâêôơưạảãẹẻẽịỉĩọỏõụủũỵỷỹỳýấầẩẫậắằẳẵặếềểễệốồổỗộớờởỡợứừửữự]/i;

export type SearchMode = 'hanzi' | 'pinyin' | 'zhuyin' | 'english' | 'vietnamese' | 'latin';

/** Picks how to search when the user did not choose a mode. */
export function detectMode(q: string): SearchMode {
  if (CJK.test(q)) return 'hanzi';
  if (BOPOMOFO.test(q)) return 'zhuyin';
  if (VIETNAMESE.test(q)) return 'vietnamese';
  return 'latin';
}

export function zhuyinSearchKey(q: string): string {
  return q.replace(/[\sˊˇˋ˙]/g, '');
}

export function searchKey(q: string, mode: SearchMode): string {
  if (mode === 'zhuyin') return zhuyinSearchKey(q);
  if (mode === 'pinyin' || mode === 'latin') return pinyinSearchKey(q);
  return '';
}

export function isCjkChar(ch: string): boolean {
  return CJK.test(ch);
}
