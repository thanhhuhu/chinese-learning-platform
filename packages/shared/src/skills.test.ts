import { describe, expect, it } from 'vitest';
import {
  builtInToneItems,
  checkHanzi,
  checkPinyin,
  diffHanzi,
  markSyllable,
  parsePinyin,
  tonesOf,
  transcriptScore,
  writingScore,
} from './skills';

describe('writingScore', () => {
  it('gives full marks when every stroke is right first time', () => {
    expect(writingScore([0, 0, 0, 0])).toBe(100);
  });
  it('gives half a stroke for one miss and nothing for two or more', () => {
    expect(writingScore([1, 0, 0, 0])).toBe(88);
    expect(writingScore([2, 0, 0, 0])).toBe(75);
    expect(writingScore([5, 5])).toBe(0);
  });
  it('handles an empty list', () => {
    expect(writingScore([])).toBe(0);
  });
});

describe('parsePinyin', () => {
  it('reads tone marks, tone numbers and ü', () => {
    expect(parsePinyin('nǐ hǎo')).toEqual([{ base: 'ni', tone: 3 }, { base: 'hao', tone: 3 }]);
    expect(parsePinyin('ni3hao3')).toEqual([{ base: 'ni', tone: 3 }, { base: 'hao', tone: 3 }]);
    expect(parsePinyin('lǜ')).toEqual([{ base: 'lü', tone: 4 }]);
    expect(parsePinyin('lu:4 lv4')).toEqual([{ base: 'lü', tone: 4 }, { base: 'lü', tone: 4 }]);
    expect(parsePinyin('xièxie')).toEqual([{ base: 'xie', tone: 4 }, { base: 'xie', tone: 5 }]);
    expect(parsePinyin('Zhōngguó')).toEqual([{ base: 'zhong', tone: 1 }, { base: 'guo', tone: 2 }]);
    expect(parsePinyin('xiān')).toEqual([{ base: 'xian', tone: 1 }]);
    expect(parsePinyin("Xī'ān")).toEqual([{ base: 'xi', tone: 1 }, { base: 'an', tone: 1 }]);
  });
  it('gives the tones of a word', () => {
    expect(tonesOf('xué sheng')).toEqual([2, 5]);
  });
});

describe('checkPinyin', () => {
  it('accepts marks or numbers and ignores spacing', () => {
    expect(checkPinyin('ni3 hao3', 'nǐ hǎo').correct).toBe(true);
    expect(checkPinyin('nǐ hǎo', 'ni3 hao3').correct).toBe(true);
    expect(checkPinyin('xie4 xie5', 'xièxie').correct).toBe(true);
    expect(checkPinyin('xie4 xie', 'xièxie').correct).toBe(true);
  });
  it('checks tones when the answer has them', () => {
    const r = checkPinyin('ni2 hao3', 'nǐ hǎo');
    expect(r.correct).toBe(false);
    expect(r.syllablesCorrect).toBe(true);
    expect(r.perSyllable).toEqual([false, true]);
  });
  it('ignores tones when the answer has none, unless tones are required', () => {
    expect(checkPinyin('nihao', 'nǐ hǎo').correct).toBe(true);
    expect(checkPinyin('ni hao', 'nǐ hǎo', { tones: true }).correct).toBe(false);
  });
  it('rejects the wrong syllables', () => {
    expect(checkPinyin('ni3 hai3', 'nǐ hǎo').correct).toBe(false);
  });
});

describe('Hanzi answers', () => {
  it('accepts either script and ignores punctuation', () => {
    expect(checkHanzi('谢谢！', '谢谢', '謝謝')).toBe(true);
    expect(checkHanzi(' 謝謝 ', '谢谢', '謝謝')).toBe(true);
    expect(checkHanzi('谢', '谢谢', '謝謝')).toBe(false);
    expect(checkHanzi('', '谢谢')).toBe(false);
  });
  it('scores a transcript by edit distance', () => {
    expect(transcriptScore('我叫李明。你呢？', '我叫李明。你呢？')).toBe(100);
    expect(transcriptScore('我叫李明你', '我叫李明。你呢？')).toBe(83);
    expect(transcriptScore('', '你好')).toBe(0);
    expect(transcriptScore('認識你很高興', '认识你很高兴', '認識你很高興')).toBe(100);
  });
  it('marks which expected characters were heard', () => {
    expect(diffHanzi('我李明', '我叫李明。')).toEqual([
      { char: '我', ok: true },
      { char: '叫', ok: false },
      { char: '李', ok: true },
      { char: '明', ok: true },
      { char: '。', ok: true },
    ]);
  });
});

describe('tone drill', () => {
  it('marks syllables', () => {
    expect(markSyllable('tang', 2)).toBe('táng');
    expect(markSyllable('tong', 1)).toBe('tōng');
    expect(markSyllable('shu', 4)).toBe('shù');
    expect(markSyllable('yi', 3)).toBe('yǐ');
  });
  it('builds one item per set and tone, with matching pinyin', () => {
    const items = builtInToneItems();
    expect(items).toHaveLength(40);
    for (const it of items) expect(tonesOf(it.pinyin)).toEqual(it.tones);
  });
});
