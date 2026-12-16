import type { z } from 'zod';
import type { cardDirectionSchema, cardStateSchema, contentSourceSchema, learningStatusSchema, levelSystemSchema, reviewRatingSchema } from './schemas';

export type LearningStatus = z.infer<typeof learningStatusSchema>;
export type ContentSource = z.infer<typeof contentSourceSchema>;
export type LevelSystem = z.infer<typeof levelSystemSchema>;
export type CardDirection = z.infer<typeof cardDirectionSchema>;
export type CardState = z.infer<typeof cardStateSchema>;
export type ReviewRating = z.infer<typeof reviewRatingSchema>;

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
  /** Cards due today (learning, relearning and review), before daily limits. */
  dueToday: number;
  reviewsToday: number;
}

// ---------------------------------------------------------------------------
// Flashcards and spaced repetition (Phase 2)
// ---------------------------------------------------------------------------

/** FSRS scheduling state stored on every card. */
export interface SrsCardFields {
  state: CardState;
  due: string;
  stability: number;
  difficulty: number;
  elapsedDays: number;
  scheduledDays: number;
  learningSteps: number;
  reps: number;
  lapses: number;
  lastReview: string | null;
}

export interface DeckCounts {
  total: number;
  new: number;
  learning: number;
  review: number;
  suspended: number;
  /** Learning cards due now plus review cards due today. */
  due: number;
}

export interface Deck {
  id: string;
  name: string;
  description: string | null;
  directions: CardDirection[];
  sourceCollectionId: string | null;
  createdAt: string;
  counts: DeckCounts;
}

/** The word a card is built from; content is read live, so edits to the word show on its cards. */
export type FlashcardWord = Pick<Vocabulary, 'id' | 'simplified' | 'traditional' | 'pinyin' | 'zhuyin' | 'audioPath' | 'definitions'>;

export interface Flashcard extends SrsCardFields {
  id: string;
  deckId: string;
  vocabularyId: string | null;
  direction: CardDirection;
  /** Only for custom cards. */
  front: string | null;
  back: string | null;
  suspended: boolean;
  correctCount: number;
  incorrectCount: number;
  createdAt: string;
  word: FlashcardWord | null;
}

export interface ReviewLogEntry {
  id: string;
  cardId: string;
  deckId: string;
  rating: ReviewRating;
  /** Card state before the answer. */
  stateBefore: CardState;
  scheduledDays: number;
  stability: number;
  difficulty: number;
  reviewedAt: string;
  durationMs: number;
  card?: Pick<Flashcard, 'direction' | 'front' | 'word'> | null;
}

export interface ReviewResult {
  logId: string;
  card: Flashcard;
}

/**
 * Outcome of one synced answer:
 * applied   - stored and the card moved on;
 * duplicate - already stored by an earlier send;
 * missing   - the card was deleted meanwhile, so the answer is dropped.
 */
export type ReviewSyncStatus = 'applied' | 'duplicate' | 'missing';

export interface ReviewSyncResult {
  results: { clientId: string; status: ReviewSyncStatus; card: Flashcard | null }[];
  sessions: number;
}

export interface GenerateCardsResult {
  created: number;
  /** Already in the deck. */
  existing: number;
  /** Word lacks the field this direction needs (for example no Vietnamese meaning). */
  skippedMissingContent: number;
}

export interface ReviewQueue {
  cards: Flashcard[];
  limits: { newPerDay: number; reviewsPerDay: number; newDoneToday: number; reviewsDoneToday: number };
  desiredRetention: number;
}

/** Cards saved on the device so reviews keep working without a connection. */
export interface OfflinePack extends ReviewQueue {
  /** When the pack was made (server time). */
  createdAt: string;
  days: number;
}

export interface ReviewStats {
  days: number;
  cards: { total: number; new: number; learning: number; review: number; relearning: number; suspended: number; mature: number };
  today: { reviews: number; newCards: number; again: number; durationMs: number; due: number };
  /** Share of reviews of cards in review state answered Hard, Good or Easy, over the period. Null with no data. */
  retention: number | null;
  totals: { reviews: number; correct: number; incorrect: number; durationMs: number };
  streakDays: number;
  daily: { date: string; again: number; hard: number; good: number; easy: number; durationMs: number }[];
  forecast: { date: string; count: number }[];
  hardest: { cardId: string; direction: CardDirection; lapses: number; difficulty: number; label: string }[];
}

export interface ApiError {
  error: { code: string; message: string; details?: unknown };
}

// ---------------------------------------------------------------------------
// Skills (Phase 3)
// ---------------------------------------------------------------------------
export type WritingMode = 'trace' | 'guided' | 'memory' | 'dictation';
export type PracticeKind = 'tone' | 'dictation' | 'pronunciation' | 'listening';

export interface WritingAttempt {
  id: string;
  char: string;
  mode: WritingMode;
  vocabularyId: string | null;
  strokeCount: number;
  mistakes: number;
  score: number;
  durationMs: number;
  createdAt: string;
}

export interface CharacterProgress {
  char: string;
  attempts: number;
  bestScore: number;
  lastScore: number;
  /** Average of the last five attempts. */
  recentAverage: number;
  lastPracticedAt: string;
}

/** A word to practise, with only the fields drills need. */
export interface PracticeWord {
  id: string;
  simplified: string;
  traditional: string;
  pinyin: string;
  audioPath: string | null;
  meaningVi: string | null;
  meaningEn: string | null;
}

/** A character to practise writing, with a word it appears in. */
export interface WritingItem {
  char: string;
  word: PracticeWord | null;
  progress: CharacterProgress | null;
}

export interface WritingOverview {
  totals: { attempts: number; characters: number; passed: number; averageScore: number | null; minutes: number };
  weak: CharacterProgress[];
  recent: CharacterProgress[];
}

export interface PracticeAttempt {
  id: string;
  kind: PracticeKind;
  item: string;
  vocabularyId: string | null;
  materialId: string | null;
  correct: boolean | null;
  score: number | null;
  expected: string | null;
  answer: string | null;
  durationMs: number;
  createdAt: string;
}

export interface PracticeStats {
  days: number;
  byKind: Record<PracticeKind, { attempts: number; correct: number; scored: number; averageScore: number | null }>;
  perDay: { date: string; tone: number; dictation: number; pronunciation: number; listening: number }[];
  /** Tones most often confused in the tone drill: expected tone and what was answered. */
  toneConfusions: { expected: number; answered: number; count: number }[];
}

export interface ListeningLine {
  speaker?: string | null;
  simplified: string;
  traditional?: string | null;
  pinyin?: string | null;
  vi?: string | null;
  en?: string | null;
}

export interface ListeningMaterialSummary {
  id: string;
  slug: string | null;
  title: string;
  titleVi: string | null;
  description: string | null;
  hskLevel: number | null;
  /** "app" lessons ship with the app; "user" lessons were added by the learner. */
  source: 'app' | 'user';
  lineCount: number;
  hasAudio: boolean;
  bestScore: number | null;
  completedAt: string | null;
  createdAt: string;
}

export interface ListeningMaterial extends ListeningMaterialSummary {
  lines: ListeningLine[];
  audioPath: string | null;
}
