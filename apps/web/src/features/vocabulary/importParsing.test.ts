import { describe, expect, it } from 'vitest';
import { guessMapping, parseCsv, parseJson, rowsToItems } from './importParsing';

describe('import parsing', () => {
  it('guesses columns from Vietnamese and English headers', () => {
    const t = parseCsv('﻿Giản thể,Pinyin,Nghĩa,english\n你好,nǐ hǎo,xin chào,hello\n');
    const m = guessMapping(t.headers);
    expect(m).toMatchObject({ simplified: 0, pinyin: 1, meaningVi: 2, meaningEn: 3 });
    const { valid, invalid } = rowsToItems(t, m);
    expect(invalid).toBe(0);
    expect(valid[0]).toMatchObject({
      simplified: '你好',
      traditional: '你好',
      pinyin: 'nǐ hǎo',
      definitions: [
        { lang: 'vi', text: 'xin chào' },
        { lang: 'en', text: 'hello' },
      ],
    });
  });

  it('skips rows without characters or pinyin', () => {
    const t = parseCsv('simplified,pinyin\n你好,\n,hao3\n好,hao3\n');
    const { valid, invalid } = rowsToItems(t, guessMapping(t.headers));
    expect(valid).toHaveLength(1);
    expect(invalid).toBe(2);
  });

  it("reads the app's own JSON export", () => {
    const t = parseJson(JSON.stringify({ items: [{ simplified: '学', traditional: '學', pinyin: 'xué', definitions: [{ lang: 'vi', text: 'học' }] }] }));
    const { valid } = rowsToItems(t, guessMapping(t.headers));
    expect(valid[0]).toMatchObject({ simplified: '学', traditional: '學', definitions: [{ lang: 'vi', text: 'học' }] });
  });
});
