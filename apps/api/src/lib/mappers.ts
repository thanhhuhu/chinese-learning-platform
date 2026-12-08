import type { Collection, DictEntry, Vocabulary } from '@clp/shared';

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
