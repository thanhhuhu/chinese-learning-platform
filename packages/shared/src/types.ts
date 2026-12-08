import type { z } from 'zod';
import type { contentSourceSchema, learningStatusSchema, levelSystemSchema } from './schemas';

export type LearningStatus = z.infer<typeof learningStatusSchema>;
export type ContentSource = z.infer<typeof contentSourceSchema>;
export type LevelSystem = z.infer<typeof levelSystemSchema>;

export interface DictSense {
  lang: 'en' | 'vi';
  gloss: string;
  source: 'cc_cedict' | 'ai' | 'editor';
  verified: boolean;
}

export interface DictEntry {
  id: number;
  simplified: string;
  traditional: string;
  pinyinNumbered: string;
  pinyinMarked: string;
  zhuyin: string | null;
  senses: DictSense[];
  levels: { system: LevelSystem; level: string }[];
  source: string;
}

export interface Definition {
  id: string;
  lang: 'vi' | 'en';
  text: string;
  source: ContentSource;
  position: number;
}

export interface Example {
  id: string;
  chinese: string;
  pinyin: string | null;
  translationVi: string | null;
  translationEn: string | null;
  source: ContentSource;
}

export interface Vocabulary {
  id: string;
  dictEntryId: number | null;
  simplified: string;
  traditional: string;
  pinyin: string;
  zhuyin: string | null;
  partOfSpeech: string | null;
  definitionZh: string | null;
  hskLevel: number | null;
  tocflLevel: number | null;
  status: LearningStatus;
  isFavorite: boolean;
  notes: string | null;
  imagePath: string | null;
  audioPath: string | null;
  definitions: Definition[];
  examples: Example[];
  tags: Tag[];
  createdAt: string;
  updatedAt: string;
}

export interface Tag {
  id: string;
  name: string;
  color: string | null;
}

export interface Collection {
  id: string;
  name: string;
  description: string | null;
  folderId: string | null;
  itemCount: number;
  createdAt: string;
}

export interface Paginated<T> {
  items: T[];
  page: number;
  pageSize: number;
  total: number;
}

export interface DashboardStats {
  totalWords: number;
  byStatus: Record<LearningStatus, number>;
  addedThisWeek: number;
  streakDays: number;
  studySecondsTotal: number;
  weeklyActivity: { date: string; seconds: number; wordsAdded: number }[];
  recentWords: Pick<Vocabulary, 'id' | 'simplified' | 'traditional' | 'pinyin' | 'createdAt'>[];
}

export interface ApiError {
  error: { code: string; message: string; details?: unknown };
}
