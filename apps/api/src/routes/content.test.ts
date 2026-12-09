import { describe, expect, it } from 'vitest';
import { annotateSentence, joinSyllables, sentencesToText, toSimplified, toTraditional } from '../lib/annotate';
import { gradeReading, grammarLevelForPath, mapExerciseWord, publicReadingQuestions } from './content';

describe('reading annotation', () => {
  const words = new Set(['图书馆', '我们', '一点儿']);
  it('splits words and adds Pinyin and Traditional forms', () => {
    const s = annotateSentence('我们在图书馆看书。', (w) => words.has(w));
    expect(s.tokens.map((t) => t.t)).toEqual(['我们', '在', '图书馆', '看', '书', '。']);
    expect(s.tokens[2]).toEqual({ t: '图书馆', tt: '圖書館', p: 'túshūguǎn' });
    expect(s.traditional).toBe('我們在圖書館看書。');
    expect(s.pinyin).toBe('Wǒmen zài túshūguǎn kàn shū.');
  });

  it('applies tone changes and erhua', () => {
    const s = annotateSentence('便宜一点儿吧。', (w) => words.has(w));
    expect(s.tokens.find((t) => t.t === '一点儿')?.p).toBe('yìdiǎnr');
  });

  it('converts between scripts, Taiwan standard', () => {
    expect(toTraditional('一个中国人')).toBe('一個中國人');
    expect(toSimplified('我們在圖書館')).toBe('我们在图书馆');
  });

  it('joins syllables with an apostrophe before a vowel', () => {
    expect(joinSyllables(['dì', 'èr'])).toBe("dì'èr");
    expect(joinSyllables(['tú', 'shū'])).toBe('túshū');
  });

  it('rebuilds the text from sentences with paragraph breaks', () => {
    const s = (para: number, simplified: string) => ({ para, simplified, traditional: simplified, pinyin: '', tokens: [] });
    expect(sentencesToText([s(0, '你好。'), s(0, '我是兰。'), s(1, '再见。')])).toBe('你好。我是兰。\n\n再见。');
  });
});

describe('content helpers', () => {
  it('grades a reading quiz', () => {
    expect(gradeReading([{ answer: 0 }, { answer: 2 }], [0, 1])).toEqual({ score: 50, results: [{ correct: true, answer: 0 }, { correct: false, answer: 2 }] });
    expect(gradeReading([], [])).toEqual({ score: null, results: [] });
  });

  it('strips answers from reading questions', () => {
    expect(publicReadingQuestions([{ vi: 'a', en: 'b', options: ['x', 'y'], answer: 1 }])).toEqual([{ vi: 'a', en: 'b', options: ['x', 'y'] }]);
  });

  it('maps TOCFL bands to grammar levels', () => {
    expect(grammarLevelForPath('tocfl', 3)).toBe(1);
    expect(grammarLevelForPath('tocfl', 5)).toBe(3);
    expect(grammarLevelForPath('hsk3', 7)).toBe(6);
  });

  it('maps a vocabulary row for exercises', () => {
    const w = mapExerciseWord({
      id: 'v', simplified: '书', traditional: '書', pinyin: 'shū',
      vocabulary_definitions: [{ lang: 'en', text: 'book', position: 0 }, { lang: 'vi', text: 'sách', position: 0 }],
      vocabulary_examples: [{ chinese: '一本书', pinyin: null, translation_vi: 'một quyển sách', translation_en: null }],
    });
    expect(w).toMatchObject({ meaningVi: 'sách', meaningEn: 'book', examples: [{ chinese: '一本书', vi: 'một quyển sách' }] });
  });
});
