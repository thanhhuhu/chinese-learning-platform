import { Router } from 'express';
import { z } from 'zod';
import { pinyin } from 'pinyin-pro';
import {
  ACHIEVEMENTS,
  achievedKeys,
  bestHours,
  buildInsights,
  isHan,
  learningGoalInputSchema,
  levelForXp,
  plannerTaskInputSchema,
  plannerTaskUpdateSchema,
  segmentWords,
  streaks,
  textAnalyzeInputSchema,
  wordCandidates,
  xpForDay,
  type AchievementMetrics,
  type ActivityDay,
  type AnalyticsOverview,
  type CalendarMonth,
  type GamificationSummary,
  type GoalProgress,
  type LearningPatterns,
  type PlannerTask,
  type TextAnalysis,
  type TextWord,
} from '@clp/shared';
import { ctx } from '../middleware/auth';
import { unwrap, unwrapOne } from '../lib/errors';
import { joinSyllables, knownWords, toSimplified, toTraditional } from '../lib/annotate';
import type { Db } from '../lib/supabase';

/* eslint-disable @typescript-eslint/no-explicit-any */
type Row = Record<string, any>;

const DEFAULT_TZ = 'Asia/Ho_Chi_Minh';

export function mapActivity(r: Row): ActivityDay {
  return {
    date: String(r.day).slice(0, 10),
    words: r.words ?? 0,
    reviews: r.reviews ?? 0,
    reviewsCorrect: r.reviews_correct ?? 0,
    writing: r.writing ?? 0,
    writingPassed: r.writing_passed ?? 0,
    practice: r.practice ?? 0,
    practiceCorrect: r.practice_correct ?? 0,
    exercises: r.exercises ?? 0,
    exercisesCorrect: r.exercises_correct ?? 0,
    readings: r.readings ?? 0,
    studySeconds: r.study_seconds ?? 0,
  };
}

export const mapTask = (r: Row): PlannerTask => ({
  id: r.id,
  dueDate: String(r.due_date).slice(0, 10),
  title: r.title,
  kind: r.kind,
  targetMinutes: r.target_minutes ?? null,
  doneAt: r.done_at ?? null,
});

/** Today's date (YYYY-MM-DD) in a time zone. */
export function localDate(tz: string, now = new Date()): string {
  try {
    return new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);
  } catch {
    return new Intl.DateTimeFormat('en-CA', { timeZone: DEFAULT_TZ, year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);
  }
}

const addDays = (date: string, n: number) => new Date(Date.parse(`${date}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);

/**
 * Everything the achievements page shows, from the activity rows. Pure, so it
 * can be tested without a database.
 */
export function buildGamification(
  activity: ActivityDay[],
  extras: Pick<AchievementMetrics, 'masteredWords' | 'perfectExercises' | 'grammarKnown' | 'charactersPassed' | 'aiMessages'>,
  opts: { today: string; dailyGoal: number; enabled: boolean; unlocked: Map<string, string> },
): Omit<GamificationSummary, 'newlyUnlocked'> & { achieved: string[] } {
  const xpByDate = new Map<string, number>();
  let totalXp = 0;
  const sum = { words: 0, reviews: 0, readings: 0, exercisesCorrect: 0 };
  for (const d of activity) {
    const xp = xpForDay(d);
    xpByDate.set(d.date, xp);
    totalXp += xp;
    sum.words += d.words;
    sum.reviews += d.reviews;
    sum.readings += d.readings;
    sum.exercisesCorrect += d.exercisesCorrect;
  }
  const active = activity.filter((d) => xpByDate.get(d.date)! > 0 || d.studySeconds > 0).map((d) => d.date);
  const streak = streaks(active, opts.today);
  const goalDays = [...xpByDate.values()].filter((xp) => xp >= opts.dailyGoal).length;
  const metrics: AchievementMetrics = { totalXp, ...sum, longestStreak: streak.longest, goalDays, ...extras };
  const achieved = achievedKeys(metrics);
  const days: { date: string; xp: number }[] = [];
  for (let i = 364; i >= 0; i--) {
    const date = addDays(opts.today, -i);
    days.push({ date, xp: xpByDate.get(date) ?? 0 });
  }
  return {
    enabled: opts.enabled,
    totalXp,
    todayXp: xpByDate.get(opts.today) ?? 0,
    dailyGoal: opts.dailyGoal,
    level: levelForXp(totalXp),
    streak,
    days,
    metrics,
    achieved,
    achievements: ACHIEVEMENTS.map((a) => ({
      ...a,
      progress: Math.min(1, metrics[a.metric] / a.threshold),
      unlockedAt: opts.unlocked.get(a.key) ?? null,
    })),
  };
}

async function userPrefs(db: Db, userId: string) {
  const s = unwrap(await db.from('user_settings').select('timezone, gamification_enabled, daily_xp_goal').eq('user_id', userId).maybeSingle()) as Row | null;
  return { tz: (s?.timezone as string) ?? DEFAULT_TZ, enabled: s?.gamification_enabled ?? true, dailyGoal: (s?.daily_xp_goal as number) ?? 30 };
}

// --------------------------------------------------------------- gamification

export function gamificationRouter() {
  const r = Router();

  r.get('/summary', async (req, res) => {
    const { db, userId } = ctx(req);
    const prefs = await userPrefs(db, userId);
    const [activity, extras, unlockedRows] = await Promise.all([
      db.rpc('activity_by_day').then(unwrap) as Promise<Row[]>,
      db.rpc('gamification_extras').then(unwrap) as Promise<Row>,
      db.from('user_achievements').select('key, unlocked_at').then(unwrap) as Promise<Row[]>,
    ]);
    const unlocked = new Map((unlockedRows ?? []).map((u) => [u.key as string, u.unlocked_at as string]));
    const summary = buildGamification((activity ?? []).map(mapActivity), {
      masteredWords: Number(extras?.masteredWords ?? 0),
      perfectExercises: Number(extras?.perfectExercises ?? 0),
      grammarKnown: Number(extras?.grammarKnown ?? 0),
      charactersPassed: Number(extras?.charactersPassed ?? 0),
      aiMessages: Number(extras?.aiMessages ?? 0),
    }, { today: localDate(prefs.tz), dailyGoal: prefs.dailyGoal, enabled: prefs.enabled, unlocked });

    const fresh = summary.achieved.filter((k) => !unlocked.has(k));
    if (fresh.length) {
      const now = new Date().toISOString();
      unwrap(await db.from('user_achievements').upsert(fresh.map((key) => ({ user_id: userId, key, unlocked_at: now })), { onConflict: 'user_id,key', ignoreDuplicates: true }));
      for (const a of summary.achievements) if (fresh.includes(a.key)) a.unlockedAt = now;
    }
    const { achieved: _achieved, ...body } = summary;
    res.json({ ...body, newlyUnlocked: fresh } satisfies GamificationSummary);
  });

  return r;
}

// --------------------------------------------------------------- planner

const monthParam = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, 'YYYY-MM');

export function plannerRouter() {
  const r = Router();

  r.get('/goals', async (req, res) => {
    const { db } = ctx(req);
    const rows = unwrap(await db.rpc('goal_progress')) as Row[];
    const items: GoalProgress[] = (rows ?? []).map((g) => ({
      id: g.id, period: g.period, metric: g.metric, target: g.target, current: g.current ?? 0, periodStart: String(g.period_start).slice(0, 10),
    }));
    res.json({ items });
  });

  // PUT /planner/goals  (one goal per period and metric; same pair replaces the target)
  r.put('/goals', async (req, res) => {
    const { db, userId } = ctx(req);
    const g = learningGoalInputSchema.parse(req.body);
    unwrap(await db.from('learning_goals').upsert({ user_id: userId, period: g.period, metric: g.metric, target: g.target }, { onConflict: 'user_id,period,metric' }));
    res.status(204).end();
  });

  r.delete('/goals/:id', async (req, res) => {
    const { db } = ctx(req);
    unwrap(await db.from('learning_goals').delete().eq('id', z.uuid().parse(req.params.id)));
    res.status(204).end();
  });

  r.get('/tasks', async (req, res) => {
    const { db } = ctx(req);
    const { from, to } = z.object({ from: z.iso.date(), to: z.iso.date() }).parse(req.query);
    const rows = unwrap(await db.from('planner_tasks').select('*').gte('due_date', from).lte('due_date', to).order('due_date').order('created_at')) as Row[];
    res.json({ items: rows.map(mapTask) });
  });

  r.post('/tasks', async (req, res) => {
    const { db } = ctx(req);
    const t = plannerTaskInputSchema.parse(req.body);
    const row = unwrapOne<Row>(
      await db.from('planner_tasks').insert({ due_date: t.dueDate, title: t.title, kind: t.kind, target_minutes: t.targetMinutes ?? null }).select('*').single(),
    );
    res.status(201).json(mapTask(row));
  });

  r.patch('/tasks/:id', async (req, res) => {
    const { db } = ctx(req);
    const id = z.uuid().parse(req.params.id);
    const t = plannerTaskUpdateSchema.parse(req.body);
    const patch: Row = {};
    if (t.dueDate !== undefined) patch.due_date = t.dueDate;
    if (t.title !== undefined) patch.title = t.title;
    if (t.kind !== undefined) patch.kind = t.kind;
    if (t.targetMinutes !== undefined) patch.target_minutes = t.targetMinutes;
    if (t.done !== undefined) patch.done_at = t.done ? new Date().toISOString() : null;
    const row = unwrapOne<Row>(await db.from('planner_tasks').update(patch).eq('id', id).select('*').single());
    res.json(mapTask(row));
  });

  r.delete('/tasks/:id', async (req, res) => {
    const { db } = ctx(req);
    unwrap(await db.from('planner_tasks').delete().eq('id', z.uuid().parse(req.params.id)));
    res.status(204).end();
  });

  // GET /planner/calendar?month=YYYY-MM  (activity and tasks for each day of the month)
  r.get('/calendar', async (req, res) => {
    const { db } = ctx(req);
    const month = monthParam.parse(req.query.month);
    const from = `${month}-01`;
    const [y, m] = month.split('-').map(Number) as [number, number];
    const to = new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10);
    const [activity, tasks] = await Promise.all([
      db.rpc('activity_by_day', { p_from: from, p_to: to }).then(unwrap) as Promise<Row[]>,
      db.from('planner_tasks').select('*').gte('due_date', from).lte('due_date', to).order('due_date').order('created_at').then(unwrap) as Promise<Row[]>,
    ]);
    const body: CalendarMonth = {
      month,
      days: (activity ?? []).map(mapActivity).map((d) => ({ ...d, xp: xpForDay(d) })),
      tasks: (tasks ?? []).map(mapTask),
    };
    res.json(body);
  });

  return r;
}

// --------------------------------------------------------------- analytics

export function analyticsRouter() {
  const r = Router();
  r.get('/overview', async (req, res) => {
    const { db } = ctx(req);
    const { days } = z.object({ days: z.coerce.number().int().min(7).max(730).default(90) }).parse(req.query);
    const p = unwrap(await db.rpc('learning_patterns', { p_days: days })) as LearningPatterns;
    const body: AnalyticsOverview = { ...p, days, bestHours: bestHours(p), insights: buildInsights(p) };
    res.json(body);
  });
  return r;
}

// --------------------------------------------------------------- text import

const MAX_WORDS = 400;

/** Words of a text (Simplified), in order of first appearance, with counts. */
export function countWords(text: string, isWord: (w: string) => boolean): { word: string; count: number }[] {
  const counts = new Map<string, number>();
  for (const w of segmentWords(text, isWord)) {
    if (![...w].every(isHan)) continue;
    counts.set(w, (counts.get(w) ?? 0) + 1);
  }
  return [...counts].map(([word, count]) => ({ word, count }));
}

export function textRouter() {
  const r = Router();

  // POST /text/analyze  { text }  → the words of the text, with dictionary data and whether they are in the vocabulary
  r.post('/analyze', async (req, res) => {
    const { db } = ctx(req);
    const { text } = textAnalyzeInputSchema.parse(req.body);
    const simplified = toSimplified(text);
    const known = await knownWords(db, wordCandidates(simplified));
    const counted = countWords(simplified, (w) => known.has(w)).slice(0, MAX_WORDS);
    const words = counted.map((c) => c.word);

    const entries: Row[] = [];
    const exams: Row[] = [];
    const vocab: Row[] = [];
    for (let i = 0; i < words.length; i += 200) {
      const chunk = words.slice(i, i + 200);
      const [e, x, v] = await Promise.all([
        db.from('dict_entries').select('id, simplified, traditional, pinyin_marked, dict_senses(lang, gloss, position)').in('simplified', chunk).order('id').then(unwrap) as Promise<Row[]>,
        db.from('exam_words').select('simplified, system, level').in('simplified', chunk).then(unwrap) as Promise<Row[]>,
        db.from('vocabulary').select('id, simplified').in('simplified', chunk).then(unwrap) as Promise<Row[]>,
      ]);
      entries.push(...(e ?? []));
      exams.push(...(x ?? []));
      vocab.push(...(v ?? []));
    }
    const entryBy = new Map<string, Row>();
    for (const e of entries) if (!entryBy.has(e.simplified)) entryBy.set(e.simplified, e);
    const vocabBy = new Map(vocab.map((v) => [v.simplified as string, v.id as string]));
    const level = (w: string, systems: string[]) => {
      const ls = exams.filter((x) => x.simplified === w && systems.includes(x.system)).map((x) => x.level as number);
      return ls.length ? Math.min(...ls) : null;
    };

    const out: TextWord[] = counted.map(({ word, count }) => {
      const e = entryBy.get(word);
      return {
        word,
        traditional: e?.traditional ?? toTraditional(word),
        pinyin: e?.pinyin_marked ?? joinSyllables(pinyin(word, { type: 'array', toneSandhi: false })),
        count,
        dictEntryId: e?.id ?? null,
        meaningsEn: ((e?.dict_senses ?? []) as Row[])
          .filter((s) => s.lang === 'en')
          .sort((a, b) => a.position - b.position)
          .slice(0, 4)
          .map((s) => s.gloss as string),
        hskLevel: level(word, ['hsk2']) ?? level(word, ['hsk3']),
        tocflLevel: level(word, ['tocfl']),
        vocabularyId: vocabBy.get(word) ?? null,
      };
    });
    const body: TextAnalysis = { characters: [...text].length, hanCharacters: [...text].filter(isHan).length, words: out };
    res.json(body);
  });

  return r;
}
