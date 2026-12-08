import { describe, expect, it } from 'vitest';
import { newCardFields, type Flashcard } from '@clp/shared';
import { orderQueue } from './reviews';

function card(id: string, state: Flashcard['state'], due: string, createdAt = '2026-12-01T00:00:00Z'): Flashcard {
  return {
    ...newCardFields(new Date(due)), state, due, id, deckId: 'd', vocabularyId: null, direction: 'custom', front: id, back: id,
    suspended: false, correctCount: 0, incorrectCount: 0, createdAt, word: null,
  };
}

describe('orderQueue', () => {
  it('puts learning cards first and spreads new cards among reviews', () => {
    const q = orderQueue([
      card('n1', 'new', '2026-12-08T00:00:00Z', '2026-12-01T00:00:01Z'),
      card('n2', 'new', '2026-12-08T00:00:00Z', '2026-12-01T00:00:02Z'),
      card('r1', 'review', '2026-12-07T00:00:00Z'),
      card('r2', 'review', '2026-12-06T00:00:00Z'),
      card('r3', 'review', '2026-12-08T00:00:00Z'),
      card('r4', 'review', '2026-12-08T01:00:00Z'),
      card('l1', 'relearning', '2026-12-08T02:00:00Z'),
    ]);
    expect(q.map((c) => c.id)).toEqual(['l1', 'r2', 'r1', 'n1', 'r3', 'r4', 'n2']);
  });

  it('handles only new cards', () => {
    expect(orderQueue([card('a', 'new', '2026-12-08T00:00:00Z')]).map((c) => c.id)).toEqual(['a']);
  });
});
