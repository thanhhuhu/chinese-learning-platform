/** Removes characters that have meaning inside PostgREST or()/ilike filters. */
export function sanitizeFilterValue(q: string): string {
  return q.replace(/[,()*%\\:"']/g, ' ').trim();
}

export function toCsv(rows: Record<string, unknown>[], columns: string[]): string {
  const esc = (v: unknown) => {
    if (v === null || v === undefined) return '';
    const s = Array.isArray(v) ? v.join('; ') : String(v);
    return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  // BOM so Excel opens UTF-8 Chinese and Vietnamese text correctly
  return '﻿' + [columns.join(','), ...rows.map((r) => columns.map((c) => esc(r[c])).join(','))].join('\r\n');
}
