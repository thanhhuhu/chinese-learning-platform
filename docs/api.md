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
