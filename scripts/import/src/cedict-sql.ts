/**
 * Writes CC-CEDICT as plain SQL files for the Supabase SQL Editor, for when
 * the import can't talk to Supabase directly (no service role key on the
 * machine, or no Node there). Each file is one transaction and can be re-run:
 * entries are upserted and their English CC-CEDICT senses replaced, so
 * Vietnamese and editor senses stay.
 *
 * License: CC-CEDICT is CC BY-SA 4.0; the generated SQL is too.
 *
 * Usage:
 *   pnpm --filter @clp/import cedict:sql -- path/to/cedict_ts.u8 [outDir] [entriesPerFile]
 *   (outDir defaults to scripts/import/data/cedict-sql, 8000 entries per file)
 */
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { parseCedictHeader, parseCedictLine, type CedictEntry } from './cedict-parse';

export function sqlString(s: string | null): string {
  return s === null ? 'null' : `'${s.replace(/'/g, "''")}'`;
}

/** Same merge rule as the API importer: one row per trad/simp/pinyin. */
export function mergeEntries(text: string): CedictEntry[] {
  const merged = new Map<string, CedictEntry>();
  for (const line of text.split('\n')) {
    const e = parseCedictLine(line);
    if (!e) continue;
    const k = `${e.traditional}\t${e.simplified}\t${e.pinyinNumbered}`;
    const prev = merged.get(k);
    if (prev) prev.glosses.push(...e.glosses);
    else merged.set(k, e);
  }
  return [...merged.values()];
}

export function chunkSql(entries: CedictEntry[], version: string, part: string): string {
  const rows = entries.map(
    (e) =>
      `(${[e.traditional, e.simplified, e.pinyinNumbered, e.pinyinMarked, e.pinyinPlain, e.zhuyin, e.zhuyinPlain].map(sqlString).join(',')},array[${e.glosses.map(sqlString).join(',')}]::text[])`,
  );
  return `-- CC-CEDICT ${version}, part ${part} (CC BY-SA 4.0, https://cc-cedict.org)
begin;
create temp table _cedict (t text, s text, p text, pm text, pp text, z text, zp text, g text[]) on commit drop;
insert into _cedict values
${rows.join(',\n')};

insert into public.dict_entries (traditional, simplified, pinyin_numbered, pinyin_marked, pinyin_plain, zhuyin, zhuyin_plain, source, source_version)
select t, s, p, pm, pp, z, zp, 'cc_cedict', ${sqlString(version)} from _cedict
on conflict (traditional, simplified, pinyin_numbered) do update set
  pinyin_marked = excluded.pinyin_marked, pinyin_plain = excluded.pinyin_plain,
  zhuyin = excluded.zhuyin, zhuyin_plain = excluded.zhuyin_plain, source_version = excluded.source_version;

delete from public.dict_senses ds
using _cedict c join public.dict_entries de on de.traditional = c.t and de.simplified = c.s and de.pinyin_numbered = c.p
where ds.entry_id = de.id and ds.source = 'cc_cedict';

insert into public.dict_senses (entry_id, position, lang, gloss, source, verified)
select de.id, (g.ord - 1)::smallint, 'en', g.gloss, 'cc_cedict', true
from _cedict c
join public.dict_entries de on de.traditional = c.t and de.simplified = c.s and de.pinyin_numbered = c.p
cross join lateral unnest(c.g) with ordinality as g(gloss, ord);
commit;
`;
}

async function main() {
  const [input, outDir = 'data/cedict-sql', perFileArg] = process.argv.slice(2).filter((a) => a !== '--');
  if (!input) throw new Error('Usage: cedict:sql -- path/to/cedict_ts.u8 [outDir] [entriesPerFile]');
  const perFile = Number(perFileArg ?? 8000);
  const text = await readFile(input, 'utf8');
  const header = parseCedictHeader(text);
  const version = header.date ?? header.version ?? 'unknown';
  const entries = mergeEntries(text);
  const files = Math.ceil(entries.length / perFile);
  await rm(outDir, { recursive: true, force: true });
  await mkdir(outDir, { recursive: true });
  for (let i = 0; i < files; i++) {
    const part = `${String(i + 1).padStart(2, '0')}-of-${String(files).padStart(2, '0')}`;
    await writeFile(join(outDir, `cedict-${part}.sql`), chunkSql(entries.slice(i * perFile, (i + 1) * perFile), version, part));
  }
  console.log(`Wrote ${entries.length} entries (CC-CEDICT ${version}) to ${files} files in ${outDir}`);
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
