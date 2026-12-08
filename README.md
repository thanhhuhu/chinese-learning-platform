# Chinese Learning Platform

A Vietnamese-first web app for learning Chinese: dictionary, personal vocabulary notebook, collections, and (from Phase 2) spaced-repetition flashcards. Simplified and Traditional, Pinyin and Zhuyin, HSK and TOCFL.

The full plan (requirements, architecture, schema, design system, roadmap) lives in the project's planning doc.

## Status

**Phase 1 (foundation)** is in this repository:

- App shell: collapsible sidebar, top bar with global search (Ctrl+K), notification center, theme (light / dark / system), language (Tiếng Việt / English / 中文), mobile drawer and bottom tabs.
- Auth with Supabase: email sign-up and sign-in, Google OAuth, password reset, onboarding (script, phonetics, exam goal, daily goal).
- Dashboard from real user data: totals, status breakdown, streak, study time, 7-day activity, recent words, quick actions.
- Dictionary: search by characters, Pinyin with or without tones, Zhuyin, English or Vietnamese meaning; partial and fuzzy matching; entry page with stroke order, character details, other readings; save to vocabulary.
- Vocabulary: list with search, filters, sorting, pagination, favorites, bulk actions; add and edit form (meanings, examples, tags, collections, notes); detail page; CSV / Excel / JSON import with column mapping; CSV and JSON export.
- Collections and tags.
- Settings, "download my data", account deletion, data-source attributions page.

Sections from later phases (flashcards, writing, listening, …) show a "coming soon" page.

## Repository layout

```
apps/web/              React + Vite + TypeScript + Tailwind + shadcn-style components
apps/api/              Express + TypeScript REST API (/api/v1)
packages/shared/       Zod schemas, shared types, Pinyin / Zhuyin utilities
supabase/migrations/   SQL schema, RLS policies, storage bucket
supabase/tests/        RLS isolation tests (run against an in-memory Postgres)
scripts/import/        CC-CEDICT importer
```

## Getting started

Requirements: Node 22+, pnpm 10, and a Supabase project (cloud, or local with the Supabase CLI and Docker).

```bash
pnpm install

# 1. Database: apply migrations to your Supabase project
supabase link --project-ref <your-project-ref>
supabase db push

# 2. Configure environment
cp apps/api/.env.example apps/api/.env          # SUPABASE_URL, SUPABASE_ANON_KEY, SUPABASE_SERVICE_ROLE_KEY
cp apps/web/.env.example apps/web/.env          # VITE_SUPABASE_URL, VITE_SUPABASE_ANON_KEY
cp scripts/import/.env.example scripts/import/.env

# 3. Load the dictionary (about 120k entries, a few minutes)
pnpm --filter @clp/import cedict

# 4. Run
pnpm dev        # web on http://localhost:5173, API on http://localhost:4000
```

For Google sign-in, enable the Google provider in Supabase Auth and add `http://localhost:5173` to the redirect URLs.

## Checks

```bash
pnpm typecheck   # all packages
pnpm test        # unit and API tests (Vitest, Supertest)
pnpm db:test     # applies migrations to an in-memory Postgres and runs the RLS isolation tests
pnpm build
```

## Security model

- The browser signs in with Supabase Auth and sends its access token to the API.
- The API creates a Supabase client **with the caller's token**, so every query runs under Row Level Security. A bug in the API cannot read another user's rows.
- The service-role key is used only by the import script and for account deletion, never for user requests, and never in the browser.
- Every user table has RLS enabled with an owner-only policy; child tables use composite foreign keys so a row cannot reference another user's word. Shared dictionary tables are read-only for clients.

## Data sources and licenses

| Data | Source | License |
| --- | --- | --- |
| Dictionary entries, Pinyin, English meanings | [CC-CEDICT](https://www.mdbg.net/chinese/dictionary?page=cc-cedict) | CC BY-SA 4.0 |
| Stroke order animation | [Hanzi Writer](https://hanziwriter.org/) (library) | MIT |
| Stroke data | [Make Me a Hanzi](https://github.com/skishore/makemeahanzi) via hanzi-writer-data (loaded from jsDelivr) | Arphic Public License |
| Radicals, stroke counts (planned importer) | [Unicode Unihan](https://www.unicode.org/charts/unihan.html) | Unicode License v3 |
| Fonts | Noto Sans SC / TC | SIL OFL 1.1 |

No dictionary content is invented. There is no clearly licensed open Chinese-Vietnamese dictionary yet, so Vietnamese meanings come from users and are labelled by source (`dictionary`, `user`, `ai`). AI-suggested content (Phase 5) will always be marked "AI, unverified".

Pronunciation uses the browser's Web Speech API where a Chinese voice is installed; quality depends on the device. Users can attach their own audio.

## Known gaps in Phase 1

- Radical and stroke-count search have API endpoints, but the Unihan / Make Me a Hanzi importer that fills `radicals` and `characters` is not written yet.
- HSK / TOCFL level tags need official word lists whose redistribution terms are still being confirmed.
- No example-sentence dataset is imported yet (Tatoeba, CC BY 2.0 FR, is planned).
- Handwriting and voice search are planned for Phase 3.
