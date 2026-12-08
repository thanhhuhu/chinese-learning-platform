/**
 * Spaced repetition: a thin wrapper around ts-fsrs (FSRS-6 weights, MIT).
 * The API is the only place that writes scheduling state; the web app uses
 * the same functions to preview the interval behind each answer button.
 */
import { createEmptyCard, fsrs, generatorParameters, Rating, State, type Card, type Grade } from 'ts-fsrs';
import type { CardDirection, CardState, LearningStatus, ReviewRating, SrsCardFields } from './types';

export const CARD_STATES = ['new', 'learning', 'review', 'relearning'] as const satisfies readonly CardState[];
export const REVIEW_RATINGS = ['again', 'hard', 'good', 'easy'] as const satisfies readonly ReviewRating[];

/** A word counts as "mastered" once every card for it is in review with an interval of at least this many days. */
export const MASTERED_INTERVAL_DAYS = 21;
export const DEFAULT_DESIRED_RETENTION = 0.9;

const STATE_TO_FSRS: Record<CardState, State> = {
  new: State.New,
  learning: State.Learning,
  review: State.Review,
  relearning: State.Relearning,
};
const FSRS_TO_STATE: Record<State, CardState> = {
  [State.New]: 'new',
  [State.Learning]: 'learning',
  [State.Review]: 'review',
  [State.Relearning]: 'relearning',
};
const RATING_TO_FSRS: Record<ReviewRating, Grade> = {
  again: Rating.Again,
  hard: Rating.Hard,
  good: Rating.Good,
  easy: Rating.Easy,
};

export const ratingToNumber = (r: ReviewRating): 1 | 2 | 3 | 4 => RATING_TO_FSRS[r] as 1 | 2 | 3 | 4;
export const ratingFromNumber = (n: number): ReviewRating => REVIEW_RATINGS[n - 1] ?? 'again';

export interface SchedulerOptions {
  /** Target probability of recalling a card when it comes due (0.7 to 0.97). */
  desiredRetention?: number;
  /** Spread long intervals by a few percent so cards added together do not stay bunched. */
  fuzz?: boolean;
}

export function createScheduler({ desiredRetention = DEFAULT_DESIRED_RETENTION, fuzz = true }: SchedulerOptions = {}) {
  return fsrs(
    generatorParameters({
      request_retention: Math.min(0.97, Math.max(0.7, desiredRetention)),
      maximum_interval: 36500,
      enable_fuzz: fuzz,
      enable_short_term: true,
      learning_steps: ['1m', '10m'],
      relearning_steps: ['10m'],
    }),
  );
}

/** Scheduling fields of a card that has never been reviewed. */
export function newCardFields(now: Date = new Date()): SrsCardFields {
  return fromFsrsCard(createEmptyCard(now));
}

export function toFsrsCard(c: SrsCardFields): Card {
  return {
    due: new Date(c.due),
    stability: c.stability,
    difficulty: c.difficulty,
    elapsed_days: c.elapsedDays,
    scheduled_days: c.scheduledDays,
    learning_steps: c.learningSteps,
    reps: c.reps,
    lapses: c.lapses,
    state: STATE_TO_FSRS[c.state],
    last_review: c.lastReview ? new Date(c.lastReview) : undefined,
  };
}

export function fromFsrsCard(c: Card): SrsCardFields {
  return {
    state: FSRS_TO_STATE[c.state],
    due: c.due.toISOString(),
    stability: c.stability,
    difficulty: c.difficulty,
    elapsedDays: c.elapsed_days,
    scheduledDays: c.scheduled_days,
    learningSteps: c.learning_steps,
    reps: c.reps,
    lapses: c.lapses,
    lastReview: c.last_review ? c.last_review.toISOString() : null,
  };
}

/** Applies one answer to a card and returns its new scheduling fields. Pure: the input is not changed. */
export function scheduleReview(card: SrsCardFields, rating: ReviewRating, now: Date, options?: SchedulerOptions): SrsCardFields {
  const f = createScheduler(options);
  return fromFsrsCard(f.next(toFsrsCard(card), now, RATING_TO_FSRS[rating]).card);
}

/** What each answer would do, for the labels under the answer buttons. Fuzz is off, so values are approximate. */
export function previewReview(card: SrsCardFields, now: Date, options?: SchedulerOptions): Record<ReviewRating, { due: string; seconds: number }> {
  const f = createScheduler({ ...options, fuzz: false });
  const preview = f.repeat(toFsrsCard(card), now);
  const out = {} as Record<ReviewRating, { due: string; seconds: number }>;
  for (const r of REVIEW_RATINGS) {
    const due = preview[RATING_TO_FSRS[r]].card.due;
    out[r] = { due: due.toISOString(), seconds: Math.max(0, Math.round((due.getTime() - now.getTime()) / 1000)) };
  }
  return out;
}

/** Estimated probability (0 to 1) of recalling the card at `now`. New cards return 0. */
export function retrievability(card: SrsCardFields, now: Date, options?: SchedulerOptions): number {
  if (card.state === 'new') return 0;
  return createScheduler(options).get_retrievability(toFsrsCard(card), now, false);
}

/**
 * Learning status of a word derived from its cards (suspended cards ignored).
 * Mirrors public.refresh_vocabulary_status in the database.
 */
export function vocabularyStatusFromCards(cards: Pick<SrsCardFields, 'state' | 'scheduledDays'>[]): LearningStatus {
  if (!cards.length) return 'new';
  if (cards.every((c) => c.state === 'review' && c.scheduledDays >= MASTERED_INTERVAL_DAYS)) return 'mastered';
  if (cards.some((c) => c.state === 'learning' || c.state === 'relearning')) return 'learning';
  if (cards.some((c) => c.state === 'review')) return 'review';
  return 'new';
}

/**
 * Whether a word has the content a card direction needs. Cards are never
 * made with invented content: a word with no Vietnamese meaning gets no
 * Vietnamese card until the learner adds one.
 */
export function wordSupportsDirection(word: { definitions: { lang: string }[] }, direction: CardDirection): boolean {
  switch (direction) {
    case 'hanzi_vi':
    case 'vi_hanzi':
      return word.definitions.some((d) => d.lang === 'vi');
    case 'hanzi_en':
      return word.definitions.some((d) => d.lang === 'en');
    case 'custom':
      return false;
    default:
      return true;
  }
}
