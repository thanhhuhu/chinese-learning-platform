import { z } from 'zod';

export const scriptSchema = z.enum(['simplified', 'traditional']);
export const phoneticSchema = z.enum(['pinyin', 'zhuyin', 'both']);
export const uiLanguageSchema = z.enum(['vi', 'en', 'zh']);
export const learningStatusSchema = z.enum(['new', 'learning', 'review', 'mastered', 'suspended']);
export const contentSourceSchema = z.enum(['dictionary', 'user', 'ai']);
export const levelSystemSchema = z.enum(['hsk2', 'hsk3', 'tocfl']);
export const cardDirectionSchema = z.enum(['hanzi_vi', 'vi_hanzi', 'hanzi_pinyin', 'pinyin_hanzi', 'hanzi_en', 'audio_hanzi', 'custom']);
export const wordDirectionSchema = cardDirectionSchema.exclude(['custom']);
export const cardStateSchema = z.enum(['new', 'learning', 'review', 'relearning']);
export const reviewRatingSchema = z.enum(['again', 'hard', 'good', 'easy']);

const hanzi = z.string().trim().min(1).max(64);

export const definitionInputSchema = z.object({
  lang: z.enum(['vi', 'en']),
  text: z.string().trim().min(1).max(500),
  source: contentSourceSchema.default('user'),
});

export const exampleInputSchema = z.object({
  chinese: z.string().trim().min(1).max(300),
  pinyin: z.string().trim().max(600).optional(),
  translationVi: z.string().trim().max(600).optional(),
  translationEn: z.string().trim().max(600).optional(),
  source: contentSourceSchema.default('user'),
});

export const vocabularyInputSchema = z.object({
  dictEntryId: z.number().int().positive().optional(),
  simplified: hanzi,
  traditional: hanzi,
  pinyin: z.string().trim().min(1).max(200),
  zhuyin: z.string().trim().max(200).optional(),
  partOfSpeech: z.string().trim().max(40).optional(),
  definitionZh: z.string().trim().max(500).optional(),
  hskLevel: z.number().int().min(1).max(9).optional(),
  tocflLevel: z.number().int().min(1).max(7).optional(),
  status: learningStatusSchema.default('new'),
  isFavorite: z.boolean().default(false),
  notes: z.string().max(5000).optional(),
  definitions: z.array(definitionInputSchema).max(20).default([]),
  examples: z.array(exampleInputSchema).max(20).default([]),
  tagIds: z.array(z.uuid()).max(50).default([]),
  collectionIds: z.array(z.uuid()).max(50).default([]),
});
export type VocabularyInput = z.infer<typeof vocabularyInputSchema>;

/**
 * A PATCH changes only the fields it sends. Built from the unwrapped fields so
 * that the defaults above (status 'new', empty meanings, …) are not filled in:
 * with them, toggling a favourite used to wipe the word's meanings and tags.
 */
export const vocabularyUpdateSchema = z.object(
  Object.fromEntries(
    Object.entries(vocabularyInputSchema.shape).map(([k, v]) => [k, (v instanceof z.ZodDefault ? v.unwrap() : v).optional()]),
  ) as { [K in keyof typeof vocabularyInputSchema.shape]: z.ZodOptional<(typeof vocabularyInputSchema.shape)[K] extends z.ZodDefault<infer I> ? I : (typeof vocabularyInputSchema.shape)[K]> },
);
export type VocabularyUpdate = z.infer<typeof vocabularyUpdateSchema>;

export const vocabularyQuerySchema = z.object({
  q: z.string().trim().max(100).optional(),
  status: learningStatusSchema.optional(),
  hsk: z.coerce.number().int().min(1).max(9).optional(),
  tocfl: z.coerce.number().int().min(1).max(7).optional(),
  tagId: z.uuid().optional(),
  collectionId: z.uuid().optional(),
  favorite: z.coerce.boolean().optional(),
  sort: z.enum(['created_desc', 'created_asc', 'pinyin']).default('created_desc'),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(25),
});
export type VocabularyQuery = z.infer<typeof vocabularyQuerySchema>;

export const collectionInputSchema = z.object({
  name: z.string().trim().min(1).max(120),
  description: z.string().trim().max(1000).optional(),
  folderId: z.uuid().nullable().optional(),
});
export type CollectionInput = z.infer<typeof collectionInputSchema>;

export const tagInputSchema = z.object({
  name: z.string().trim().min(1).max(40),
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(),
});
export type TagInput = z.infer<typeof tagInputSchema>;

export const dictionarySearchSchema = z.object({
  q: z.string().trim().min(1).max(64),
  mode: z.enum(['auto', 'hanzi', 'pinyin', 'zhuyin', 'english', 'vietnamese']).default('auto'),
  limit: z.coerce.number().int().min(1).max(50).default(20),
});
export type DictionarySearch = z.infer<typeof dictionarySearchSchema>;

export const userSettingsSchema = z.object({
  uiLanguage: uiLanguageSchema.default('vi'),
  script: scriptSchema.default('simplified'),
  phonetic: phoneticSchema.default('pinyin'),
  toneColors: z.boolean().default(true),
  targetExam: z.enum(['hsk', 'tocfl', 'none']).default('none'),
  targetLevel: z.number().int().min(1).max(9).nullable().default(null),
  dailyNewWords: z.number().int().min(0).max(200).default(10),
  dailyReviewCards: z.number().int().min(0).max(1000).default(30),
  theme: z.enum(['light', 'dark', 'system']).default('system'),
  gamificationEnabled: z.boolean().default(true),
  timezone: z.string().max(64).default('Asia/Ho_Chi_Minh'),
  desiredRetention: z.number().min(0.7).max(0.97).default(0.9),
  dailyXpGoal: z.number().int().min(10).max(500).default(30),
  reminderEnabled: z.boolean().default(false),
  reminderTime: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'HH:MM').default('20:00'),
});
export type UserSettings = z.infer<typeof userSettingsSchema>;
/**
 * PATCH body for settings. Like vocabularyUpdateSchema, the defaults are
 * stripped: zod 4's partial() still fills them in, which turned every partial
 * update (e.g. switching UI language) into a reset of all other settings,
 * including theme back to 'system'.
 */
export const userSettingsUpdateSchema = z.object(
  Object.fromEntries(
    Object.entries(userSettingsSchema.shape).map(([k, v]) => [k, (v instanceof z.ZodDefault ? v.unwrap() : v).optional()]),
  ) as { [K in keyof typeof userSettingsSchema.shape]: z.ZodOptional<(typeof userSettingsSchema.shape)[K] extends z.ZodDefault<infer I> ? I : (typeof userSettingsSchema.shape)[K]> },
);

// ---------------------------------------------------------------------------
// Flashcards (Phase 2)
// ---------------------------------------------------------------------------
const directionsSchema = z.array(wordDirectionSchema).min(1).max(6).transform((d) => [...new Set(d)]);

export const deckInputSchema = z.object({
  name: z.string().trim().min(1).max(120),
  description: z.string().trim().max(1000).optional(),
  directions: directionsSchema.default(['hanzi_vi']),
  sourceCollectionId: z.uuid().nullable().optional(),
});
export type DeckInput = z.infer<typeof deckInputSchema>;

export const addWordCardsSchema = z.object({
  vocabularyIds: z.array(z.uuid()).min(1).max(500),
  /** Defaults to the deck's directions. */
  directions: directionsSchema.optional(),
});
export type AddWordCards = z.infer<typeof addWordCardsSchema>;

export const customCardSchema = z.object({
  front: z.string().trim().min(1).max(500),
  back: z.string().trim().min(1).max(2000),
});
export type CustomCardInput = z.infer<typeof customCardSchema>;

export const generateCardsSchema = z.object({
  /** Defaults to the deck's source collection. */
  collectionId: z.uuid().optional(),
  directions: directionsSchema.optional(),
});

export const cardUpdateSchema = z.object({
  suspended: z.boolean().optional(),
  front: z.string().trim().min(1).max(500).optional(),
  back: z.string().trim().min(1).max(2000).optional(),
  /** Forget all progress and make the card new again. */
  reset: z.literal(true).optional(),
});

export const cardQuerySchema = z.object({
  state: z.enum(['new', 'learning', 'review', 'relearning', 'suspended', 'due']).optional(),
  q: z.string().trim().max(100).optional(),
  sort: z.enum(['due', 'created_desc', 'difficulty_desc', 'lapses_desc']).default('due'),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(25),
});
export type CardQuery = z.infer<typeof cardQuerySchema>;

export const reviewInputSchema = z.object({
  cardId: z.uuid(),
  rating: reviewRatingSchema,
  /** Time spent on the card, capped at ten minutes. */
  durationMs: z.number().int().min(0).transform((v) => Math.min(v, 600_000)).default(0),
  /** The card's reps when it was shown; a mismatch means it was already answered elsewhere. */
  expectedReps: z.number().int().min(0),
  /** Random id made on the device. If the response is lost, the app queues the answer for sync under the same id. */
  clientId: z.uuid().optional(),
});
export type ReviewInput = z.infer<typeof reviewInputSchema>;

export const reviewSessionSchema = z.object({
  startedAt: z.iso.datetime({ offset: true }),
  durationSeconds: z.number().int().min(0).max(86400),
  itemsDone: z.number().int().min(0).max(10000),
});

/** One answer given while offline, sent later by the sync queue. */
export const offlineReviewSchema = z.object({
  /** Random id made on the device; sending the same answer twice stores it once. */
  clientId: z.uuid(),
  cardId: z.uuid(),
  rating: reviewRatingSchema,
  durationMs: z.number().int().min(0).transform((v) => Math.min(v, 600_000)).default(0),
  /** When the answer was given on the device. */
  reviewedAt: z.iso.datetime({ offset: true }),
});
export type OfflineReview = z.input<typeof offlineReviewSchema>;

export const reviewSyncSchema = z.object({
  reviews: z.array(offlineReviewSchema).max(500).default([]),
  /** Study sessions finished while offline. */
  sessions: z.array(reviewSessionSchema.extend({ clientId: z.uuid() })).max(100).default([]),
});
export type ReviewSyncInput = z.input<typeof reviewSyncSchema>;

export const offlinePackQuerySchema = z.object({
  /** Also include review cards falling due within this many days, for longer trips without a connection. */
  days: z.coerce.number().int().min(1).max(30).default(7),
});

export const reviewQueueQuerySchema = z.object({
  deckId: z.uuid().optional(),
});

export const reviewHistoryQuerySchema = z.object({
  deckId: z.uuid().optional(),
  cardId: z.uuid().optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(25),
});

export const reviewStatsQuerySchema = z.object({
  days: z.coerce.number().int().min(7).max(365).default(30),
  deckId: z.uuid().optional(),
});

// ---------------------------------------------------------------------------
// Skills: writing, tones, pronunciation, listening (Phase 3)
// ---------------------------------------------------------------------------
export const writingModeSchema = z.enum(['trace', 'guided', 'memory', 'dictation']);
export const practiceKindSchema = z.enum(['tone', 'dictation', 'pronunciation', 'listening']);
const singleHanzi = z.string().refine((s) => [...s].length === 1 && /\p{Script=Han}/u.test(s), 'One Chinese character');

export const writingAttemptSchema = z.object({
  char: singleHanzi,
  mode: writingModeSchema,
  vocabularyId: z.uuid().nullable().optional(),
  /** Misses on each stroke, in stroke order, as reported by the quiz. */
  mistakesPerStroke: z.array(z.number().int().min(0).max(99)).min(1).max(64),
  durationMs: z.number().int().min(0).transform((v) => Math.min(v, 600_000)).default(0),
});
export type WritingAttemptInput = z.infer<typeof writingAttemptSchema>;

export const writingHistoryQuerySchema = z.object({
  char: singleHanzi.optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(25),
});

export const practiceSourceQuerySchema = z.object({
  source: z.enum(['vocabulary', 'collection', 'weak']).default('vocabulary'),
  collectionId: z.uuid().optional(),
  status: learningStatusSchema.optional(),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});
export type PracticeSourceQuery = z.infer<typeof practiceSourceQuerySchema>;

export const practiceAttemptSchema = z.object({
  kind: practiceKindSchema,
  /** What was practised: the word or sentence. */
  item: z.string().trim().min(1).max(500),
  vocabularyId: z.uuid().nullable().optional(),
  materialId: z.uuid().nullable().optional(),
  correct: z.boolean().nullable().optional(),
  score: z.number().int().min(0).max(100).nullable().optional(),
  /** The expected answer: tone digits for the tone drill ("3 3"), the text for dictation. */
  expected: z.string().max(500).nullable().optional(),
  answer: z.string().max(500).nullable().optional(),
  durationMs: z.number().int().min(0).transform((v) => Math.min(v, 600_000)).default(0),
});
export type PracticeAttemptInput = z.infer<typeof practiceAttemptSchema>;

export const practiceStatsQuerySchema = z.object({
  days: z.coerce.number().int().min(7).max(365).default(30),
});

export const listeningLineSchema = z.object({
  speaker: z.string().trim().max(20).nullable().optional(),
  simplified: z.string().trim().min(1).max(500),
  traditional: z.string().trim().max(500).nullable().optional(),
  pinyin: z.string().trim().max(1000).nullable().optional(),
  vi: z.string().trim().max(1000).nullable().optional(),
  en: z.string().trim().max(1000).nullable().optional(),
});

export const listeningMaterialInputSchema = z.object({
  title: z.string().trim().min(1).max(120),
  description: z.string().trim().max(1000).nullable().optional(),
  hskLevel: z.number().int().min(1).max(9).nullable().optional(),
  lines: z.array(listeningLineSchema).min(1).max(200),
  /** Path in the user-media bucket ("<user id>/..."), for the user's own recording of the whole text. */
  audioPath: z.string().max(300).nullable().optional(),
});
export type ListeningMaterialInput = z.infer<typeof listeningMaterialInputSchema>;
export const listeningMaterialUpdateSchema = listeningMaterialInputSchema.partial();
