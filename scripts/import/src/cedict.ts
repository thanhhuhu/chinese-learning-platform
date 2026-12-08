/**
 * Imports CC-CEDICT into dict_entries and dict_senses.
 *
 * Source: https://www.mdbg.net/chinese/dictionary?page=cc-cedict
 * License: Creative Commons Attribution-ShareAlike 4.0 (CC BY-SA 4.0).
 * The app must show attribution (see /about/data-sources) and the imported
 * tables stay under the same license.
 *
 * Usage:
 *   pnpm --filter @clp/import cedict                # downloads the latest export
 *   pnpm --filter @clp/import cedict -- path/to/cedict_ts.u8
 */
import { readFile } from 'node:fs/promises';
import { gunzipSync } from 'node:zlib';
import { createClient } from '@supabase/supabase-js';
import { parseCedictHeader, parseCedictLine, type CedictEntry } from './cedict-parse';

const DOWNLOAD_URL = 'https://www.mdbg.net/chinese/export/cedict/cedict_1_0_ts_utf-8_mdbg.txt.gz';
const BATCH = 1000;

async function loadText(path?: string): Promise<string> {
  if (path) return readFile(path, 'utf8');
  console.log(`Downloading ${DOWNLOAD_URL}`);
  const res = await fetch(DOWNLOAD_URL);
  if (!res.ok) throw new Error(`Download failed: ${res.status} ${res.statusText}`);
  return gunzipSync(Buffer.from(await res.arrayBuffer())).toString('utf8');
}

async function main() {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error('Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY (see .env.example)');
  const db = createClient(url, key, { auth: { persistSession: false } });

  const text = await loadText(process.argv[2]);
  const header = parseCedictHeader(text);
  const sourceVersion = header.date ?? header.version ?? 'unknown';

  // Merge duplicate keys (same trad/simp/pinyin can appear on several lines)
  const merged = new Map<string, CedictEntry>();
  for (const line of text.split('\n')) {
    const e = parseCedictLine(line);
    if (!e) continue;
    const k = `${e.traditional}\t${e.simplified}\t${e.pinyinNumbered}`;
    const prev = merged.get(k);
    if (prev) prev.glosses.push(...e.glosses);
    else merged.set(k, e);
  }
  const entries = [...merged.values()];
  console.log(`Parsed ${entries.length} entries (CC-CEDICT ${sourceVersion})`);

  for (let i = 0; i < entries.length; i += BATCH) {
    const chunk = entries.slice(i, i + BATCH);
    const { data, error } = await db
      .from('dict_entries')
      .upsert(
        chunk.map((e) => ({
          traditional: e.traditional,
          simplified: e.simplified,
          pinyin_numbered: e.pinyinNumbered,
          pinyin_marked: e.pinyinMarked,
          pinyin_plain: e.pinyinPlain,
          zhuyin: e.zhuyin,
          zhuyin_plain: e.zhuyinPlain,
          source: 'cc_cedict',
          source_version: sourceVersion,
        })),
        { onConflict: 'traditional,simplified,pinyin_numbered' },
      )
      .select('id, traditional, simplified, pinyin_numbered');
    if (error) throw error;

    const idByKey = new Map(data.map((r) => [`${r.traditional}\t${r.simplified}\t${r.pinyin_numbered}`, r.id as number]));
    const ids = [...idByKey.values()];
    // Replace English CC-CEDICT senses; Vietnamese and editor senses are left alone.
    const del = await db.from('dict_senses').delete().in('entry_id', ids).eq('source', 'cc_cedict');
    if (del.error) throw del.error;
    const senses = chunk.flatMap((e) => {
      const entryId = idByKey.get(`${e.traditional}\t${e.simplified}\t${e.pinyinNumbered}`);
      return entryId === undefined
        ? []
        : e.glosses.map((gloss, position) => ({ entry_id: entryId, position, lang: 'en', gloss, source: 'cc_cedict', verified: true }));
    });
    const ins = await db.from('dict_senses').insert(senses);
    if (ins.error) throw ins.error;
    process.stdout.write(`\r${Math.min(i + BATCH, entries.length)} / ${entries.length}`);
  }
  console.log('\nDone.');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
