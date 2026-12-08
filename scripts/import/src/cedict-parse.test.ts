import { describe, expect, it } from 'vitest';
import { parseCedictHeader, parseCedictLine } from './cedict-parse';

describe('parseCedictLine', () => {
  it('parses a standard line', () => {
    expect(parseCedictLine('學生 学生 [xue2 sheng5] /student/schoolchild/')).toEqual({
      traditional: '學生',
      simplified: '学生',
      pinyinNumbered: 'xue2 sheng5',
      pinyinMarked: 'xué sheng',
      pinyinPlain: 'xuesheng',
      zhuyin: 'ㄒㄩㄝˊ ˙ㄕㄥ',
      zhuyinPlain: 'ㄒㄩㄝㄕㄥ',
      glosses: ['student', 'schoolchild'],
    });
  });

  it('handles ü written as u:', () => {
    const e = parseCedictLine('綠 绿 [lu:4] /green/')!;
    expect(e.pinyinMarked).toBe('lǜ');
    expect(e.pinyinPlain).toBe('lv');
    expect(e.zhuyin).toBe('ㄌㄩˋ');
  });

  it('skips comments and malformed lines', () => {
    expect(parseCedictLine('# CC-CEDICT')).toBeNull();
    expect(parseCedictLine('garbage')).toBeNull();
  });
});

describe('parseCedictHeader', () => {
  it('reads version and date', () => {
    expect(parseCedictHeader('#! version=1\n#! date=2026-12-01T00:00:00Z\n')).toEqual({ version: '1', date: '2026-12-01T00:00:00Z' });
  });
});
