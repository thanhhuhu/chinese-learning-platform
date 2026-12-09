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

**Phase 2 (retention)**:

- Flashcard decks: create by hand, or generate from a collection (and update later as the collection grows). Free-text custom cards.
- Card types: Hanzi → Vietnamese, Vietnamese → Hanzi, Hanzi → Pinyin, Pinyin → Hanzi, Hanzi → English, audio → recognise the word. A word without a Vietnamese (or English) meaning gets no card of that type; the app reports how many were skipped instead of inventing content.
- Scheduling with FSRS ([ts-fsrs](https://github.com/open-spaced-repetition/ts-fsrs) 5.x, MIT), computed on the server. Again / Hard / Good / Easy with the predicted interval on each button, learning steps of 1 and 10 minutes, a target retention the learner can set (default 90%).
- Per-card tracking: reviews, right / wrong, lapses, last and next review, difficulty, stability, state; suspend, reset, delete; per-card history.
- Daily review session across all decks or one deck, honouring the daily new-card and review limits from Settings, with keyboard shortcuts and undo.
- Review history and a statistics page: reviews per day by answer, retention, streak, cards by state, 14-day forecast, most-forgotten cards. The dashboard shows cards due today.
- A word's status (new, learning, review, mastered) now follows its cards; "mastered" means every card is in review with an interval of 21 days or more.

**Phase 3 (skills)**:

- Writing practice with stroke order (Hanzi Writer quizzes) on a 米字格 grid, by mouse, finger or pen. Four modes: trace (outline shown), guided (hint after one miss), from memory (hint after three misses) and dictation (hear the word and see its meaning, write the hidden character). Characters come from the vocabulary, a collection, the learner's weak characters, or typed in.
- Every written character is scored 0 to 100 from the misses on each stroke (right first time 1, one miss 0.5, two or more or a hint 0). The API recomputes the score it stores. 80 or more counts as passed; characters whose last five attempts average under 70 are listed as needing practice. Each character has a page with its stroke animation and history.
- Listening lessons with transcripts: play line by line or the whole text at 0.6x / 0.8x / 1x, transcript hidden / characters / + Pinyin / + meaning, line-by-line dictation scored by character edit distance, and shadowing. Six short beginner dialogues written for the app ship as built-in lessons; learners add their own lessons by pasting text (split into sentences), with an optional uploaded recording of the whole text (private storage).
- Tone drill: hear a syllable (ten built-in sets of four tones, such as mā má mǎ mà) or a word from the vocabulary and pick each syllable's tone; misheard tones are tracked.
- Word dictation: hear a vocabulary word and type it in characters (Simplified or Traditional) or Pinyin (tone numbers or marks; tones are checked only when typed).
- Pronunciation: hear the model, record yourself, play both back to back. Recordings stay in the browser. Where the browser has speech recognition, "what the browser heard" is shown with matching characters marked, labelled as a rough check. The app does not score pronunciation (see the plan's constraints).
- Practice history is stored per attempt; writing and listening time count toward the dashboard's study time.

Sections from later phases (reading, grammar, …) show a "coming soon" page.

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
pnpm test        # unit and API tests (Vitest, Supertest), including a 30-day simulated review run against the real SQL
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
| Stroke data | [Make Me a Hanzi](https://github.com/skishore/makemeahanzi) via hanzi-writer-data 2.0.1 (loaded from jsDelivr, then the GitHub release; set `VITE_HANZI_DATA_URL` to self-host) | Arphic Public License |
| Built-in listening lessons | Written for this app | Same license as the app |
| Radicals, stroke counts (planned importer) | [Unicode Unihan](https://www.unicode.org/charts/unihan.html) | Unicode License v3 |
| Spaced repetition scheduler | [ts-fsrs](https://github.com/open-spaced-repetition/ts-fsrs) | MIT |
| Fonts | Noto Sans SC / TC | SIL OFL 1.1 |

No dictionary content is invented. There is no clearly licensed open Chinese-Vietnamese dictionary yet, so Vietnamese meanings come from users and are labelled by source (`dictionary`, `user`, `ai`). AI-suggested content (Phase 5) will always be marked "AI, unverified".

Pronunciation uses the browser's Web Speech API where a Chinese voice is installed; quality depends on the device. Users can attach their own audio.

## Known gaps in Phase 1

- Radical and stroke-count search have API endpoints, but the Unihan / Make Me a Hanzi importer that fills `radicals` and `characters` is not written yet.
- HSK / TOCFL level tags need official word lists whose redistribution terms are still being confirmed.
- No example-sentence dataset is imported yet (Tatoeba, CC BY 2.0 FR, is planned).
- Handwriting search (draw an unknown character to find it) and voice search are not built yet: they need a recognition engine, and Hanzi Writer only checks a known target character.
