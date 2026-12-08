import { describe, expect, it } from 'vitest';
import { sanitizeFilterValue, toCsv } from './text';

describe('sanitizeFilterValue', () => {
  it('strips PostgREST filter syntax', () => {
    expect(sanitizeFilterValue('a,b)or(id.eq.1')).toBe('a b or id.eq.1');
  });
});

describe('toCsv', () => {
  it('quotes values with commas and starts with a BOM', () => {
    const csv = toCsv([{ a: '你好, world', b: ['x', 'y'] }], ['a', 'b']);
    expect(csv).toBe('﻿a,b\r\n"你好, world",x; y');
  });
});
