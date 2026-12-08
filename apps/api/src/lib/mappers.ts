import { ratingFromNumber, type Collection, type Deck, type DeckCounts, type DictEntry, type Flashcard, type FlashcardWord, type ReviewLogEntry, type SrsCardFields, type Vocabulary } from '@clp/shared';

/* eslint-disable @typescript-eslint/no-explicit-any */
type Row = Record<string, any>;

export function mapDictEntry(r: Row): DictEntry {
  return {
    id: r.id,
    simplified: r.simplified,
    traditional: r.traditional,
    pinyinNumbered: r.pinyin_numbered,
    pinyinMarked: r.pinyin_marked,
    zhuyin: r.zhuyin ?? null,
    source: r.source,
    senses: ((r.dict_senses ?? []) as Row[])
      .sort((a, b) => a.lang.localeCompare(b.lang) || a.position - b.position)
      .map((s) => ({ lang: s.lang, gloss: s.gloss, source: s.source, verified: s.verified })),
    levels: ((r.word_levels ?? []) as Row[]).map((l) => ({ system: l.system, level: String(l.level) })),
  };
}

export const VOCAB_SELECT =
  '*, vocabulary_definitions(*), vocabulary_examples(*), vocabulary_tag_links(vocabulary_tags(id, name, color))';

export function mapVocabulary(r: Row): Vocabulary {
  return {
    id: r.id,
    dictEntryId: r.dict_entry_id ?? null,
    simplified: r.simplified,
    traditional: r.traditional,
    pinyin: r.pinyin,
    zhuyin: r.zhuyin ?? null,
    partOfSpeech: r.part_of_speech ?? null,
    definitionZh: r.definition_zh ?? null,
    hskLevel: r.hsk_level ?? null,
    tocflLevel: r.tocfl_level ?? null,
    status: r.status,
    isFavorite: r.is_favorite,
    notes: r.notes ?? null,
    imagePath: r.image_path ?? null,
    audioPath: r.audio_path ?? null,
    definitions: ((r.vocabulary_definitions ?? []) as Row[])
      .sort((a, b) => a.position - b.position)
      .map((d) => ({ id: d.id, lang: d.lang, text: d.text, source: d.source, position: d.position })),
    examples: ((r.vocabulary_examples ?? []) as Row[]).map((e) => ({
      id: e.id,
      chinese: e.chinese,
      pinyin: e.pinyin ?? null,
      translationVi: e.translation_vi ?? null,
      translationEn: e.translation_en ?? null,
      source: e.source,
    })),
    tags: ((r.vocabulary_tag_links ?? []) as Row[])
      .map((l) => l.vocabulary_tags)
      .filter(Boolean)
      .map((t: Row) => ({ id: t.id, name: t.name, color: t.color ?? null })),
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  };
}

export function mapCollection(r: Row): Collection {
  return {
    id: r.id,
    name: r.name,
    description: r.description ?? null,
    folderId: r.folder_id ?? null,
    itemCount: r.collection_items?.[0]?.count ?? 0,
    createdAt: r.created_at,
  };
}

// ---------------------------------------------------------------------------
// Flashcards
// ---------------------------------------------------------------------------

const EMPTY_COUNTS: DeckCounts = { total: 0, new: 0, learning: 0, review: 0, suspended: 0, due: 0 };

export function mapDeck(r: Row, counts?: Row): Deck {
  return {
    id: r.id,
    name: r.name,
    description: r.description ?? null,
    directions: r.directions ?? [],
    sourceCollectionId: r.source_collection_id ?? null,
    createdAt: r.created_at,
    counts: counts
      ? {
          total: counts.total_count ?? 0,
          new: counts.new_count ?? 0,
          learning: counts.learning_count ?? 0,
          review: counts.review_count ?? 0,
          suspended: counts.suspended_count ?? 0,
          due: counts.due_count ?? 0,
        }
      : { ...EMPTY_COUNTS },
  };
}

/** Embedded word for a card: only what the card faces need. */
export const CARD_WORD_SELECT =
  'vocabulary(id, simplified, traditional, pinyin, zhuyin, audio_path, vocabulary_definitions(id, lang, text, source, position))';
export const CARD_SELECT = `*, ${CARD_WORD_SELECT}`;

export function mapCardWord(r: Row | null | undefined): FlashcardWord | null {
  if (!r) return null;
  return {
    id: r.id,
    simplified: r.simplified,
    traditional: r.traditional,
    pinyin: r.pinyin,
    zhuyin: r.zhuyin ?? null,
    audioPath: r.audio_path ?? null,
    definitions: ((r.vocabulary_definitions ?? []) as Row[])
      .sort((a, b) => a.position - b.position)
      .map((d) => ({ id: d.id, lang: d.lang, text: d.text, source: d.source, position: d.position })),
  };
}

export function mapSrsFields(r: Row): SrsCardFields {
  return {
    state: r.state,
    due: new Date(r.due).toISOString(),
    stability: Number(r.stability),
    difficulty: Number(r.difficulty),
    elapsedDays: r.elapsed_days,
    scheduledDays: r.scheduled_days,
    learningSteps: r.learning_steps,
    reps: r.reps,
    lapses: r.lapses,
    lastReview: r.last_review ? new Date(r.last_review).toISOString() : null,
  };
}

export function mapFlashcard(r: Row, word?: FlashcardWord | null): Flashcard {
  return {
    id: r.id,
    deckId: r.deck_id,
    vocabularyId: r.vocabulary_id ?? null,
    direction: r.direction,
    front: r.front ?? null,
    back: r.back ?? null,
    suspended: r.suspended,
    correctCount: r.correct_count,
    incorrectCount: r.incorrect_count,
    createdAt: new Date(r.created_at).toISOString(),
    ...mapSrsFields(r),
    word: word !== undefined ? word : mapCardWord(r.vocabulary),
  };
}

/** Scheduling fields as database columns, for record_review(). */
export function srsFieldsToRow(c: SrsCardFields): Row {
  return {
    state: c.state,
    due: c.due,
    stability: c.stability,
    difficulty: c.difficulty,
    elapsed_days: c.elapsedDays,
    scheduled_days: c.scheduledDays,
    learning_steps: c.learningSteps,
    reps: c.reps,
    lapses: c.lapses,
    last_review: c.lastReview,
  };
}

export function mapReviewLog(r: Row): ReviewLogEntry {
  const card = r.flashcards as Row | null | undefined;
  return {
    id: r.id,
    cardId: r.card_id,
    deckId: r.deck_id,
    rating: ratingFromNumber(r.rating),
    stateBefore: r.state_before,
    scheduledDays: r.scheduled_days,
    stability: Number(r.stability),
    difficulty: Number(r.difficulty),
    reviewedAt: r.reviewed_at,
    durationMs: r.duration_ms,
    card: card ? { direction: card.direction, front: card.front ?? null, word: mapCardWord(card.vocabulary) } : undefined,
  };
}
