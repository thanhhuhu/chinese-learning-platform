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

**Phase 4 (content)**:

- Reading: graded texts with Pinyin (or Zhuyin) above each word, Simplified or Traditional, tap a word for its meaning (the text's own glossary first, then CC-CEDICT and its HSK / TOCFL levels) and save it to the vocabulary, sentence-by-sentence read-aloud, Vietnamese translation, text size, and comprehension questions graded on the server. Eight texts written for the app (HSK 1 to 4) ship built in; learners paste their own text and the API splits words, adds Pinyin and Traditional characters.
- Grammar library: 25 points (HSK 1 to 3) and 6 comparisons of easily confused items (不 / 没, 二 / 两, 的 / 得 / 地, 会 / 能 / 可以, 还是 / 或者, 了 / 过), each with structure, explanation in Vietnamese and English, examples, wrong sentences, and exercises. Mark points as learning / known and bookmark them.
- Exercise generator: from the vocabulary, a deck, a collection, weak words, a path unit or a grammar level. Question types: meaning, reverse (meaning → characters), Pinyin, tones, listening, typing Pinyin, fill the blank from the word's own example sentence, and word order (grammar). Every option comes from real data (other words' meanings and forms); nothing is invented. Answers are stored on the server and graded there, with instant feedback after each question.
- Exam paths: HSK 2.0 (1–6), HSK 3.0 (1–6 and 7–9) and TOCFL (入門級 to 流利級) word lists split into units of 20 words, with progress against the learner's vocabulary, "add this unit" (as a collection, optionally with a flashcard deck), exercises and writing practice per unit, and the level's grammar and texts.

**Phase 5 (assist)**:

- AI tutor (Claude): chat in Vietnamese about words, grammar, sentence corrections, examples, translations and comparisons, with quick actions, streamed answers, saved conversations and a daily per-user limit. Every AI answer is labelled "AI, chưa kiểm chứng" and kept apart from dictionary data.
- AI suggestions on a vocabulary word: Vietnamese meanings, Hán Việt reading, usage and examples. Nothing is saved unless the learner adds it, and what is added keeps the source `ai`.
- Text import: take Chinese text from a photo (Claude vision, or Tesseract in the browser so the image never leaves the device), a PDF (text layer with pdf.js; scanned pages are rendered and recognised) or pasted text. The result is editable, then split into words with Pinyin, CC-CEDICT meanings and HSK levels; new words can be added to the vocabulary in bulk, the text can become a reading text, or be sent to the tutor for translation.
- Gamification: XP from real activity (the rules are shown in the app), levels, daily XP goal, current and longest streak, a 12-month activity heatmap and 40 badges in ladders. It can be switched off in Settings.
- Planner: a month calendar with each day's activity, to-do items per day (with a link to the right practice page), daily / weekly / monthly goals with progress, and a daily reminder (in-app toast, plus a browser notification if allowed) while the app is open.
- Advanced analytics: reviews and accuracy by hour, study time by weekday and by skill, accuracy by exercise type, vocabulary by HSK level, retention by month, and short written insights once there is enough data.

AI features need `ANTHROPIC_API_KEY` on the API. Without it the app works as before and the AI pages explain that the assistant is not configured.

**Translator** (`/translate`, in place of Statistics in the menu; statistics stay at `/statistics`, linked from Flashcards): Vietnamese ⇄ Chinese as you type, whole sentences or paragraphs, with automatic language detection, swap, Pinyin, Simplified/Traditional, copy and read aloud. It uses Claude when `ANTHROPIC_API_KEY` is set (model `TRANSLATE_MODEL`, else `AI_MODEL`; `claude-haiku-5-5` is the fastest), otherwise the Google Cloud Translation API with `GOOGLE_TRANSLATE_API_KEY`. Claude translations count against `TRANSLATE_DAILY_LIMIT` (default 2000 per learner per day), separate from the AI tutor's limit; run `supabase/migrations/20261217000011_translator.sql` so they can be recorded.

**Phase 6 (offline)**:

- Installable app (PWA): manifest, icons and a service worker (vite-plugin-pwa). The app shell, fonts and stroke-order data are cached, so the app opens without a connection; pages read through the API show their last copy offline (that cache is cleared on sign-out). A banner offers to reload when a new version is ready.
- Offline review: the device keeps a pack of cards in IndexedDB (today's queue plus cards due in the next 7 days, `GET /reviews/offline`). Without a connection the review page schedules answers on the device with the same FSRS code, and queues them with a random client id.
- Sync without loss: queued answers and study sessions are sent to `POST /reviews/sync` when the connection returns (also on start, on focus and every minute). The server applies them in the order they were given on top of the card's current state; a client id makes a repeated send harmless (unique `(user_id, client_id)` on `review_logs` and `study_sessions`). Items leave the device only after the server confirms them. Acceptance test: `apps/api/src/offline-sync.test.ts` (three days offline, a second device, a deleted card, a repeated batch).
- Online answers carry a client id too, so an answer whose response was lost is queued and later recognised instead of counted twice.
- Performance: first load is about 277 KB of gzipped JavaScript instead of 389 KB (only the Vietnamese labels ship up front, `@clp/shared` is marked side-effect free so unused schemas drop out, React no longer lands in the animation chunk, and the shell uses CSS fades instead of framer-motion).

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
#    No service role key or Node where the database is? Write SQL files instead and run them
#    one by one in the Supabase SQL Editor (each file is one transaction and safe to re-run):
#    pnpm --filter @clp/import cedict:sql -- path/to/cedict_ts.u8 [outDir] [entriesPerFile]

# 4. Exam word lists for learning paths (HSK 2.0 and 3.0; add `-- --tocfl` for TOCFL, see licenses below)
pnpm --filter @clp/import levels

# 5. Optional: AI tutor, AI OCR and word suggestions
#    In apps/api/.env set ANTHROPIC_API_KEY (and optionally AI_MODEL, default claude-opus-5-5;
#    AI_DAILY_LIMIT, default 100 requests per user per day)

# 6. Run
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
| Built-in listening lessons, reading texts, grammar library | Written for this app | Same license as the app |
| HSK 2.0 / 3.0 word lists | [complete-hsk-vocabulary](https://github.com/drkameleon/complete-hsk-vocabulary) (meanings from CC-CEDICT) | MIT (meanings CC BY-SA 4.0) |
| TOCFL word list (optional, `--tocfl`) | SC-TOP list via [ivankra/tocfl](https://github.com/ivankra/tocfl) | Not stated: not imported unless you opt in |
| Pinyin and Traditional for user texts | [pinyin-pro](https://github.com/zh-lx/pinyin-pro), [opencc-js](https://github.com/nk2028/opencc-js) | MIT (OpenCC data Apache-2.0) |
| Radicals, stroke counts (planned importer) | [Unicode Unihan](https://www.unicode.org/charts/unihan.html) | Unicode License v3 |
| Spaced repetition scheduler | [ts-fsrs](https://github.com/open-spaced-repetition/ts-fsrs) | MIT |
| Fonts | Noto Sans SC / TC | SIL OFL 1.1 |
| Browser OCR | [Tesseract.js](https://github.com/naptha/tesseract.js) with `chi_sim` / `chi_tra` from [tessdata_fast](https://github.com/tesseract-ocr/tessdata_fast) (core and language data load from jsDelivr; set `VITE_TESSERACT_CORE_PATH` / `VITE_TESSERACT_LANG_PATH` to self-host) | Apache-2.0 |
| PDF text extraction | [pdf.js](https://github.com/mozilla/pdf.js) | Apache-2.0 |
| AI tutor, AI OCR, word suggestions | Claude (Anthropic API), only when `ANTHROPIC_API_KEY` is set | Output labelled "AI, unverified" |
| Translator | Claude, or Google Cloud Translation API when only `GOOGLE_TRANSLATE_API_KEY` is set; Pinyin by pinyin-pro, Traditional by opencc-js | Labelled as machine translation |

No dictionary content is invented. There is no clearly licensed open Chinese-Vietnamese dictionary yet, so Vietnamese meanings come from users and are labelled by source (`dictionary`, `user`, `ai`). AI-suggested content is always marked "AI, unverified" (`AI, chưa kiểm chứng`).

Pronunciation uses the browser's Web Speech API where a Chinese voice is installed; quality depends on the device. Users can attach their own audio.

## Known gaps in Phase 1

- Radical and stroke-count search have API endpoints, but the Unihan / Make Me a Hanzi importer that fills `radicals` and `characters` is not written yet.
- The TOCFL list's redistribution terms are not stated, so it is opt-in (HSK lists are MIT).
- No example-sentence dataset is imported yet (Tatoeba, CC BY 2.0 FR, is planned).
- Handwriting search (draw an unknown character to find it) and voice search are not built yet: they need a recognition engine, and Hanzi Writer only checks a known target character.

## Regenerating Phase 4 content

The built-in grammar points and reading texts live in `scripts/import/src/content/` as TypeScript. `pnpm --filter @clp/import content` rebuilds `supabase/migrations/20261210000007_content_seed.sql` (word splitting, Pinyin and Traditional are computed; review the output before committing). Do not edit the generated migration by hand.
