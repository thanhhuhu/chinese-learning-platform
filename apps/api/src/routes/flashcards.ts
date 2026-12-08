import { Router } from 'express';
import { z } from 'zod';
import {
  addWordCardsSchema,
  cardQuerySchema,
  cardUpdateSchema,
  customCardSchema,
  deckInputSchema,
  generateCardsSchema,
  newCardFields,
  wordSupportsDirection,
  type CardDirection,
  type GenerateCardsResult,
} from '@clp/shared';
import { ctx } from '../middleware/auth';
import { HttpError, notFound, unwrap, unwrapOne } from '../lib/errors';
import { CARD_SELECT, mapDeck, mapFlashcard, srsFieldsToRow } from '../lib/mappers';
import { sanitizeFilterValue } from '../lib/text';
import type { Db } from '../lib/supabase';

const idParam = z.object({ id: z.uuid() });
const CHUNK = 100;
const MAX_COLLECTION_WORDS = 5000;

type DeckRow = { id: string; directions: CardDirection[]; source_collection_id: string | null };

async function getDeckRow(db: Db, id: string): Promise<DeckRow> {
  const row = unwrap(await db.from('flashcard_decks').select('id, directions, source_collection_id').eq('id', id).maybeSingle()) as DeckRow | null;
  if (!row) throw notFound('Deck');
  return row;
}

async function deckCounts(db: Db) {
  const rows = unwrap(await db.rpc('flashcard_deck_counts')) as Record<string, unknown>[] | null;
  return new Map((rows ?? []).map((r) => [r.deck_id as string, r]));
}

/**
 * Creates the missing cards for these words and directions. Words without the
 * content a direction needs (for example no Vietnamese meaning) are skipped
 * and counted, never filled with invented text.
 */
export async function createWordCards(
  db: Db,
  userId: string,
  deckId: string,
  vocabularyIds: string[],
  directions: CardDirection[],
): Promise<GenerateCardsResult> {
  const result: GenerateCardsResult = { created: 0, existing: 0, skippedMissingContent: 0 };
  const ids = [...new Set(vocabularyIds)];
  for (let i = 0; i < ids.length; i += CHUNK) {
    const chunk = ids.slice(i, i + CHUNK);
    const words = unwrap(
      await db.from('vocabulary').select('id, created_at, vocabulary_definitions(lang)').in('id', chunk).order('created_at'),
    ) as { id: string; vocabulary_definitions: { lang: string }[] }[];
    const existing = unwrap(
      await db.from('flashcards').select('vocabulary_id, direction').eq('deck_id', deckId).in('vocabulary_id', chunk),
    ) as { vocabulary_id: string; direction: CardDirection }[];
    const have = new Set(existing.map((e) => `${e.vocabulary_id}:${e.direction}`));

    const now = Date.now();
    const rows: Record<string, unknown>[] = [];
    for (const w of words) {
      for (const direction of directions) {
        if (have.has(`${w.id}:${direction}`)) {
          result.existing++;
        } else if (!wordSupportsDirection({ definitions: w.vocabulary_definitions ?? [] }, direction)) {
          result.skippedMissingContent++;
        } else {
          // Spread created_at by a millisecond so new cards come up in the order the words were added.
          const createdAt = new Date(now + rows.length).toISOString();
          rows.push({
            user_id: userId, deck_id: deckId, vocabulary_id: w.id, direction, created_at: createdAt,
            ...srsFieldsToRow(newCardFields(new Date(createdAt))),
          });
        }
      }
    }
    if (rows.length) {
      const inserted = unwrap(
        await db.from('flashcards').upsert(rows, { onConflict: 'deck_id,vocabulary_id,direction', ignoreDuplicates: true }).select('id'),
      ) as unknown[] | null;
      const n = inserted?.length ?? rows.length;
      result.created += n;
      result.existing += rows.length - n;
    }
  }
  return result;
}

async function collectionWordIds(db: Db, collectionId: string): Promise<string[]> {
  const col = unwrap(await db.from('vocabulary_collections').select('id').eq('id', collectionId).maybeSingle());
  if (!col) throw notFound('Collection');
  const rows = unwrap(
    await db.from('collection_items').select('vocabulary_id').eq('collection_id', collectionId).order('position').range(0, MAX_COLLECTION_WORDS - 1),
  ) as { vocabulary_id: string }[];
  return rows.map((r) => r.vocabulary_id);
}

export function flashcardsRouter() {
  const r = Router();

  // ---------------------------------------------------------------- decks
  r.get('/decks', async (req, res) => {
    const { db } = ctx(req);
    const [rows, counts] = await Promise.all([
      db.from('flashcard_decks').select('*').order('created_at', { ascending: false }).then(unwrap) as Promise<Record<string, unknown>[]>,
      deckCounts(db),
    ]);
    res.json({ items: rows.map((d) => mapDeck(d, counts.get(d.id as string))) });
  });

  r.get('/decks/:id', async (req, res) => {
    const { db } = ctx(req);
    const { id } = idParam.parse(req.params);
    const row = unwrap(await db.from('flashcard_decks').select('*').eq('id', id).maybeSingle()) as Record<string, unknown> | null;
    if (!row) throw notFound('Deck');
    const counts = await deckCounts(db);
    res.json(mapDeck(row, counts.get(id)));
  });

  r.post('/decks', async (req, res) => {
    const { db, userId } = ctx(req);
    const input = deckInputSchema.parse(req.body);
    const row = unwrapOne(
      await db
        .from('flashcard_decks')
        .insert({
          user_id: userId,
          name: input.name,
          description: input.description || null,
          directions: input.directions,
          source_collection_id: input.sourceCollectionId ?? null,
        })
        .select('*')
        .single(),
    );
    let generated: GenerateCardsResult | null = null;
    if (input.sourceCollectionId) {
      const ids = await collectionWordIds(db, input.sourceCollectionId);
      generated = await createWordCards(db, userId, row.id as string, ids, input.directions);
    }
    const counts = await deckCounts(db);
    res.status(201).json({ deck: mapDeck(row, counts.get(row.id as string)), generated });
  });

  r.patch('/decks/:id', async (req, res) => {
    const { db } = ctx(req);
    const { id } = idParam.parse(req.params);
    const input = deckInputSchema.partial().parse(req.body);
    const patch: Record<string, unknown> = {};
    if (input.name !== undefined) patch.name = input.name;
    if (input.description !== undefined) patch.description = input.description || null;
    if (input.directions !== undefined) patch.directions = input.directions;
    if (input.sourceCollectionId !== undefined) patch.source_collection_id = input.sourceCollectionId;
    const rows = unwrap(await db.from('flashcard_decks').update(patch).eq('id', id).select('*')) as Record<string, unknown>[];
    if (!rows[0]) throw notFound('Deck');
    const counts = await deckCounts(db);
    res.json(mapDeck(rows[0], counts.get(id)));
  });

  r.delete('/decks/:id', async (req, res) => {
    const { db } = ctx(req);
    const { id } = idParam.parse(req.params);
    const rows = unwrap(await db.from('flashcard_decks').delete().eq('id', id).select('id')) as unknown[];
    if (!rows.length) throw notFound('Deck');
    res.status(204).end();
  });

  // ---------------------------------------------------------------- cards in a deck
  r.get('/decks/:id/cards', async (req, res) => {
    const { db } = ctx(req);
    const { id } = idParam.parse(req.params);
    const q = cardQuerySchema.parse(req.query);
    let query = db.from('flashcards').select(CARD_SELECT, { count: 'exact' }).eq('deck_id', id);

    if (q.state === 'suspended') query = query.eq('suspended', true);
    else if (q.state === 'due') query = query.eq('suspended', false).neq('state', 'new').lte('due', new Date().toISOString());
    else if (q.state) query = query.eq('suspended', false).eq('state', q.state);

    const term = q.q ? sanitizeFilterValue(q.q) : '';
    if (term) {
      const words = unwrap(
        await db
          .from('vocabulary')
          .select('id')
          .or(`simplified.ilike.*${term}*,traditional.ilike.*${term}*,pinyin.ilike.*${term}*,pinyin_plain.ilike.*${term.replace(/\s+/g, '')}*`)
          .limit(500),
      ) as { id: string }[];
      const ors = [`front.ilike.*${term}*`, `back.ilike.*${term}*`];
      if (words.length) ors.push(`vocabulary_id.in.(${words.map((w) => w.id).join(',')})`);
      query = query.or(ors.join(','));
    }

    switch (q.sort) {
      case 'created_desc':
        query = query.order('created_at', { ascending: false });
        break;
      case 'difficulty_desc':
        query = query.order('difficulty', { ascending: false });
        break;
      case 'lapses_desc':
        query = query.order('lapses', { ascending: false }).order('difficulty', { ascending: false });
        break;
      default:
        query = query.order('due').order('created_at');
    }
    const from = (q.page - 1) * q.pageSize;
    const { data, error, count } = await query.range(from, from + q.pageSize - 1);
    if (error) unwrap({ data, error });
    res.json({ items: ((data ?? []) as Record<string, unknown>[]).map((c) => mapFlashcard(c)), page: q.page, pageSize: q.pageSize, total: count ?? 0 });
  });

  // Add words chosen by hand
  r.post('/decks/:id/cards', async (req, res) => {
    const { db, userId } = ctx(req);
    const { id } = idParam.parse(req.params);
    const input = addWordCardsSchema.parse(req.body);
    const deck = await getDeckRow(db, id);
    res.status(201).json(await createWordCards(db, userId, id, input.vocabularyIds, input.directions ?? deck.directions));
  });

  // A free-text card
  r.post('/decks/:id/custom-cards', async (req, res) => {
    const { db, userId } = ctx(req);
    const { id } = idParam.parse(req.params);
    const input = customCardSchema.parse(req.body);
    await getDeckRow(db, id);
    const row = unwrapOne(
      await db
        .from('flashcards')
        .insert({ user_id: userId, deck_id: id, direction: 'custom', front: input.front, back: input.back, ...srsFieldsToRow(newCardFields()) })
        .select(CARD_SELECT)
        .single(),
    );
    res.status(201).json(mapFlashcard(row));
  });

  // Create cards from a collection (the deck's own source collection by default)
  r.post('/decks/:id/generate', async (req, res) => {
    const { db, userId } = ctx(req);
    const { id } = idParam.parse(req.params);
    const input = generateCardsSchema.parse(req.body ?? {});
    const deck = await getDeckRow(db, id);
    const collectionId = input.collectionId ?? deck.source_collection_id;
    if (!collectionId) throw new HttpError(400, 'invalid_value', 'Choose a collection to generate cards from');
    const ids = await collectionWordIds(db, collectionId);
    res.json(await createWordCards(db, userId, id, ids, input.directions ?? deck.directions));
  });

  // ---------------------------------------------------------------- single card
  r.get('/cards/:id', async (req, res) => {
    const { db } = ctx(req);
    const { id } = idParam.parse(req.params);
    const row = unwrap(await db.from('flashcards').select(CARD_SELECT).eq('id', id).maybeSingle()) as Record<string, unknown> | null;
    if (!row) throw notFound('Card');
    res.json(mapFlashcard(row));
  });

  r.patch('/cards/:id', async (req, res) => {
    const { db } = ctx(req);
    const { id } = idParam.parse(req.params);
    const input = cardUpdateSchema.parse(req.body);
    const current = unwrap(await db.from('flashcards').select('id, direction, vocabulary_id').eq('id', id).maybeSingle()) as
      | { id: string; direction: CardDirection; vocabulary_id: string | null }
      | null;
    if (!current) throw notFound('Card');
    if ((input.front !== undefined || input.back !== undefined) && current.direction !== 'custom') {
      throw new HttpError(400, 'invalid_value', 'Only custom cards have editable text; edit the word instead');
    }
    const patch: Record<string, unknown> = {};
    if (input.suspended !== undefined) patch.suspended = input.suspended;
    if (input.front !== undefined) patch.front = input.front;
    if (input.back !== undefined) patch.back = input.back;
    if (input.reset) Object.assign(patch, srsFieldsToRow(newCardFields()), { correct_count: 0, incorrect_count: 0 });
    const rows = unwrap(await db.from('flashcards').update(patch).eq('id', id).select(CARD_SELECT)) as Record<string, unknown>[];
    if (!rows[0]) throw notFound('Card');
    if (current.vocabulary_id && (input.suspended !== undefined || input.reset)) {
      unwrap(await db.rpc('refresh_vocabulary_status', { p_vocabulary_id: current.vocabulary_id }));
    }
    res.json(mapFlashcard(rows[0]));
  });

  r.delete('/cards/:id', async (req, res) => {
    const { db } = ctx(req);
    const { id } = idParam.parse(req.params);
    const rows = unwrap(await db.from('flashcards').delete().eq('id', id).select('id')) as unknown[];
    if (!rows.length) throw notFound('Card');
    res.status(204).end();
  });

  r.post('/cards/bulk-delete', async (req, res) => {
    const { db } = ctx(req);
    const { ids } = z.object({ ids: z.array(z.uuid()).min(1).max(500) }).parse(req.body);
    unwrap(await db.from('flashcards').delete().in('id', ids));
    res.status(204).end();
  });

  return r;
}
