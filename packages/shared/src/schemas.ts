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

export const vocabularyUpdateSchema = vocabularyInputSchema.partial();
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
});
export type UserSettings = z.infer<typeof userSettingsSchema>;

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
});
export type ReviewInput = z.infer<typeof reviewInputSchema>;

export const reviewSessionSchema = z.object({
  startedAt: z.iso.datetime({ offset: true }),
  durationSeconds: z.number().int().min(0).max(86400),
  itemsDone: z.number().int().min(0).max(10000),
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
