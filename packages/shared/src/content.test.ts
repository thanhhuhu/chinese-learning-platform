import { describe, expect, it } from 'vitest';
import {
  examLevelLabel,
  exerciseSessionInputSchema,
  generateGrammarQuestions,
  generateWordQuestions,
  gradeExercise,
  markTone,
  publicQuestion,
  segmentWords,
  splitSentencesWithParagraphs,
  toneVariants,
  wordCandidates,
  zhuyinOf,
  type ExerciseWord,
} from './content';

const seeded = (seed = 7) => () => ((seed = (seed * 16807) % 2147483647) / 2147483647);

const w = (simplified: string, pinyin: string, meaningVi: string | null, examples: ExerciseWord['examples'] = []): ExerciseWord => ({
  vocabularyId: simplified, simplified, traditional: simplified, pinyin, meaningVi, meaningEn: null, examples,
});
const WORDS = [
  w('你好', 'nǐ hǎo', 'xin chào'),
  w('谢谢', 'xièxie', 'cảm ơn', [{ chinese: '谢谢你！', vi: 'Cảm ơn bạn!' }]),
  w('老师', 'lǎoshī', 'giáo viên'),
  w('学生', 'xuésheng', 'học sinh'),
  w('朋友', 'péngyou', 'bạn bè'),
];

describe('segmentation', () => {
  const dict = new Set(['图书馆', '看书', '手机', '把手', '第二', '上课', '天上', '我们']);
  const isWord = (x: string) => dict.has(x);

  it('splits by longest match and keeps punctuation and Latin apart', () => {
    expect(segmentWords('我们在图书馆看书，OK!', isWord)).toEqual(['我们', '在', '图书馆', '看书', '，', 'OK', '!']);
  });

  it('prefers the backward split when the forward one goes wrong', () => {
    expect(segmentWords('他把手机放在这', isWord)).toEqual(['他', '把', '手机', '放', '在', '这']);
    expect(segmentWords('第二天上课', isWord)).toEqual(['第二', '天', '上课']);
  });

  it('lists word candidates within Han runs only', () => {
    expect(wordCandidates('你好，世界', 3).sort()).toEqual(['世界', '你好']);
  });

  it('splits pasted text into sentences and paragraphs', () => {
    expect(splitSentencesWithParagraphs('你好！我是兰。\n\n\n他是谁？“好！”')).toEqual([
      { text: '你好！', para: 0 },
      { text: '我是兰。', para: 0 },
      { text: '他是谁？', para: 1 },
      { text: '“好！”', para: 1 },
    ]);
  });
});

describe('levels and pinyin helpers', () => {
  it('labels levels', () => {
    expect(examLevelLabel('hsk2', 3)).toBe('HSK 3');
    expect(examLevelLabel('hsk3', 7)).toBe('HSK 3.0 · 7–9');
    expect(examLevelLabel('tocfl', 3)).toBe('TOCFL 入門級 (A1)');
  });

  it('converts marked Pinyin to Zhuyin', () => {
    expect(zhuyinOf('nǐ hǎo')).toBe('ㄋㄧˇ ㄏㄠˇ');
  });

  it('places tone marks on the right vowel', () => {
    expect(markTone('hao', 3)).toBe('hǎo');
    expect(markTone('gui', 4)).toBe('guì');
    expect(markTone('liu', 2)).toBe('liú');
    expect(markTone('lv', 4)).toBe('lǜ');
  });

  it('makes tone variants that differ from the word', () => {
    const v = toneVariants('nǐ hǎo', 3, seeded());
    expect(v.length).toBeGreaterThan(0);
    expect(v).not.toContain('nǐ hǎo');
  });
});

describe('exercise generator', () => {
  it('builds the requested number of questions with valid answers', () => {
    const qs = generateWordQuestions(WORDS, { types: ['meaning', 'reverse', 'pinyin', 'tone', 'typing', 'listen'], count: 12, random: seeded() });
    expect(qs).toHaveLength(12);
    expect(qs.map((q) => q.position)).toEqual([...Array(12).keys()]);
    for (const q of qs) {
      if (q.input === 'choice') {
        expect(q.options!.length).toBeGreaterThanOrEqual(3);
        expect(q.answer.index).toBeGreaterThanOrEqual(0);
        expect(new Set(q.options!.map((o) => o.text)).size).toBe(q.options!.length);
        expect(gradeExercise(q, String(q.answer.index))).toBe(true);
        expect(gradeExercise(q, String((q.answer.index! + 1) % q.options!.length))).toBe(false);
      }
    }
    expect(new Set(qs.map((q) => q.type)).size).toBeGreaterThan(3);
  });

  it('asks fill-in questions only for words with an example', () => {
    const qs = generateWordQuestions(WORDS, { types: ['fill'], count: 5, random: seeded() });
    expect(qs.length).toBeGreaterThan(0);
    expect(qs.every((q) => q.item === '谢谢')).toBe(true);
    expect(qs[0]!.prompt).toMatchObject({ before: '', after: '你！', translation: 'Cảm ơn bạn!' });
  });

  it('never invents meanings: no meaning question without meanings', () => {
    const bare = WORDS.map((x) => ({ ...x, meaningVi: null }));
    expect(generateWordQuestions(bare, { types: ['meaning', 'reverse', 'typing'], count: 5 })).toEqual([]);
  });

  it('accepts typed answers in characters or Pinyin', () => {
    const [q] = generateWordQuestions(WORDS.slice(0, 3), { types: ['typing'], count: 1, random: seeded() });
    const word = WORDS.find((x) => x.simplified === q!.item)!;
    expect(gradeExercise(q!, word.simplified)).toBe(true);
    expect(gradeExercise(q!, word.pinyin)).toBe(true);
    expect(gradeExercise(q!, 'sai')).toBe(false);
  });

  it('hides answers in the public question', () => {
    const [q] = generateWordQuestions(WORDS, { types: ['meaning'], count: 1 });
    const pub = publicQuestion(q!);
    expect(pub).not.toHaveProperty('answer');
    expect(pub).not.toHaveProperty('reveal');
  });

  it('builds grammar questions: order answers in either script, fill by index', () => {
    const qs = generateGrammarQuestions(
      [{ slug: 'ba', titleZh: '把', exercises: [
        { type: 'order', tokens: ['请', '把', '门', '关上'], vi: 'Đóng cửa', en: 'Close the door' },
        { type: 'fill', before: '我', after: '书看完了。', options: ['把', '被'], answer: 0, vi: '', en: '' },
      ] }],
      { count: 5, random: seeded(), toTraditional: (s) => s.replace('门', '門').replace('关', '關') },
    );
    expect(qs).toHaveLength(2);
    const order = qs.find((q) => q.type === 'order')!;
    expect(order.prompt.tokens!.join('')).not.toBe('请把门关上');
    expect(gradeExercise(order, '请把门关上')).toBe(true);
    expect(gradeExercise(order, '請把門關上')).toBe(false); // 請 is not converted by this test stub
    expect(gradeExercise(order, '请把門關上')).toBe(true);
    const fill = qs.find((q) => q.type === 'fill')!;
    expect(gradeExercise(fill, '0')).toBe(true);
  });

  it('requires a source reference where one is needed', () => {
    expect(exerciseSessionInputSchema.safeParse({ source: 'deck' }).success).toBe(false);
    expect(exerciseSessionInputSchema.parse({ source: 'vocabulary' })).toMatchObject({ count: 12 });
  });
});
