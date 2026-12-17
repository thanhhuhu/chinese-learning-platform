/**
 * Phase 5 (assist): AI tutor, text import (OCR / PDF), gamification, planner
 * and analytics. Rules that both the API and the web app need live here so
 * the numbers a learner sees are computed one way only.
 */
import { z } from 'zod';
import { isHan } from './content';

// ---------------------------------------------------------------------------
// XP and levels
// ---------------------------------------------------------------------------

/** Activity of one local day, as returned by activity_by_day() in SQL. */
export interface ActivityDay {
  date: string;
  words: number;
  reviews: number;
  reviewsCorrect: number;
  writing: number;
  writingPassed: number;
  practice: number;
  practiceCorrect: number;
  exercises: number;
  exercisesCorrect: number;
  readings: number;
  studySeconds: number;
}

/**
 * XP for each kind of practice. Effort counts, and getting it right counts a
 * little more, so XP cannot be farmed by answering at random.
 */
export const XP_RULES = {
  word: 2, // a word added to the vocabulary
  review: 1, // any flashcard answer
  reviewCorrect: 1, // extra for Hard / Good / Easy
  writing: 1, // a character written
  writingPassed: 2, // extra for a score of 80 or more
  practice: 1, // tone, dictation, pronunciation, listening attempt
  practiceCorrect: 1,
  exercise: 1,
  exerciseCorrect: 1,
  reading: 10, // a reading text finished
} as const;

export function xpForDay(d: Omit<ActivityDay, 'date' | 'studySeconds'>): number {
  return (
    d.words * XP_RULES.word +
    d.reviews * XP_RULES.review +
    d.reviewsCorrect * XP_RULES.reviewCorrect +
    d.writing * XP_RULES.writing +
    d.writingPassed * XP_RULES.writingPassed +
    d.practice * XP_RULES.practice +
    d.practiceCorrect * XP_RULES.practiceCorrect +
    d.exercises * XP_RULES.exercise +
    d.exercisesCorrect * XP_RULES.exerciseCorrect +
    d.readings * XP_RULES.reading
  );
}

/** XP needed to go from `level` to the next: 100, 125, 150, … */
export const xpToNext = (level: number) => 100 + 25 * (level - 1);

export interface LevelInfo {
  level: number;
  /** XP earned inside the current level. */
  current: number;
  /** XP the current level needs in total. */
  needed: number;
}

export function levelForXp(totalXp: number): LevelInfo {
  let level = 1;
  let rest = Math.max(0, Math.floor(totalXp));
  while (rest >= xpToNext(level)) {
    rest -= xpToNext(level);
    level++;
  }
  return { level, current: rest, needed: xpToNext(level) };
}

const DAY_MS = 86_400_000;
const dayNum = (date: string) => Math.round(Date.parse(`${date}T00:00:00Z`) / DAY_MS);

/**
 * Current and longest run of consecutive active days. The current streak still
 * counts when today has no activity yet but yesterday had.
 */
export function streaks(activeDates: string[], today: string): { current: number; longest: number } {
  const days = [...new Set(activeDates.map(dayNum))].sort((a, b) => a - b);
  let longest = 0;
  let run = 0;
  let prev: number | null = null;
  for (const d of days) {
    run = prev !== null && d === prev + 1 ? run + 1 : 1;
    longest = Math.max(longest, run);
    prev = d;
  }
  const set = new Set(days);
  let cursor = dayNum(today);
  if (!set.has(cursor)) cursor -= 1;
  let current = 0;
  while (set.has(cursor)) {
    current++;
    cursor--;
  }
  return { current, longest };
}

// ---------------------------------------------------------------------------
// Achievements
// ---------------------------------------------------------------------------

export interface AchievementMetrics {
  totalXp: number;
  words: number;
  reviews: number;
  longestStreak: number;
  charactersPassed: number;
  readings: number;
  exercisesCorrect: number;
  perfectExercises: number;
  grammarKnown: number;
  masteredWords: number;
  aiMessages: number;
  /** Days on which the daily XP goal was met. */
  goalDays: number;
}

export type AchievementGroup = 'vocabulary' | 'review' | 'streak' | 'writing' | 'reading' | 'exercise' | 'grammar' | 'xp' | 'ai';

export interface AchievementDef {
  key: string;
  group: AchievementGroup;
  metric: keyof AchievementMetrics;
  threshold: number;
}

const ladder = (group: AchievementGroup, metric: keyof AchievementMetrics, prefix: string, steps: number[]): AchievementDef[] =>
  steps.map((threshold) => ({ key: `${prefix}_${threshold}`, group, metric, threshold }));

/** Every badge, in display order. Titles and descriptions are translated in the web app. */
export const ACHIEVEMENTS: AchievementDef[] = [
  ...ladder('vocabulary', 'words', 'words', [1, 50, 200, 500, 1000, 2500]),
  ...ladder('vocabulary', 'masteredWords', 'mastered', [10, 100, 500]),
  ...ladder('review', 'reviews', 'reviews', [100, 1000, 5000, 20000]),
  ...ladder('streak', 'longestStreak', 'streak', [3, 7, 30, 100, 365]),
  ...ladder('streak', 'goalDays', 'goal', [1, 7, 30, 100]),
  ...ladder('writing', 'charactersPassed', 'chars', [10, 100, 500]),
  ...ladder('reading', 'readings', 'reading', [1, 10, 50]),
  ...ladder('exercise', 'exercisesCorrect', 'exercise', [50, 500, 2000]),
  ...ladder('exercise', 'perfectExercises', 'perfect', [1, 10]),
  ...ladder('grammar', 'grammarKnown', 'grammar', [5, 25]),
  ...ladder('xp', 'totalXp', 'xp', [1000, 10000, 50000]),
  ...ladder('ai', 'aiMessages', 'tutor', [1, 50]),
];

export function achievedKeys(m: AchievementMetrics): string[] {
  return ACHIEVEMENTS.filter((a) => m[a.metric] >= a.threshold).map((a) => a.key);
}

export interface AchievementStatus extends AchievementDef {
  progress: number;
  unlockedAt: string | null;
}

export interface GamificationSummary {
  enabled: boolean;
  totalXp: number;
  todayXp: number;
  dailyGoal: number;
  level: LevelInfo;
  streak: { current: number; longest: number };
  /** XP per day for the last 365 days (oldest first), for the heatmap. */
  days: { date: string; xp: number }[];
  achievements: AchievementStatus[];
  /** Keys unlocked by this request, for a toast. */
  newlyUnlocked: string[];
  metrics: AchievementMetrics;
}

// ---------------------------------------------------------------------------
// Planner
// ---------------------------------------------------------------------------

export const plannerTaskKinds = ['review', 'vocabulary', 'writing', 'listening', 'reading', 'grammar', 'exercise', 'custom'] as const;
export type PlannerTaskKind = (typeof plannerTaskKinds)[number];

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'YYYY-MM-DD');

export const plannerTaskInputSchema = z.object({
  dueDate: isoDate,
  title: z.string().trim().min(1).max(200),
  kind: z.enum(plannerTaskKinds).default('custom'),
  targetMinutes: z.number().int().min(1).max(600).nullable().optional(),
});
export type PlannerTaskInput = z.infer<typeof plannerTaskInputSchema>;

export const plannerTaskUpdateSchema = plannerTaskInputSchema.partial().extend({ done: z.boolean().optional() });

export interface PlannerTask {
  id: string;
  dueDate: string;
  title: string;
  kind: PlannerTaskKind;
  targetMinutes: number | null;
  doneAt: string | null;
}

export const goalMetrics = ['new_words', 'review_cards', 'study_minutes', 'writing_minutes', 'listening_minutes', 'reading_minutes'] as const;
export const goalPeriods = ['day', 'week', 'month'] as const;
export const learningGoalInputSchema = z.object({
  period: z.enum(goalPeriods),
  metric: z.enum(goalMetrics),
  target: z.number().int().min(1).max(100000),
});
export type LearningGoalInput = z.infer<typeof learningGoalInputSchema>;

export interface GoalProgress extends LearningGoalInput {
  id: string;
  current: number;
  periodStart: string;
}

export interface CalendarMonth {
  month: string;
  days: (ActivityDay & { xp: number })[];
  tasks: PlannerTask[];
}

export const reminderSettingsSchema = z.object({
  reminderEnabled: z.boolean(),
  reminderTime: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'HH:MM'),
});

// ---------------------------------------------------------------------------
// Analytics
// ---------------------------------------------------------------------------

export interface LearningPatterns {
  reviewsByHour: { hour: number; total: number; correct: number }[];
  studyByWeekday: { weekday: number; seconds: number }[];
  studyByKind: Record<string, number>;
  exercisesByType: { type: string; total: number; correct: number }[];
  vocabularyByLevel: { level: number; total: number; mastered: number }[];
  retentionByMonth: { month: string; total: number; correct: number }[];
}

export interface AnalyticsOverview extends LearningPatterns {
  days: number;
  /** Hours of the day with enough reviews to compare, best accuracy first. */
  bestHours: number[];
  insights: { key: string; params: Record<string, string | number> }[];
}

/**
 * Short, factual observations drawn from the patterns. Each is a translation
 * key plus its numbers; nothing is guessed when the data is thin.
 */
export function buildInsights(p: LearningPatterns): AnalyticsOverview['insights'] {
  const out: AnalyticsOverview['insights'] = [];
  const hours = p.reviewsByHour.filter((h) => h.total >= 20);
  if (hours.length >= 2) {
    const acc = (h: { total: number; correct: number }) => h.correct / h.total;
    const best = [...hours].sort((a, b) => acc(b) - acc(a))[0]!;
    const worst = [...hours].sort((a, b) => acc(a) - acc(b))[0]!;
    if (acc(best) - acc(worst) >= 0.05) {
      out.push({ key: 'bestHour', params: { hour: best.hour, best: Math.round(acc(best) * 100), worst: Math.round(acc(worst) * 100), worstHour: worst.hour } });
    }
  }
  const types = p.exercisesByType.filter((t) => t.total >= 10);
  if (types.length) {
    const weakest = [...types].sort((a, b) => a.correct / a.total - b.correct / b.total)[0]!;
    const pct = Math.round((weakest.correct / weakest.total) * 100);
    if (pct < 80) out.push({ key: 'weakExercise', params: { type: weakest.type, pct } });
  }
  const totalSecs = Object.values(p.studyByKind).reduce((a, b) => a + b, 0);
  if (totalSecs >= 3600) {
    const [topKind, topSecs] = Object.entries(p.studyByKind).sort((a, b) => b[1] - a[1])[0]!;
    const share = Math.round((topSecs / totalSecs) * 100);
    if (share >= 60) out.push({ key: 'unbalanced', params: { kind: topKind, pct: share } });
  }
  const months = p.retentionByMonth.filter((m) => m.total >= 30);
  if (months.length >= 2) {
    const a = months.at(-2)!;
    const b = months.at(-1)!;
    const diff = Math.round((b.correct / b.total - a.correct / a.total) * 100);
    if (Math.abs(diff) >= 3) out.push({ key: diff > 0 ? 'retentionUp' : 'retentionDown', params: { diff: Math.abs(diff), pct: Math.round((b.correct / b.total) * 100) } });
  }
  return out;
}

export function bestHours(p: LearningPatterns, min = 20): number[] {
  return p.reviewsByHour
    .filter((h) => h.total >= min)
    .sort((a, b) => b.correct / b.total - a.correct / a.total)
    .slice(0, 3)
    .map((h) => h.hour);
}

// ---------------------------------------------------------------------------
// AI tutor
// ---------------------------------------------------------------------------

export const aiMessageInputSchema = z.object({
  content: z.string().trim().min(1).max(4000),
});

export const aiConversationInputSchema = z.object({
  title: z.string().trim().min(1).max(120).optional(),
});

export const aiExplainInputSchema = z.object({
  word: z.string().trim().min(1).max(32),
  pinyin: z.string().trim().max(200).optional(),
  /** Meanings already known (CC-CEDICT English), to anchor the explanation. */
  meanings: z.array(z.string().max(300)).max(10).optional(),
  context: z.string().trim().max(500).optional(),
});
export type AiExplainInput = z.infer<typeof aiExplainInputSchema>;

/** What the explain call returns. Every field is AI output, shown as unverified. */
export const aiExplanationSchema = z.object({
  meaningsVi: z.array(z.string()).describe('1 to 4 short Vietnamese meanings, most common first'),
  hanViet: z.string().nullable().describe('Sino-Vietnamese reading of the characters (âm Hán Việt), or null if unsure'),
  usageVi: z.string().describe('One or two sentences in Vietnamese on how the word is used'),
  examples: z
    .array(z.object({ chinese: z.string(), pinyin: z.string(), vi: z.string() }))
    .describe('2 or 3 short, natural example sentences'),
});
export type AiExplanation = z.infer<typeof aiExplanationSchema>;

/** Images up to about 5 MB, as a data URL (JPEG, PNG, WebP or GIF). */
export const aiOcrInputSchema = z.object({
  image: z
    .string()
    .max(7_000_000)
    .regex(/^data:image\/(jpeg|png|webp|gif);base64,[A-Za-z0-9+/=]+$/, 'Expected a base64 image data URL'),
});

export interface AiStatus {
  enabled: boolean;
  model: string | null;
  dailyLimit: number;
  usedToday: number;
}

export interface AiConversation {
  id: string;
  title: string;
  createdAt: string;
  updatedAt: string;
}

export interface AiMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  model: string | null;
  createdAt: string;
}

/** Ready-made prompts for the tutor. The web app fills in {{text}}. */
export const TUTOR_ACTIONS = ['explainWord', 'explainGrammar', 'correct', 'examples', 'translate', 'compare'] as const;
export type TutorAction = (typeof TUTOR_ACTIONS)[number];

// ---------------------------------------------------------------------------
// Text import (OCR, PDF, paste)
// ---------------------------------------------------------------------------

export const textAnalyzeInputSchema = z.object({
  text: z.string().min(1).max(20000),
});

export interface TextWord {
  word: string;
  traditional: string;
  pinyin: string;
  count: number;
  /** First CC-CEDICT entry for the word, if any. */
  dictEntryId: number | null;
  meaningsEn: string[];
  hskLevel: number | null;
  tocflLevel: number | null;
  /** Id of the word in the learner's vocabulary, if it is already there. */
  vocabularyId: string | null;
}

export interface TextAnalysis {
  characters: number;
  hanCharacters: number;
  words: TextWord[];
}

/**
 * Cleans text that came out of OCR or a PDF text layer: removes the spaces
 * OCR puts between Chinese characters, re-joins lines that were broken in the
 * middle of a sentence, and keeps blank lines as paragraph breaks.
 */
export function cleanExtractedText(raw: string): string {
  const lines = raw
    .replace(/\r/g, '')
    .replace(/ |　/g, ' ')
    .split('\n')
    .map((l) => {
      const chars = [...l.trim()];
      // Drop spaces that sit between two Han characters or Han and CJK punctuation
      return chars
        .filter((c, i) => !(c === ' ' && i > 0 && i < chars.length - 1 && isCjk(chars[i - 1]!) && isCjk(chars[i + 1]!)))
        .join('')
        // OCR often reads Chinese commas and stops as ASCII ones
        .replace(/(\p{Script=Han}) ?, ?(?=\p{Script=Han})/gu, '$1，')
        .replace(/(\p{Script=Han}) ?\. ?$/u, '$1。');
    });
  const paras: string[] = [];
  let cur = '';
  for (const line of lines) {
    if (!line) {
      if (cur) paras.push(cur);
      cur = '';
      continue;
    }
    if (!cur) cur = line;
    else {
      // A line break inside a paragraph: no space between Chinese text, one space between Latin words
      const joinHan = isCjk([...cur].at(-1)!) || isCjk([...line][0]!);
      cur += joinHan ? line : ` ${line}`;
    }
  }
  if (cur) paras.push(cur);
  return paras.join('\n\n');
}

const isCjk = (c: string) => isHan(c) || /[　-〿＀-￯]/.test(c);

/** Share of Han characters among the letters of a text (0 to 1). */
export function hanShare(text: string): number {
  const letters = [...text].filter((c) => /[\p{L}]/u.test(c));
  if (!letters.length) return 0;
  return letters.filter(isHan).length / letters.length;
}

// ---------------------------------------------------------------- translator

/** Languages of the Vietnamese ⇄ Chinese translator. */
export const translateLangSchema = z.enum(['vi', 'zh']);
export type TranslateLang = z.infer<typeof translateLangSchema>;

/** Longest text one request translates (about a page). */
export const TRANSLATE_MAX_CHARS = 3000;

export const translateInputSchema = z.object({
  text: z.string().trim().min(1).max(TRANSLATE_MAX_CHARS),
  /** "auto" picks Chinese when the text is mostly Chinese characters. */
  from: z.enum(['vi', 'zh', 'auto']).default('auto'),
});
export type TranslateInput = z.input<typeof translateInputSchema>;

export type TranslateEngine = 'claude' | 'google';

export interface TranslateStatus {
  enabled: boolean;
  engine: TranslateEngine | null;
  model: string | null;
}

export interface TranslateResult {
  text: string;
  from: TranslateLang;
  to: TranslateLang;
  engine: TranslateEngine;
  model: string | null;
  /** When the result is Chinese: the result in Simplified and Traditional, and its Pinyin. */
  simplified?: string;
  traditional?: string;
  pinyin?: string;
  /** When the source is Chinese: its Pinyin. */
  sourcePinyin?: string;
}

/** "zh" when at least a third of the letters are Chinese characters, else "vi". */
export function detectTranslateLang(text: string): TranslateLang {
  let han = 0;
  let letters = 0;
  for (const ch of text) {
    if (/\p{Script=Han}/u.test(ch)) han++;
    if (/\p{L}/u.test(ch)) letters++;
  }
  return letters > 0 && han / letters >= 1 / 3 ? 'zh' : 'vi';
}
