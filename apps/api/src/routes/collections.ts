import { Router } from 'express';
import { z } from 'zod';
import { collectionInputSchema, tagInputSchema } from '@clp/shared';
import { ctx } from '../middleware/auth';
import { notFound, unwrap, unwrapOne } from '../lib/errors';
import { mapCollection } from '../lib/mappers';

const idParam = z.object({ id: z.uuid() });

export function collectionsRouter() {
  const r = Router();

  r.get('/', async (req, res) => {
    const { db } = ctx(req);
    const rows = unwrap(
      await db.from('vocabulary_collections').select('*, collection_items(count)').order('created_at', { ascending: false }),
    ) as Record<string, unknown>[];
    res.json({ items: rows.map(mapCollection) });
  });

  r.get('/:id', async (req, res) => {
    const { db } = ctx(req);
    const { id } = idParam.parse(req.params);
    const row = unwrap(await db.from('vocabulary_collections').select('*, collection_items(count)').eq('id', id).maybeSingle());
    if (!row) throw notFound('Collection');
    res.json(mapCollection(row));
  });

  r.post('/', async (req, res) => {
    const { db, userId } = ctx(req);
    const input = collectionInputSchema.parse(req.body);
    const row = unwrapOne(
      await db
        .from('vocabulary_collections')
        .insert({ user_id: userId, name: input.name, description: input.description ?? null, folder_id: input.folderId ?? null })
        .select('*, collection_items(count)')
        .single(),
    );
    res.status(201).json(mapCollection(row));
  });

  r.patch('/:id', async (req, res) => {
    const { db } = ctx(req);
    const { id } = idParam.parse(req.params);
    const input = collectionInputSchema.partial().parse(req.body);
    const patch: Record<string, unknown> = {};
    if (input.name !== undefined) patch.name = input.name;
    if (input.description !== undefined) patch.description = input.description || null;
    if (input.folderId !== undefined) patch.folder_id = input.folderId;
    const rows = unwrap(
      await db.from('vocabulary_collections').update(patch).eq('id', id).select('*, collection_items(count)'),
    ) as Record<string, unknown>[];
    if (!rows[0]) throw notFound('Collection');
    res.json(mapCollection(rows[0]));
  });

  r.delete('/:id', async (req, res) => {
    const { db } = ctx(req);
    const { id } = idParam.parse(req.params);
    const rows = unwrap(await db.from('vocabulary_collections').delete().eq('id', id).select('id')) as unknown[];
    if (!rows.length) throw notFound('Collection');
    res.status(204).end();
  });

  // Add or remove words
  r.post('/:id/items', async (req, res) => {
    const { db, userId } = ctx(req);
    const { id } = idParam.parse(req.params);
    const { vocabularyIds } = z.object({ vocabularyIds: z.array(z.uuid()).min(1).max(500) }).parse(req.body);
    unwrap(
      await db
        .from('collection_items')
        .upsert(vocabularyIds.map((v) => ({ collection_id: id, vocabulary_id: v, user_id: userId })), { ignoreDuplicates: true }),
    );
    res.status(204).end();
  });

  r.delete('/:id/items', async (req, res) => {
    const { db } = ctx(req);
    const { id } = idParam.parse(req.params);
    const { vocabularyIds } = z.object({ vocabularyIds: z.array(z.uuid()).min(1).max(500) }).parse(req.body);
    unwrap(await db.from('collection_items').delete().eq('collection_id', id).in('vocabulary_id', vocabularyIds));
    res.status(204).end();
  });

  return r;
}

export function foldersRouter() {
  const r = Router();
  const folderSchema = z.object({ name: z.string().trim().min(1).max(120), parentId: z.uuid().nullable().optional() });

  r.get('/', async (req, res) => {
    const { db } = ctx(req);
    const rows = unwrap(await db.from('folders').select('id, name, parent_id').order('name')) as { id: string; name: string; parent_id: string | null }[];
    res.json({ items: rows.map((f) => ({ id: f.id, name: f.name, parentId: f.parent_id })) });
  });
  r.post('/', async (req, res) => {
    const { db, userId } = ctx(req);
    const input = folderSchema.parse(req.body);
    const f = unwrapOne(
      await db.from('folders').insert({ user_id: userId, name: input.name, parent_id: input.parentId ?? null }).select('id, name, parent_id').single(),
    ) as { id: string; name: string; parent_id: string | null };
    res.status(201).json({ id: f.id, name: f.name, parentId: f.parent_id });
  });
  r.patch('/:id', async (req, res) => {
    const { db } = ctx(req);
    const { id } = idParam.parse(req.params);
    const input = folderSchema.partial().parse(req.body);
    const patch: Record<string, unknown> = {};
    if (input.name !== undefined) patch.name = input.name;
    if (input.parentId !== undefined) patch.parent_id = input.parentId;
    const rows = unwrap(await db.from('folders').update(patch).eq('id', id).select('id, name, parent_id')) as { id: string; name: string; parent_id: string | null }[];
    if (!rows[0]) throw notFound('Folder');
    res.json({ id: rows[0].id, name: rows[0].name, parentId: rows[0].parent_id });
  });
  r.delete('/:id', async (req, res) => {
    const { db } = ctx(req);
    const { id } = idParam.parse(req.params);
    const rows = unwrap(await db.from('folders').delete().eq('id', id).select('id')) as unknown[];
    if (!rows.length) throw notFound('Folder');
    res.status(204).end();
  });
  return r;
}

export function tagsRouter() {
  const r = Router();
  r.get('/', async (req, res) => {
    const { db } = ctx(req);
    res.json({ items: unwrap(await db.from('vocabulary_tags').select('id, name, color').order('name')) });
  });
  r.post('/', async (req, res) => {
    const { db, userId } = ctx(req);
    const input = tagInputSchema.parse(req.body);
    const tag = unwrapOne(
      await db.from('vocabulary_tags').insert({ user_id: userId, name: input.name, color: input.color ?? null }).select('id, name, color').single(),
    );
    res.status(201).json(tag);
  });
  r.patch('/:id', async (req, res) => {
    const { db } = ctx(req);
    const { id } = idParam.parse(req.params);
    const input = tagInputSchema.partial().parse(req.body);
    const rows = unwrap(await db.from('vocabulary_tags').update(input).eq('id', id).select('id, name, color')) as unknown[];
    if (!rows[0]) throw notFound('Tag');
    res.json(rows[0]);
  });
  r.delete('/:id', async (req, res) => {
    const { db } = ctx(req);
    const { id } = idParam.parse(req.params);
    const rows = unwrap(await db.from('vocabulary_tags').delete().eq('id', id).select('id')) as unknown[];
    if (!rows.length) throw notFound('Tag');
    res.status(204).end();
  });
  return r;
}
