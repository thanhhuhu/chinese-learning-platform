import { describe, expect, it } from 'vitest';
import { newCardFields, previewReview, retrievability, scheduleReview, vocabularyStatusFromCards, wordSupportsDirection } from './srs';

const now = new Date('2026-12-08T02:00:00Z');

describe('FSRS wrapper', () => {
  it('starts new cards due now with no history', () => {
    const c = newCardFields(now);
    expect(c).toMatchObject({ state: 'new', reps: 0, lapses: 0, lastReview: null, due: now.toISOString() });
  });

  it('moves a new card through the learning steps', () => {
    const again = scheduleReview(newCardFields(now), 'again', now, { fuzz: false });
    expect(again.state).toBe('learning');
    expect(new Date(again.due).getTime() - now.getTime()).toBe(60_000);
    const good = scheduleReview(newCardFields(now), 'good', now, { fuzz: false });
    expect(new Date(good.due).getTime() - now.getTime()).toBe(10 * 60_000);
    const easy = scheduleReview(newCardFields(now), 'easy', now, { fuzz: false });
    expect(easy.state).toBe('review');
    expect(easy.scheduledDays).toBeGreaterThanOrEqual(1);
  });

  it('orders preview intervals Again < Hard < Good < Easy for a review card', () => {
    let c = scheduleReview(newCardFields(now), 'easy', now, { fuzz: false });
    const later = new Date(c.due);
    c = scheduleReview(c, 'good', later, { fuzz: false });
    const p = previewReview(c, new Date(c.due));
    expect(p.again.seconds).toBeLessThan(p.hard.seconds);
    expect(p.hard.seconds).toBeLessThan(p.good.seconds);
    expect(p.good.seconds).toBeLessThan(p.easy.seconds);
  });

  it('counts a lapse when a review card is forgotten', () => {
    const c = scheduleReview(newCardFields(now), 'easy', now, { fuzz: false });
    const lapsed = scheduleReview(c, 'again', new Date(c.due), { fuzz: false });
    expect(lapsed).toMatchObject({ state: 'relearning', lapses: 1, reps: 2 });
  });

  it('asks for more reviews with a higher desired retention', () => {
    const c = scheduleReview(newCardFields(now), 'easy', now, { fuzz: false });
    const at = new Date(c.due);
    const low = scheduleReview(c, 'good', at, { fuzz: false, desiredRetention: 0.8 });
    const high = scheduleReview(c, 'good', at, { fuzz: false, desiredRetention: 0.95 });
    expect(high.scheduledDays).toBeLessThan(low.scheduledDays);
  });

  it('estimates recall probability that falls over time', () => {
    const c = scheduleReview(newCardFields(now), 'good', now, { fuzz: false });
    const r1 = retrievability(c, new Date(now.getTime() + 86_400_000));
    const r10 = retrievability(c, new Date(now.getTime() + 10 * 86_400_000));
    expect(r1).toBeGreaterThan(r10);
    expect(retrievability(newCardFields(now), now)).toBe(0);
  });
});

describe('word status from cards', () => {
  it('follows the least advanced card', () => {
    expect(vocabularyStatusFromCards([])).toBe('new');
    expect(vocabularyStatusFromCards([{ state: 'review', scheduledDays: 30 }, { state: 'learning', scheduledDays: 0 }])).toBe('learning');
    expect(vocabularyStatusFromCards([{ state: 'review', scheduledDays: 30 }, { state: 'review', scheduledDays: 3 }])).toBe('review');
    expect(vocabularyStatusFromCards([{ state: 'review', scheduledDays: 30 }, { state: 'review', scheduledDays: 21 }])).toBe('mastered');
  });
});

describe('card directions', () => {
  it('needs a Vietnamese meaning for Vietnamese cards and an English one for English cards', () => {
    const viOnly = { definitions: [{ lang: 'vi' }] };
    expect(wordSupportsDirection(viOnly, 'hanzi_vi')).toBe(true);
    expect(wordSupportsDirection(viOnly, 'vi_hanzi')).toBe(true);
    expect(wordSupportsDirection(viOnly, 'hanzi_en')).toBe(false);
    expect(wordSupportsDirection({ definitions: [] }, 'hanzi_vi')).toBe(false);
    expect(wordSupportsDirection({ definitions: [] }, 'pinyin_hanzi')).toBe(true);
    expect(wordSupportsDirection({ definitions: [] }, 'audio_hanzi')).toBe(true);
  });
});
