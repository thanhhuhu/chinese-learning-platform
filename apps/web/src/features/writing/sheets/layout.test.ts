import { describe, expect, it } from 'vitest';
import { blockHeight, FRAME_BOTTOM, FRAME_Y, GAP, PAD, PAGE, paginate, pinyinPerChar, strokeStepLayout, wordChars, wordsPerPage } from './layout';
import { parseTypedWords } from './words';

describe('practice sheet layout', () => {
  it('fits seven one-row words on an A4 page, like the template', () => {
    expect(wordsPerPage(1)).toBe(7);
    for (const rows of [1, 2, 3, 4]) {
      const n = wordsPerPage(rows);
      expect(FRAME_Y + 2 * PAD + n * blockHeight(rows) + (n - 1) * GAP).toBeLessThanOrEqual(PAGE.height - FRAME_BOTTOM);
    }
  });

  it('pages words', () => {
    expect(paginate([1, 2, 3, 4, 5], 2)).toEqual([[1, 2], [3, 4], [5]]);
  });

  it('picks the script and keeps only Chinese characters', () => {
    const w = { simplified: '结婚', traditional: '結婚' };
    expect(wordChars(w, 'traditional')).toEqual(['結', '婚']);
    expect(wordChars(w, 'simplified')).toEqual(['结', '婚']);
    expect(wordChars({ simplified: 'A夢', traditional: '' }, 'traditional')).toEqual(['夢']);
  });

  it('lines pinyin up with characters', () => {
    expect(pinyinPerChar('jié hūn', 2)).toEqual(['jié', 'hūn']);
    expect(pinyinPerChar('jie2 hun1', 2)).toEqual(['jié', 'hūn']);
    expect(pinyinPerChar('jiéhūn', 2)).toBeNull();
  });

  it('shrinks stroke-order glyphs so long characters fit', () => {
    const short = strokeStepLayout(2, [4, 3]);
    const long = strokeStepLayout(2, [30, 3]);
    expect(long.pitch).toBeLessThan(short.pitch);
    expect(11 + 2 + 30 * long.pitch).toBeLessThanOrEqual(long.areaWidth + 0.001);
  });

  it('splits typed words', () => {
    expect(parseTypedWords('結婚, 日子\n親戚 熱鬧、慶祝 abc 結婚')).toEqual(['結婚', '日子', '親戚', '熱鬧', '慶祝']);
    expect(parseTypedWords('我们今天去学校上课')).toEqual(['我们', '今天', '去学', '校上', '课']);
  });
});
