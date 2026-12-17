import { describe, expect, it } from 'vitest';
import { achievedKeys, buildInsights, cleanExtractedText, hanShare, levelForXp, streaks, xpForDay, type AchievementMetrics, type LearningPatterns } from './assist';

const zero = { words: 0, reviews: 0, reviewsCorrect: 0, writing: 0, writingPassed: 0, practice: 0, practiceCorrect: 0, exercises: 0, exercisesCorrect: 0, readings: 0 };

describe('xp and levels', () => {
  it('weights effort and correct answers', () => {
    expect(xpForDay({ ...zero, words: 3, reviews: 10, reviewsCorrect: 8, writing: 2, writingPassed: 1, readings: 1 })).toBe(6 + 10 + 8 + 2 + 2 + 10);
  });

  it('levels up on a rising curve', () => {
    expect(levelForXp(0)).toEqual({ level: 1, current: 0, needed: 100 });
    expect(levelForXp(99).level).toBe(1);
    expect(levelForXp(100)).toEqual({ level: 2, current: 0, needed: 125 });
    expect(levelForXp(100 + 125 + 10)).toEqual({ level: 3, current: 10, needed: 150 });
  });
});

describe('streaks', () => {
  it('counts the current run through yesterday and the longest run', () => {
    const days = ['2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04', '2026-12-07', '2026-12-08'];
    expect(streaks(days, '2026-12-09')).toEqual({ current: 2, longest: 4 });
    expect(streaks(days, '2026-12-08')).toEqual({ current: 2, longest: 4 });
    expect(streaks(days, '2026-12-10')).toEqual({ current: 0, longest: 4 });
    expect(streaks([], '2026-12-10')).toEqual({ current: 0, longest: 0 });
  });
});

describe('achievements', () => {
  it('unlocks every rung reached', () => {
    const m: AchievementMetrics = { totalXp: 1200, words: 60, reviews: 0, longestStreak: 7, charactersPassed: 0, readings: 0, exercisesCorrect: 0, perfectExercises: 0, grammarKnown: 0, masteredWords: 0, aiMessages: 0, goalDays: 1 };
    expect(achievedKeys(m)).toEqual(['words_1', 'words_50', 'streak_3', 'streak_7', 'goal_1', 'xp_1000']);
  });
});

describe('text import cleanup', () => {
  it('removes OCR spaces and joins broken lines', () => {
    expect(cleanExtractedText('我 们 在 图书\n馆 看 书 。\n\n第二段')).toBe('我们在图书馆看书。\n\n第二段');
    expect(cleanExtractedText('Hello\nworld')).toBe('Hello world');
    expect(cleanExtractedText('上个周末 ,我和朋友去了 .')).toBe('上个周末，我和朋友去了。');
  });

  it('measures how Chinese a text is', () => {
    expect(hanShare('你好abc')).toBeCloseTo(0.4);
    expect(hanShare('123')).toBe(0);
  });
});

describe('insights', () => {
  const base: LearningPatterns = { reviewsByHour: [], studyByWeekday: [], studyByKind: {}, exercisesByType: [], vocabularyByLevel: [], retentionByMonth: [] };
  it('says nothing when data is thin', () => {
    expect(buildInsights(base)).toEqual([]);
  });
  it('finds the best hour and the weakest exercise type', () => {
    const p = {
      ...base,
      reviewsByHour: [{ hour: 7, total: 100, correct: 92 }, { hour: 23, total: 50, correct: 35 }],
      exercisesByType: [{ type: 'tone', total: 20, correct: 10 }, { type: 'meaning', total: 40, correct: 38 }],
    };
    expect(buildInsights(p)).toEqual([
      { key: 'bestHour', params: { hour: 7, best: 92, worst: 70, worstHour: 23 } },
      { key: 'weakExercise', params: { type: 'tone', pct: 50 } },
    ]);
  });
});

import { vocabularyUpdateSchema } from './schemas';
describe('vocabulary update', () => {
  it('fills in no defaults, so a partial update leaves other fields alone', () => {
    expect(vocabularyUpdateSchema.parse({ isFavorite: true })).toEqual({ isFavorite: true });
    expect(vocabularyUpdateSchema.parse({ definitions: [{ lang: 'vi', text: 'học' }] })).toEqual({ definitions: [{ lang: 'vi', text: 'học', source: 'user' }] });
  });
});

import { userSettingsUpdateSchema } from './schemas';
describe('settings update', () => {
  it('fills in no defaults, so changing one setting keeps the theme', () => {
    expect(userSettingsUpdateSchema.parse({ uiLanguage: 'en' })).toEqual({ uiLanguage: 'en' });
    expect(userSettingsUpdateSchema.parse({ theme: 'dark' })).toEqual({ theme: 'dark' });
  });
});
