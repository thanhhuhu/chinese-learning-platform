import { Router } from 'express';
import { z } from 'zod';
import { userSettingsUpdateSchema, type DashboardStats, type UserSettings } from '@clp/shared';
import { ctx } from '../middleware/auth';
import { HttpError, unwrap, unwrapOne } from '../lib/errors';
import type { SupabaseFactory } from '../lib/supabase';

/* eslint-disable @typescript-eslint/no-explicit-any */
function mapSettings(r: Record<string, any>): UserSettings & { onboarded: boolean } {
  return {
    uiLanguage: r.ui_language,
    script: r.script,
    phonetic: r.phonetic,
    toneColors: r.tone_colors,
    targetExam: r.target_exam,
    targetLevel: r.target_level,
    dailyNewWords: r.daily_new_words,
    dailyReviewCards: r.daily_review_cards,
    theme: r.theme,
    gamificationEnabled: r.gamification_enabled,
    timezone: r.timezone,
    desiredRetention: Number(r.desired_retention ?? 0.9),
    dailyXpGoal: r.daily_xp_goal ?? 30,
    reminderEnabled: r.reminder_enabled ?? false,
    reminderTime: String(r.reminder_time ?? '20:00').slice(0, 5),
    onboarded: r.onboarded_at !== null,
  };
}

const SETTINGS_COLUMNS: Record<keyof UserSettings, string> = {
  uiLanguage: 'ui_language',
  script: 'script',
  phonetic: 'phonetic',
  toneColors: 'tone_colors',
  targetExam: 'target_exam',
  targetLevel: 'target_level',
  dailyNewWords: 'daily_new_words',
  dailyReviewCards: 'daily_review_cards',
  theme: 'theme',
  gamificationEnabled: 'gamification_enabled',
  timezone: 'timezone',
  desiredRetention: 'desired_retention',
  dailyXpGoal: 'daily_xp_goal',
  reminderEnabled: 'reminder_enabled',
  reminderTime: 'reminder_time',
};

/** Tables exported for "download my data", in dependency order. */
const EXPORT_TABLES = [
  'profiles', 'user_settings', 'vocabulary', 'vocabulary_definitions', 'vocabulary_examples',
  'vocabulary_tags', 'vocabulary_tag_links', 'folders', 'vocabulary_collections', 'collection_items',
  'study_sessions', 'learning_goals', 'flashcard_decks', 'flashcards', 'review_logs',
  'writing_practice', 'practice_attempts', 'listening_materials',
  'user_grammar', 'reading_materials', 'reading_progress', 'exercise_sessions', 'exercise_answers',
  'ai_conversations', 'ai_messages', 'ai_usage', 'user_achievements', 'planner_tasks',
] as const;

export function meRouter(supabase: SupabaseFactory) {
  const r = Router();

  r.get('/settings', async (req, res) => {
    const { db, userId } = ctx(req);
    let row: Record<string, unknown> | null = unwrap(await db.from('user_settings').select('*').eq('user_id', userId).maybeSingle());
    if (!row) {
      // Users created before the sign-up trigger existed
      row = unwrapOne<Record<string, unknown>>(await db.from('user_settings').insert({ user_id: userId }).select('*').single());
    }
    res.json(mapSettings(row));
  });

  r.patch('/settings', async (req, res) => {
    const { db, userId } = ctx(req);
    const input = userSettingsUpdateSchema.extend({ onboarded: z.boolean().optional() }).parse(req.body);
    const patch: Record<string, unknown> = {};
    for (const [k, col] of Object.entries(SETTINGS_COLUMNS)) {
      const v = (input as Record<string, unknown>)[k];
      if (v !== undefined) patch[col] = v;
    }
    if (input.onboarded) patch.onboarded_at = new Date().toISOString();
    const row = unwrapOne(await db.from('user_settings').update(patch).eq('user_id', userId).select('*').single());
    res.json(mapSettings(row));
  });

  r.get('/profile', async (req, res) => {
    const { db, userId } = ctx(req);
    const row = unwrap(await db.from('profiles').select('display_name, avatar_path').eq('id', userId).maybeSingle()) as
      | { display_name: string | null; avatar_path: string | null }
      | null;
    res.json({ id: userId, email: req.user?.email ?? null, displayName: row?.display_name ?? null, avatarPath: row?.avatar_path ?? null });
  });

  r.patch('/profile', async (req, res) => {
    const { db, userId } = ctx(req);
    const input = z.object({ displayName: z.string().trim().max(80).nullable() }).parse(req.body);
    unwrap(await db.from('profiles').upsert({ id: userId, display_name: input.displayName }));
    res.json({ id: userId, displayName: input.displayName });
  });

  r.get('/dashboard', async (req, res) => {
    const { db, userId } = ctx(req);
    const settings = unwrap(await db.from('user_settings').select('timezone').eq('user_id', userId).maybeSingle()) as { timezone: string } | null;
    const stats = unwrap(await db.rpc('dashboard_stats', { p_tz: settings?.timezone ?? 'Asia/Ho_Chi_Minh' })) as DashboardStats;
    res.json(stats);
  });

  r.post('/study-sessions', async (req, res) => {
    const { db, userId } = ctx(req);
    const input = z
      .object({
        kind: z.enum(['vocabulary', 'dictionary', 'review', 'writing', 'listening', 'reading', 'grammar', 'exercise']),
        startedAt: z.iso.datetime(),
        durationSeconds: z.number().int().min(1).max(4 * 3600),
        itemsDone: z.number().int().min(0).max(10000).default(0),
      })
      .parse(req.body);
    const started = new Date(input.startedAt);
    if (started.getTime() > Date.now() + 60_000) throw new HttpError(400, 'invalid_value', 'startedAt is in the future');
    unwrap(
      await db.from('study_sessions').insert({
        user_id: userId,
        kind: input.kind,
        started_at: started.toISOString(),
        ended_at: new Date(started.getTime() + input.durationSeconds * 1000).toISOString(),
        duration_seconds: input.durationSeconds,
        items_done: input.itemsDone,
      }),
    );
    res.status(201).json({ ok: true });
  });

  // GET /me/export  ("download my data")
  r.get('/export', async (req, res) => {
    const { db, userId } = ctx(req);
    const out: Record<string, unknown[]> = {};
    for (const table of EXPORT_TABLES) {
      const rows: unknown[] = [];
      for (let page = 0; ; page++) {
        let query = db.from(table).select('*');
        // Built-in listening lessons are readable by everyone but are not the user's data
        if (table === 'listening_materials' || table === 'reading_materials') query = query.eq('user_id', userId);
        const batch = unwrap(await query.range(page * 1000, page * 1000 + 999)) as unknown[];
        rows.push(...batch);
        if (batch.length < 1000) break;
      }
      out[table] = rows;
    }
    res.setHeader('Content-Disposition', `attachment; filename="my-data-${new Date().toISOString().slice(0, 10)}.json"`);
    res.json({ exportedAt: new Date().toISOString(), data: out });
  });

  // DELETE /me  (permanently deletes the account and all data)
  r.delete('/', async (req, res) => {
    const { userId } = ctx(req);
    z.object({ confirm: z.literal('DELETE') }).parse(req.body);
    try {
      await supabase.deleteUser(userId);
    } catch (err) {
      throw new HttpError(503, 'unavailable', 'Account deletion is not configured on this server', String(err));
    }
    res.status(204).end();
  });

  return r;
}
