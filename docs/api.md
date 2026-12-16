# API (v1)

Base path: `/api/v1`. JSON in and out. Authenticated routes need `Authorization: Bearer <Supabase access token>`.
Errors have the shape `{ "error": { "code": "...", "message": "...", "details": ... } }`.

| Method | Path | Auth | Description |
| --- | --- | --- | --- |
| GET | `/dictionary/search?q=&mode=&limit=` | no | `mode`: auto, hanzi, pinyin, zhuyin, english, vietnamese. Auto-detects from the query |
| GET | `/dictionary/entries/:id` | no | Entry, characters, examples, other readings |
| GET | `/dictionary/characters?radical=&strokes=` | no | Characters by Kangxi radical and/or stroke count |
| GET | `/dictionary/radicals` | no | The 214 Kangxi radicals |
| GET | `/vocabulary?q=&status=&hsk=&tocfl=&tagId=&collectionId=&favorite=&sort=&page=&pageSize=` | yes | Paginated list |
| GET | `/vocabulary/:id` | yes | One word with meanings, examples, tags |
| POST | `/vocabulary` | yes | Create (see `vocabularyInputSchema` in `packages/shared`) |
| PATCH | `/vocabulary/:id` | yes | Partial update; arrays replace the existing children |
| DELETE | `/vocabulary/:id` | yes | Delete |
| POST | `/vocabulary/bulk` | yes | Import up to 1000 words; duplicates (same characters + pinyin) are skipped |
| POST | `/vocabulary/bulk-delete` | yes | `{ ids }` |
| GET | `/vocabulary/export?format=csv\|json` | yes | Download |
| GET/POST | `/collections` | yes | List / create |
| GET/PATCH/DELETE | `/collections/:id` | yes | Read / update / delete |
| POST/DELETE | `/collections/:id/items` | yes | `{ vocabularyIds }` add / remove |
| GET/POST/PATCH/DELETE | `/folders`, `/folders/:id` | yes | Nested folders |
| GET/POST/PATCH/DELETE | `/tags`, `/tags/:id` | yes | Tags |
| GET/PATCH | `/me/settings` | yes | Learning and display preferences |
| GET/PATCH | `/me/profile` | yes | Display name |
| GET | `/me/dashboard` | yes | Dashboard statistics |
| POST | `/me/study-sessions` | yes | Record study time |
| GET | `/me/export` | yes | All of the user's data as JSON |
| DELETE | `/me` | yes | Body `{ "confirm": "DELETE" }`. Deletes the account and all data |

## Flashcards and reviews (Phase 2)

| Method | Path | Auth | Notes |
| --- | --- | --- | --- |
| GET/POST | `/flashcards/decks` | yes | List with card counts / create. `{ name, description?, directions[], sourceCollectionId? }`; with a collection, cards are generated at once |
| GET/PATCH/DELETE | `/flashcards/decks/:id` | yes | Read / update / delete (cards and their history go with it) |
| GET | `/flashcards/decks/:id/cards` | yes | `state=new\|learning\|review\|relearning\|suspended\|due`, `q`, `sort=due\|created_desc\|difficulty_desc\|lapses_desc`, `page`, `pageSize` |
| POST | `/flashcards/decks/:id/cards` | yes | `{ vocabularyIds, directions? }` add chosen words |
| POST | `/flashcards/decks/:id/custom-cards` | yes | `{ front, back }` free-text card |
| POST | `/flashcards/decks/:id/generate` | yes | `{ collectionId?, directions? }` add missing cards from a collection. Returns `{ created, existing, skippedMissingContent }` |
| GET/PATCH/DELETE | `/flashcards/cards/:id` | yes | PATCH `{ suspended?, front?, back?, reset? }` |
| POST | `/flashcards/cards/bulk-delete` | yes | `{ ids }` |
| GET | `/reviews/queue?deckId=` | yes | Today's cards within the daily limits in settings |
| POST | `/reviews` | yes | `{ cardId, rating: again\|hard\|good\|easy, durationMs, expectedReps, clientId? }`. FSRS runs on the server; 409 if the card was already answered |
| POST | `/reviews/:logId/undo` | yes | Undo the latest answer on a card |
| GET | `/reviews/offline?days=7` | yes | Cards to keep on the device: today's queue for all decks plus cards in study due within `days` (1 to 30) |
| POST | `/reviews/sync` | yes | `{ reviews: [{ clientId, cardId, rating, durationMs, reviewedAt }], sessions: [{ clientId, startedAt, durationSeconds, itemsDone }] }`. Applies offline answers in time order; each result is `applied`, `duplicate` (already received) or `missing` (card deleted) |
| POST | `/reviews/session` | yes | `{ startedAt, durationSeconds, itemsDone }` records study time |
| GET | `/reviews/history` | yes | `deckId?`, `cardId?`, `page`, `pageSize` |
| GET | `/reviews/stats` | yes | `days` (7 to 365), `deckId?` |

## Skills (Phase 3)

| Method | Path | Auth | Notes |
| --- | --- | --- | --- |
| GET | `/writing/items` | yes | `source=vocabulary\|collection\|weak`, `collectionId`, `status`, `limit`, `script=simplified\|traditional`. Unique characters with the word they come from and the user's progress |
| POST | `/writing/attempts` | yes | `{ char, mode: trace\|guided\|memory\|dictation, vocabularyId?, mistakesPerStroke[], durationMs }`. The server computes the score. Returns `{ attempt, progress }` |
| GET | `/writing/attempts` | yes | `char?`, `page`, `pageSize` |
| GET | `/writing/overview` | yes | Totals, weak characters (recent average under 70), recently practised |
| GET | `/practice/words` | yes | `source=vocabulary\|collection`, `collectionId`, `status`, `limit`. Random words with Pinyin and first meanings |
| POST | `/practice/attempts` | yes | `{ kind: tone\|dictation\|pronunciation\|listening, item, vocabularyId?, materialId?, correct?, score?, expected?, answer?, durationMs }` |
| GET | `/practice/stats` | yes | `days` (7 to 365). Per kind, per day, and tone confusions |
| GET | `/listening/materials` | yes | Built-in lessons and the user's own, with the best score |
| GET | `/listening/materials/:id` | yes | Lesson with lines `{ speaker, simplified, traditional, pinyin, vi, en }` |
| POST/PATCH/DELETE | `/listening/materials`, `/listening/materials/:id` | yes | The user's own lessons only. `audioPath` must be in the user's folder of the `user-media` bucket |

## Content (Phase 4)

| Method | Path | Auth | Notes |
| --- | --- | --- | --- |
| GET | `/dictionary/lookup` | no | `w` (exact word). Dictionary entries and HSK / TOCFL levels, for tap-to-define |
| GET | `/reading/materials` | yes | Built-in texts and the user's own, with times read and best score |
| GET | `/reading/materials/:id` | yes | Text with sentences (tokens with Traditional and Pinyin), glossary, questions without answers. The owner also gets `text` |
| POST / PUT / DELETE | `/reading/materials`, `/reading/materials/:id` | yes | `{ title, titleVi?, description?, hskLevel?, text, translationVi? }`. The server splits sentences and words and adds Pinyin and Traditional. Own texts only |
| POST | `/reading/materials/:id/complete` | yes | `{ answers: number[] }`. Grades the quiz, returns `{ score, results, timesRead, bestScore }` |
| GET | `/grammar` | yes | `q`, `level`, `kind=point\|comparison`, `status=learning\|known\|bookmarked\|none` |
| GET | `/grammar/:slug` | yes | Point with sections, examples and related points |
| PUT | `/grammar/:slug/status` | yes | `{ status?: learning\|known\|null, bookmarked? }` |
| GET | `/paths` | yes | Every level of HSK 2.0, HSK 3.0 and TOCFL with totals, words in the vocabulary, mastered; and the user's target |
| GET | `/paths/:system/:level` | yes | `unit` (1-based). Units, the unit's words with the user's status, the level's grammar and texts |
| POST | `/paths/:system/:level/add` | yes | `{ unit?, createDeck? }`. Adds the words to the vocabulary (English meanings from the list, source `dictionary`) and to a collection named after the level; optionally a deck |
| POST | `/exercises/sessions` | yes | `{ source: vocabulary\|collection\|deck\|weak\|path\|grammar, sourceRef?, types[], count }`. Generates and stores questions; returns them without answers. 422 `not_enough_content` when nothing can be generated |
| GET | `/exercises/sessions` | yes | `limit`. Recent sessions |
| GET | `/exercises/sessions/:id` | yes | Questions and the answers given so far (with the revealed solution) |
| POST | `/exercises/sessions/:id/answers` | yes | `{ position, answer, durationMs? }`. Graded on the server; returns whether it was right, the right option and the solution |
| GET | `/exercises/overview` | yes | Sessions, questions and accuracy in the last 30 days, sessions in 7 days, by type, weak words |
