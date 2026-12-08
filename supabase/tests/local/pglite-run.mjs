// Applies the migrations to an in-memory Postgres (PGlite) and runs the SQL tests.
// Usage: pnpm db:test
import { readdirSync, readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { PGlite } from '@electric-sql/pglite';
import { pg_trgm } from '@electric-sql/pglite/contrib/pg_trgm';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const read = (p) => readFileSync(p, 'utf8').replace(/^\\.*$/gm, ''); // drop psql meta-commands

const db = new PGlite({ extensions: { pg_trgm } });
await db.exec(read(join(root, 'tests/local/shim.sql')));
for (const f of readdirSync(join(root, 'migrations')).filter((f) => f.endsWith('.sql')).sort()) {
  process.stdout.write(`applying ${f}\n`);
  await db.exec(read(join(root, 'migrations', f)));
}
for (const f of readdirSync(join(root, 'tests')).filter((f) => f.endsWith('.sql')).sort()) {
  await db.exec(read(join(root, 'tests', f)));
  process.stdout.write(`passed ${f}\n`);
}
await db.close();
