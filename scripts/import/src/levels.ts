/**
 * Loads HSK 2.0, HSK 3.0 and (optionally) TOCFL word lists into exam_words,
 * links them to dictionary entries and tags those entries in word_levels.
 * See levels-parse.ts for sources and licenses.
 *
 * Usage:
 *   pnpm --filter @clp/import levels                 # HSK 2.0 + 3.0
 *   pnpm --filter @clp/import levels -- --tocfl      # also TOCFL (license not stated, see README)
 *   pnpm --filter @clp/import levels -- --hsk-file complete.json --tocfl-file tocfl.csv
 * Run the CC-CEDICT import first so words link to dictionary entries (optional).
 */
import { readFile } from 'node:fs/promises';
import { createClient } from '@supabase/supabase-js';
import { pinyinSearchKey } from '@clp/shared';
import { HSK_COMPLETE_URL, TOCFL_URL, parseHskComplete, parseTocflCsv, type ExamWordRow } from './levels-parse';

const BATCH = 500;
const LOOKUP_BATCH = 100;

function arg(name: string): string | undefined {
  const i = process.argv.indexOf(name);
  return i >= 0 ? process.argv[i + 1] : undefined;
}

async function load(url: string, file?: string): Promise<string> {
  if (file) return readFile(file, 'utf8');
  console.log(`Downloading ${url}`);
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Download failed: ${res.status} ${res.statusText}`);
  return res.text();
}

async function main() {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error('Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY (see .env.example)');
  const db = createClient(url, key, { auth: { persistSession: false } });

  const rows: ExamWordRow[] = parseHskComplete(await load(HSK_COMPLETE_URL, arg('--hsk-file')));
  if (process.argv.includes('--tocfl') || arg('--tocfl-file')) rows.push(...parseTocflCsv(await load(TOCFL_URL, arg('--tocfl-file'))));
  console.log(`Parsed ${rows.length} words`);

  let linked = 0;
  for (let i = 0; i < rows.length; i += BATCH) {
    const chunk = rows.slice(i, i + BATCH);
    // Link to dictionary entries with the same Simplified form and Pinyin
    const simp = [...new Set(chunk.map((r) => r.simplified))];
    // Look up in small groups: a long .in() list overflows the request URL / header limit.
    const byKey = new Map<string, number>();
    for (let j = 0; j < simp.length; j += LOOKUP_BATCH) {
      const { data: entries, error: e1 } = await db
        .from('dict_entries')
        .select('id, simplified, pinyin_plain')
        .in('simplified', simp.slice(j, j + LOOKUP_BATCH));
      if (e1) throw e1;
      for (const e of entries ?? []) byKey.set(`${e.simplified}|${e.pinyin_plain}`, e.id as number);
    }
    const withIds = chunk.map((r) => ({ ...r, entry_id: byKey.get(`${r.simplified}|${pinyinSearchKey(r.pinyin)}`) ?? null }));
    const { error: e2 } = await db.from('exam_words').upsert(withIds, { onConflict: 'system,simplified,pinyin' });
    if (e2) throw e2;
    const levels = withIds.filter((r) => r.entry_id).map((r) => ({ entry_id: r.entry_id, system: r.system, level: r.level }));
    // One level per entry and system: keep the lowest
    const lowest = new Map<string, (typeof levels)[number]>();
    for (const l of levels) {
      const k = `${l.entry_id}|${l.system}`;
      if (!lowest.has(k) || lowest.get(k)!.level > l.level) lowest.set(k, l);
    }
    if (lowest.size) {
      const { error: e3 } = await db.from('word_levels').upsert([...lowest.values()], { onConflict: 'entry_id,system' });
      if (e3) throw e3;
    }
    linked += levels.length;
    process.stdout.write(`\r${Math.min(i + BATCH, rows.length)} / ${rows.length}`);
  }
  console.log(`\nDone. ${linked} words linked to dictionary entries.`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
