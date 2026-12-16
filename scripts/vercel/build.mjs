// Builds the Vercel Build Output API layout (.vercel/output):
//   static/            the Vite web app
//   functions/api.func the Express API bundled into one file
// Run by Vercel via vercel.json "buildCommand". Docs: https://vercel.com/docs/build-output-api
import { execSync } from 'node:child_process';
import { cpSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { build } from 'esbuild';

const out = '.vercel/output';
rmSync(out, { recursive: true, force: true });

// The browser talks to the API on the same origin, so no VITE_API_URL or CORS setup is needed.
execSync('pnpm --filter @clp/web build', { stdio: 'inherit' });
cpSync('apps/web/dist', `${out}/static`, { recursive: true });

// Run the API next to the database: every request makes a few Supabase calls, so distance adds up.
// Default sin1 (Singapore) matches a Supabase project in ap-southeast-1. Override with API_REGION
// (a Vercel region id, e.g. iad1, hnd1) in Vercel's environment variables if the database lives elsewhere.
const region = process.env.API_REGION || 'sin1';

const fn = `${out}/functions/api.func`;
mkdirSync(fn, { recursive: true });
await build({
  entryPoints: ['apps/api/src/vercel.ts'],
  outfile: `${fn}/index.mjs`,
  bundle: true,
  platform: 'node',
  target: 'node22',
  format: 'esm',
  minify: true, // smaller file, faster cold start
  // Express and friends are CommonJS and call require() for Node built-ins.
  banner: { js: "import { createRequire as __cr } from 'node:module'; const require = __cr(import.meta.url);" },
  logLevel: 'info',
});
writeFileSync(
  `${fn}/.vc-config.json`,
  JSON.stringify({ runtime: 'nodejs22.x', handler: 'index.mjs', launcherType: 'Nodejs', shouldAddHelpers: false, maxDuration: 30, regions: [region] }, null, 2),
);

writeFileSync(
  `${out}/config.json`,
  JSON.stringify(
    {
      version: 3,
      routes: [
        { src: '^/assets/(.*)$', headers: { 'cache-control': 'public, max-age=31536000, immutable' }, continue: true },
        // The service worker and its manifest must always be checked for updates.
        { src: '^/(sw\\.js|workbox-[^/]+\\.js|manifest\\.webmanifest)$', headers: { 'cache-control': 'public, max-age=0, must-revalidate' }, continue: true },
        { src: '^/(api/.*|health)$', dest: '/api' },
        { handle: 'filesystem' },
        // Client-side routes (react-router) fall back to the SPA shell.
        { src: '^/(.*)$', dest: '/index.html' },
      ],
    },
    null,
    2,
  ),
);
console.log(`Vercel output written to ${out}`);
