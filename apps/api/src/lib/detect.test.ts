import { describe, expect, it } from 'vitest';
import { detectMode, searchKey } from './detect';

describe('detectMode', () => {
  it.each([
    ['你好', 'hanzi'],
    ['學生', 'hanzi'],
    ['ㄋㄧˇ', 'zhuyin'],
    ['xin chào', 'latin'], // ambiguous with Pinyin marks; 'latin' also searches Vietnamese meanings
    ['học sinh', 'vietnamese'],
    ['nǐ hǎo', 'latin'],
    ['hello', 'latin'],
    ['ni3hao3', 'latin'],
  ])('%s -> %s', (q, mode) => expect(detectMode(q)).toBe(mode));
});

describe('searchKey', () => {
  it('builds pinyin and zhuyin keys', () => {
    expect(searchKey('nǐ hǎo', 'latin')).toBe('nihao');
    expect(searchKey('ㄋㄧˇ ㄏㄠˇ', 'zhuyin')).toBe('ㄋㄧㄏㄠ');
    expect(searchKey('你', 'hanzi')).toBe('');
  });
});
