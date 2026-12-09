import { describe, expect, it } from 'vitest';
import type { PracticeWord } from '@clp/shared';
import { buildPracticeStats, charactersOf, mapPracticeWord, shuffle, toneConfusions } from './skills';

const word = (simplified: string, traditional = simplified): PracticeWord => ({
  id: simplified, simplified, traditional, pinyin: 'x', audioPath: null, meaningVi: null, meaningEn: null,
});

describe('skills helpers', () => {
  it('lists each character once, in order, skipping non-Han characters', () => {
    const chars = charactersOf([word('你好'), word('好人'), word('T恤')], 'simplified');
    expect(chars.map((c) => c.char)).toEqual(['你', '好', '人', '恤']);
    expect(chars[1]!.word.simplified).toBe('你好');
  });

  it('uses the traditional form when asked', () => {
    expect(charactersOf([word('谢谢', '謝謝')], 'traditional').map((c) => c.char)).toEqual(['謝']);
  });

  it('picks the first Vietnamese and English meanings by position', () => {
    const w = mapPracticeWord({
      id: '1', simplified: '好', traditional: '好', pinyin: 'hǎo', audio_path: null,
      vocabulary_definitions: [{ lang: 'vi', text: 'tốt', position: 1 }, { lang: 'vi', text: 'hay', position: 0 }, { lang: 'en', text: 'good', position: 0 }],
    });
    expect(w).toMatchObject({ meaningVi: 'hay', meaningEn: 'good' });
  });

  it('counts tone confusions', () => {
    expect(toneConfusions([{ expected: '3 3', answer: '2 3' }, { expected: '2', answer: '3' }, { expected: '3', answer: '2' }, { expected: '1', answer: '1' }])).toEqual([
      { expected: 3, answered: 2, count: 2 },
      { expected: 2, answered: 3, count: 1 },
    ]);
  });

  it('builds per-kind and per-day practice stats in the user time zone', () => {
    const now = new Date('2026-12-09T03:00:00Z');
    const stats = buildPracticeStats(
      [
        { kind: 'tone', correct: true, score: null, expected: '1', answer: '1', created_at: '2026-12-08T18:00:00Z' }, // 9 Dec 01:00 in Hanoi
        { kind: 'tone', correct: false, score: null, expected: '4', answer: '1', created_at: '2026-12-08T10:00:00Z' },
        { kind: 'listening', correct: null, score: 80, expected: null, answer: null, created_at: '2026-12-09T01:00:00Z' },
        { kind: 'listening', correct: null, score: 60, expected: null, answer: null, created_at: '2026-12-09T02:00:00Z' },
      ],
      7,
      'Asia/Ho_Chi_Minh',
      now,
    );
    expect(stats.byKind.tone).toEqual({ attempts: 2, correct: 1, scored: 0, averageScore: null });
    expect(stats.byKind.listening.averageScore).toBe(70);
    expect(stats.perDay).toHaveLength(7);
    expect(stats.perDay.at(-1)).toMatchObject({ date: '2026-12-09', tone: 1, listening: 2 });
    expect(stats.perDay.at(-2)).toMatchObject({ date: '2026-12-08', tone: 1 });
    expect(stats.toneConfusions).toEqual([{ expected: 4, answered: 1, count: 1 }]);
  });

  it('shuffles without losing items', () => {
    let seed = 1;
    const random = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    expect(shuffle([1, 2, 3, 4, 5], random).sort()).toEqual([1, 2, 3, 4, 5]);
  });
});
