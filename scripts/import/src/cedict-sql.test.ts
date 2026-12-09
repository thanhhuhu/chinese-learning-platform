import { describe, expect, it } from 'vitest';
import { chunkSql, mergeEntries, sqlString } from './cedict-sql';

describe('cedict-sql', () => {
  it('quotes strings for SQL', () => {
    expect(sqlString("Down's")).toBe("'Down''s'");
    expect(sqlString(null)).toBe('null');
  });

  it('merges duplicate lines and writes one row per entry', () => {
    const entries = mergeEntries('# c\n學 学 [xue2] /to learn/\n學 学 [xue2] /to study/\n好 好 [hao3] /good/\n');
    expect(entries).toHaveLength(2);
    expect(entries[0]!.glosses).toEqual(['to learn', 'to study']);
    const sql = chunkSql(entries, '2026-01-01', '01-of-01');
    expect(sql).toContain("('學','学','xue2','xué','xue','ㄒㄩㄝˊ','ㄒㄩㄝ',array['to learn','to study']::text[])");
    expect(sql.trim().endsWith('commit;')).toBe(true);
  });
});
