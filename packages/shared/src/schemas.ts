import { z } from 'zod';

export const scriptSchema = z.enum(['simplified', 'traditional']);
export const phoneticSchema = z.enum(['pinyin', 'zhuyin', 'both']);
export const uiLanguageSchema = z.enum(['vi', 'en', 'zh']);
export const learningStatusSchema = z.enum(['new', 'learning', 'review', 'mastered', 'suspended']);
export const contentSourceSchema = z.enum(['dictionary', 'user', 'ai']);
export const levelSystemSchema = z.enum(['hsk2', 'hsk3', 'tocfl']);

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
});
export type UserSettings = z.infer<typeof userSettingsSchema>;
