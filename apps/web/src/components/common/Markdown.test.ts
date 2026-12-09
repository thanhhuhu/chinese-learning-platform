import { describe, expect, it } from 'vitest';
import { parseBlocks } from './Markdown';

describe('AI reply Markdown', () => {
  it('splits paragraphs, headings and lists', () => {
    expect(parseBlocks('### 了\nDùng sau động từ.\n\n- 我吃了。\n- 他走了。\n1. một\n2. hai')).toEqual([
      { kind: 'h', text: '了' },
      { kind: 'p', text: 'Dùng sau động từ.' },
      { kind: 'ul', items: ['我吃了。', '他走了。'] },
      { kind: 'ol', items: ['một', 'hai'] },
    ]);
  });
});
