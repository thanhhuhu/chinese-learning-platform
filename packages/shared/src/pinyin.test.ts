import { describe, expect, it } from 'vitest';
import { pinyinNumberToMark, pinyinSearchKey, pinyinToZhuyin, toneOf } from './pinyin';

describe('pinyinNumberToMark', () => {
  it.each([
    ['ni3 hao3', 'nǐ hǎo'],
    ['xie4 xie5', 'xiè xie'],
    ['lu:4 se4', 'lǜ sè'],
    ['nv3', 'nǚ'],
    ['gou3', 'gǒu'],
    ['liu2', 'liú'],
    ['gui4', 'guì'],
    ['Zhong1 guo2', 'Zhōng guó'],
    ['er4', 'èr'],
  ])('%s -> %s', (input, out) => expect(pinyinNumberToMark(input)).toBe(out));
});

describe('pinyinSearchKey', () => {
  it('normalises marks, numbers and spaces to the same key', () => {
    expect(pinyinSearchKey('nǐ hǎo')).toBe('nihao');
    expect(pinyinSearchKey('ni3 hao3')).toBe('nihao');
    expect(pinyinSearchKey('NiHao')).toBe('nihao');
    expect(pinyinSearchKey('lǜ')).toBe('lv');
    expect(pinyinSearchKey('lu:4')).toBe('lv');
  });
});

describe('pinyinToZhuyin', () => {
  it.each([
    ['ni3 hao3', 'ㄋㄧˇ ㄏㄠˇ'],
    ['zhong1 guo2', 'ㄓㄨㄥ ㄍㄨㄛˊ'],
    ['shi4', 'ㄕˋ'],
    ['si1', 'ㄙ'],
    ['xue2 sheng5', 'ㄒㄩㄝˊ ˙ㄕㄥ'],
    ['ju2', 'ㄐㄩˊ'],
    ['lu:4', 'ㄌㄩˋ'],
    ['yi1', 'ㄧ'],
    ['wo3', 'ㄨㄛˇ'],
    ['yuan2', 'ㄩㄢˊ'],
    ['er4', 'ㄦˋ'],
    ['ai4', 'ㄞˋ'],
    ['dui4', 'ㄉㄨㄟˋ'],
    ['jiong3', 'ㄐㄩㄥˇ'],
  ])('%s -> %s', (input, out) => expect(pinyinToZhuyin(input)).toBe(out));
});

describe('toneOf', () => {
  it('reads the tone number', () => {
    expect(toneOf('ma1')).toBe(1);
    expect(toneOf('ma')).toBe(5);
  });
});
