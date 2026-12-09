import { describe, expect, it } from 'vitest';
import { parseCsv, parseHskComplete, parseTocflCsv, tocflLevel } from './levels-parse';

describe('HSK list parser', () => {
  const json = JSON.stringify([
    { simplified: '爱好', level: ['new-1', 'old-3'], frequency: 4902, pos: ['n', 'v'], forms: [{ traditional: '愛好', transcriptions: { pinyin: 'ài hào', bopomofo: 'ㄞˋ ㄏㄠˋ' }, meanings: ['to like', 'hobby'] }] },
    { simplified: '我', level: ['new-1', 'old-1', 'newest-1'], frequency: 3, forms: [{ traditional: '我', transcriptions: { pinyin: 'wǒ' }, meanings: ['I; me'] }] },
    { simplified: '阿拉伯语', level: ['new-7'], frequency: 27202, forms: [{ traditional: '阿拉伯語', transcriptions: { pinyin: 'Ā lā bó yǔ' }, meanings: [] }] },
  ]);
  const rows = parseHskComplete(json);

  it('maps old-N to HSK 2.0 and new-N to HSK 3.0, ignoring the 2025 draft', () => {
    expect(rows.filter((r) => r.system === 'hsk3' && r.level === 1).map((r) => r.simplified)).toEqual(['我', '爱好']);
    expect(rows.find((r) => r.system === 'hsk2' && r.simplified === '爱好')).toMatchObject({ level: 3, traditional: '愛好', zhuyin: 'ㄞˋ ㄏㄠˋ', part_of_speech: 'n,v', meaning_en: 'to like; hobby' });
    expect(rows.find((r) => r.simplified === '阿拉伯语')).toMatchObject({ system: 'hsk3', level: 7, meaning_en: null });
    expect(rows).toHaveLength(5);
  });

  it('orders words in a level by frequency', () => {
    expect(rows.filter((r) => r.system === 'hsk3' && r.level === 1).map((r) => r.position)).toEqual([0, 1]);
  });

  it('derives Zhuyin when the list has none', () => {
    expect(rows.find((r) => r.simplified === '我')!.zhuyin).toBe('ㄨㄛˇ');
  });
});

describe('TOCFL list parser', () => {
  it('reads levels from IDs', () => {
    expect(tocflLevel('L0-1001')).toBe(1);
    expect(tocflLevel('L0-2034')).toBe(2);
    expect(tocflLevel('L1-0001')).toBe(3);
    expect(tocflLevel('L5-1234')).toBe(7);
    expect(tocflLevel('X')).toBeNull();
  });

  it('parses quoted CSV fields', () => {
    expect(parseCsv('a,"b, ""c""",d\r\n1,2,3\n')).toEqual([['a', 'b, "c"', 'd'], ['1', '2', '3']]);
  });

  it('takes the first variant of each word', () => {
    const csv = 'ID,Traditional,Simplified,Pinyin,POS,Variants\nL0-1002,你/妳,你,nǐ,N,"[{""Traditional"": ""你""}]"\nL1-0001,謝謝,谢谢,xièxie,V,\n';
    expect(parseTocflCsv(csv)).toEqual([
      expect.objectContaining({ system: 'tocfl', level: 1, position: 0, traditional: '你', simplified: '你', pinyin: 'nǐ' }),
      expect.objectContaining({ level: 3, position: 0, simplified: '谢谢', zhuyin: 'ㄒㄧㄝˋ ˙ㄒㄧㄝ' }),
    ]);
  });
});
