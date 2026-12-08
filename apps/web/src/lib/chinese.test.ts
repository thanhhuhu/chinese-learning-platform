import { describe, expect, it } from 'vitest';
import { markedTone, splitPinyin } from './chinese';

describe('splitPinyin', () => {
  it('handles marks and numbers', () => {
    expect(splitPinyin('nǐ hǎo')).toEqual([{ text: 'nǐ', tone: 3 }, { text: 'hǎo', tone: 3 }]);
    expect(splitPinyin('xue2 sheng5')).toEqual([{ text: 'xué', tone: 2 }, { text: 'sheng', tone: 5 }]);
  });
  it('reads tones from marks', () => {
    expect(markedTone('mā')).toBe(1);
    expect(markedTone('lǜ')).toBe(4);
    expect(markedTone('ma')).toBe(5);
  });
});
