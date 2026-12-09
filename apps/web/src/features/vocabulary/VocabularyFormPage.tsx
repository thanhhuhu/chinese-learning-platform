import { useEffect, useId, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { useFieldArray, useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { useTranslation } from 'react-i18next';
import { ArrowLeft, Plus, Search, Trash2, X } from 'lucide-react';
import { toast } from 'sonner';
import { learningStatusSchema, type DictEntry, type Vocabulary } from '@clp/shared';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { FieldError, Input, Label, NativeSelect, Textarea } from '@/components/ui/input';
import { Badge, Switch, Skeleton } from '@/components/ui/misc';
import { ErrorState, PageHeader } from '@/components/common/states';
import { SourceBadge } from '@/components/chinese/badges';
import { HanziText, PinyinText } from '@/components/chinese/HanziText';
import { ApiRequestError } from '@/lib/api';
import { useDebounce } from '@/hooks/useDebounce';
import { useDictionarySearch } from '@/features/dictionary/api';
import { entryToVocabulary } from '@/features/dictionary/AddToVocabularyButton';
import { useCollections, useCreateTag, useCreateVocabulary, useTags, useUpdateVocabulary, useVocabulary } from './api';

const optionalLevel = z.union([z.literal(''), z.coerce.number().int().min(1).max(9)]);

const formSchema = z.object({
  simplified: z.string().trim().min(1).max(64),
  traditional: z.string().trim().max(64),
  pinyin: z.string().trim().min(1).max(200),
  zhuyin: z.string().trim().max(200),
  partOfSpeech: z.string().trim().max(40),
  definitionZh: z.string().trim().max(500),
  hskLevel: optionalLevel,
  tocflLevel: z.union([z.literal(''), z.coerce.number().int().min(1).max(7)]),
  status: learningStatusSchema,
  isFavorite: z.boolean(),
  notes: z.string().max(5000),
  definitions: z.array(z.object({ lang: z.enum(['vi', 'en']), text: z.string().trim().max(500), source: z.enum(['dictionary', 'user', 'ai']) })),
  examples: z.array(z.object({ chinese: z.string().trim().max(300), pinyin: z.string().trim().max(600), translationVi: z.string().trim().max(600) })),
  tagIds: z.array(z.string()),
  collectionIds: z.array(z.string()),
  dictEntryId: z.number().optional(),
});
type FormValues = z.input<typeof formSchema>;

const EMPTY: FormValues = {
  simplified: '', traditional: '', pinyin: '', zhuyin: '', partOfSpeech: '', definitionZh: '', hskLevel: '', tocflLevel: '',
  status: 'new', isFavorite: false, notes: '', definitions: [{ lang: 'vi', text: '', source: 'user' }], examples: [], tagIds: [], collectionIds: [],
};

function toForm(v: Vocabulary): FormValues {
  return {
    simplified: v.simplified, traditional: v.traditional, pinyin: v.pinyin, zhuyin: v.zhuyin ?? '', partOfSpeech: v.partOfSpeech ?? '',
    definitionZh: v.definitionZh ?? '', hskLevel: v.hskLevel ?? '', tocflLevel: v.tocflLevel ?? '', status: v.status, isFavorite: v.isFavorite,
    notes: v.notes ?? '', definitions: v.definitions.map((d) => ({ lang: d.lang, text: d.text, source: d.source })),
    examples: v.examples.map((e) => ({ chinese: e.chinese, pinyin: e.pinyin ?? '', translationVi: e.translationVi ?? '' })),
    tagIds: v.tags.map((t) => t.id), collectionIds: [], dictEntryId: v.dictEntryId ?? undefined,
  };
}

function DictionaryFill({ onPick }: { onPick: (v: Partial<FormValues>) => void }) {
  const { t } = useTranslation();
  const [q, setQ] = useState('');
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const listId = useId();
  const dq = useDebounce(q.trim(), 200);
  const res = useDictionarySearch(dq, 'auto', 10);
  const items = dq && res.data ? res.data.items : [];
  const typing = q.trim() !== dq;
  const loading = !!q.trim() && (typing || res.isFetching) && items.length === 0;
  const show = open && q.trim().length > 0;

  useEffect(() => setActive(0), [dq]);

  const pick = (e: DictEntry) => {
    const v = entryToVocabulary(e);
    onPick({
      simplified: v.simplified, traditional: v.traditional, pinyin: v.pinyin, zhuyin: v.zhuyin ?? '',
      hskLevel: v.hskLevel ?? '', tocflLevel: v.tocflLevel ?? '', dictEntryId: v.dictEntryId,
      definitions: v.definitions.length ? v.definitions : [{ lang: 'vi', text: '', source: 'user' }],
    });
    setQ('');
    setOpen(false);
    toast.success(t('vocabulary.filledFrom', { word: e.simplified }));
  };

  const onKeyDown = (ev: React.KeyboardEvent<HTMLInputElement>) => {
    if (ev.key === 'ArrowDown') {
      ev.preventDefault();
      setOpen(true);
      if (items.length) setActive((i) => (i + 1) % items.length);
    } else if (ev.key === 'ArrowUp') {
      ev.preventDefault();
      if (items.length) setActive((i) => (i - 1 + items.length) % items.length);
    } else if (ev.key === 'Enter') {
      // Never submit the whole form from the search box.
      ev.preventDefault();
      const e = items[active];
      if (show && e) pick(e);
    } else if (ev.key === 'Escape') {
      if (show) {
        ev.preventDefault();
        setOpen(false);
      }
    }
  };

  useEffect(() => {
    if (!show) return;
    document.getElementById(`${listId}-${active}`)?.scrollIntoView({ block: 'nearest' });
  }, [active, show, listId]);

  return (
    <div className="relative">
      <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
      <Input
        value={q}
        onChange={(e) => {
          setQ(e.target.value);
          setOpen(true);
        }}
        onFocus={() => setOpen(true)}
        onBlur={() => setOpen(false)}
        onKeyDown={onKeyDown}
        placeholder={t('dictionary.placeholder')}
        className="pl-9"
        aria-label={t('vocabulary.fromDictionary')}
        role="combobox"
        aria-autocomplete="list"
        aria-expanded={show}
        aria-controls={listId}
        aria-activedescendant={show && items[active] ? `${listId}-${active}` : undefined}
        autoComplete="off"
        spellCheck={false}
      />
      {show && (
        <div className="absolute inset-x-0 top-full z-40 mt-1 overflow-hidden rounded-lg border bg-popover shadow-lg">
          {items.length > 0 ? (
            <ul id={listId} role="listbox" aria-label={t('vocabulary.fromDictionary')} className="max-h-80 overflow-y-auto p-1">
              {items.map((e, i) => {
                const gloss = e.senses.find((s) => s.lang === 'vi')?.gloss ?? e.senses[0]?.gloss;
                const hsk = e.levels.find((l) => l.system.startsWith('hsk'));
                return (
                  <li
                    key={e.id}
                    id={`${listId}-${i}`}
                    role="option"
                    aria-selected={i === active}
                    // mousedown keeps focus in the input so blur doesn't close the list before the click lands
                    onMouseDown={(ev) => ev.preventDefault()}
                    onMouseEnter={() => setActive(i)}
                    onClick={() => pick(e)}
                    className={cn(
                      'flex cursor-pointer items-center gap-3 rounded-md px-2 py-1.5',
                      i === active ? 'bg-muted' : '',
                    )}
                  >
                    <HanziText simplified={e.simplified} traditional={e.traditional} className="shrink-0 text-lg" />
                    <PinyinText pinyin={e.pinyinNumbered} className="shrink-0 text-sm" />
                    {e.zhuyin && <span className="hidden shrink-0 text-xs text-muted-foreground sm:inline">{e.zhuyin}</span>}
                    <span className="min-w-0 flex-1 truncate text-sm text-muted-foreground">{gloss}</span>
                    {hsk && <Badge variant="outline" className="shrink-0">HSK {hsk.level}</Badge>}
                  </li>
                );
              })}
            </ul>
          ) : loading ? (
            <p className="px-3 py-2 text-sm text-muted-foreground">{t('vocabulary.searching')}</p>
          ) : res.isError ? (
            <p className="px-3 py-2 text-sm text-destructive">{t('common.errorBody')}</p>
          ) : (
            <div className="space-y-1 px-3 py-2 text-sm">
              <p>{t('dictionary.noResults', { q: dq })}</p>
              <p className="text-muted-foreground">{t('dictionary.noDataHint')}</p>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

export function VocabularyFormPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { id } = useParams();
  const isEdit = !!id;
  const existing = useVocabulary(id);
  const tags = useTags();
  const collections = useCollections();
  const createTag = useCreateTag();
  const create = useCreateVocabulary();
  const update = useUpdateVocabulary(id ?? '');
  const [newTag, setNewTag] = useState('');

  const form = useForm<FormValues>({ resolver: zodResolver(formSchema), defaultValues: EMPTY });
  const defs = useFieldArray({ control: form.control, name: 'definitions' });
  const exs = useFieldArray({ control: form.control, name: 'examples' });

  useEffect(() => {
    if (existing.data) form.reset(toForm(existing.data));
  }, [existing.data, form]);

  const tagIds = form.watch('tagIds');
  const collectionIds = form.watch('collectionIds');

  const onSubmit = form.handleSubmit(async (raw) => {
    const v = formSchema.parse(raw);
    const payload = {
      simplified: v.simplified,
      traditional: v.traditional || v.simplified,
      pinyin: v.pinyin,
      zhuyin: v.zhuyin || undefined,
      partOfSpeech: v.partOfSpeech,
      definitionZh: v.definitionZh,
      hskLevel: v.hskLevel === '' ? undefined : v.hskLevel,
      tocflLevel: v.tocflLevel === '' ? undefined : v.tocflLevel,
      status: v.status,
      isFavorite: v.isFavorite,
      notes: v.notes,
      dictEntryId: v.dictEntryId,
      definitions: v.definitions.filter((d) => d.text),
      examples: v.examples.filter((e) => e.chinese).map((e) => ({ ...e, source: 'user' as const })),
      tagIds: v.tagIds,
      ...(isEdit && v.collectionIds.length === 0 ? {} : { collectionIds: v.collectionIds }),
    };
    try {
      const saved = isEdit ? await update.mutateAsync(payload) : await create.mutateAsync(payload);
      toast.success(isEdit ? t('common.saved') : t('vocabulary.created'));
      navigate(`/vocabulary/${saved.id}`);
    } catch (err) {
      if (err instanceof ApiRequestError && err.status === 409) toast.error(t('vocabulary.duplicate'));
      else toast.error((err as Error).message);
    }
  });

  if (isEdit && existing.isError) return <ErrorState onRetry={() => void existing.refetch()} />;
  if (isEdit && !existing.data) return <Skeleton className="h-96" />;

  const errors = form.formState.errors;

  return (
    <form onSubmit={onSubmit} noValidate>
      <Button variant="ghost" size="sm" asChild className="mb-2">
        <Link to={isEdit ? `/vocabulary/${id}` : '/vocabulary'}>
          <ArrowLeft />
          {t('common.back')}
        </Link>
      </Button>
      <PageHeader
        title={isEdit ? t('vocabulary.edit') : t('vocabulary.add')}
        actions={
          <Button type="submit" disabled={form.formState.isSubmitting}>
            {form.formState.isSubmitting ? t('common.saving') : t('common.save')}
          </Button>
        }
      />
      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          {!isEdit && (
            <Card>
              <CardHeader>
                <CardTitle>{t('vocabulary.fromDictionary')}</CardTitle>
              </CardHeader>
              <CardContent>
                <DictionaryFill onPick={(v) => form.reset({ ...form.getValues(), ...v })} />
              </CardContent>
            </Card>
          )}

          <Card>
            <CardContent className="grid gap-4 pt-4 sm:grid-cols-2 md:pt-6">
              <div className="space-y-1.5">
                <Label htmlFor="simplified">{t('vocabulary.fields.simplified')}</Label>
                <Input id="simplified" lang="zh-Hans" className="text-lg" aria-invalid={!!errors.simplified} {...form.register('simplified')} />
                <FieldError message={errors.simplified?.message} />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="traditional">{t('vocabulary.fields.traditional')}</Label>
                <Input id="traditional" lang="zh-Hant" className="text-lg" {...form.register('traditional')} />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="pinyin">{t('vocabulary.fields.pinyin')}</Label>
                <Input id="pinyin" aria-invalid={!!errors.pinyin} {...form.register('pinyin')} />
                <p className="text-xs text-muted-foreground">{t('vocabulary.fields.pinyinHint')}</p>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="zhuyin">{t('vocabulary.fields.zhuyin')}</Label>
                <Input id="zhuyin" lang="zh-Hant" {...form.register('zhuyin')} />
                <p className="text-xs text-muted-foreground">{t('vocabulary.fields.zhuyinHint')}</p>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="pos">{t('vocabulary.fields.partOfSpeech')}</Label>
                <Input id="pos" {...form.register('partOfSpeech')} />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="defzh">{t('vocabulary.fields.definitionZh')}</Label>
                <Input id="defzh" lang="zh-Hans" {...form.register('definitionZh')} />
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>{t('vocabulary.detail.meanings')}</CardTitle>
            </CardHeader>
            <CardContent className="space-y-2">
              {defs.fields.map((f, i) => (
                <div key={f.id} className="flex items-center gap-2">
                  <NativeSelect className="w-24" aria-label="Language" {...form.register(`definitions.${i}.lang`)}>
                    <option value="vi">VI</option>
                    <option value="en">EN</option>
                  </NativeSelect>
                  <Input
                    aria-label={t('vocabulary.fields.meaningVi')}
                    {...form.register(`definitions.${i}.text`, {
                      onChange: () => {
                        if (f.source !== 'user') form.setValue(`definitions.${i}.source`, 'user');
                      },
                    })}
                  />
                  {form.watch(`definitions.${i}.source`) !== 'user' && <SourceBadge source={form.watch(`definitions.${i}.source`)} />}
                  <Button type="button" variant="ghost" size="icon-sm" onClick={() => defs.remove(i)} aria-label={t('common.delete')}>
                    <Trash2 />
                  </Button>
                </div>
              ))}
              <Button type="button" variant="outline" size="sm" onClick={() => defs.append({ lang: 'vi', text: '', source: 'user' })}>
                <Plus />
                {t('vocabulary.fields.addMeaning')}
              </Button>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>{t('vocabulary.fields.examples')}</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              {exs.fields.map((f, i) => (
                <div key={f.id} className="grid gap-2 rounded-lg border p-3 sm:grid-cols-[1fr_auto]">
                  <div className="grid gap-2">
                    <Input lang="zh-Hans" placeholder={t('vocabulary.fields.exampleChinese')} aria-label={t('vocabulary.fields.exampleChinese')} {...form.register(`examples.${i}.chinese`)} />
                    <Input placeholder={t('vocabulary.fields.examplePinyin')} aria-label={t('vocabulary.fields.examplePinyin')} {...form.register(`examples.${i}.pinyin`)} />
                    <Input placeholder={t('vocabulary.fields.exampleVi')} aria-label={t('vocabulary.fields.exampleVi')} {...form.register(`examples.${i}.translationVi`)} />
                  </div>
                  <Button type="button" variant="ghost" size="icon-sm" onClick={() => exs.remove(i)} aria-label={t('common.delete')}>
                    <Trash2 />
                  </Button>
                </div>
              ))}
              <Button type="button" variant="outline" size="sm" onClick={() => exs.append({ chinese: '', pinyin: '', translationVi: '' })}>
                <Plus />
                {t('vocabulary.fields.addExample')}
              </Button>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>{t('vocabulary.fields.notes')}</CardTitle>
            </CardHeader>
            <CardContent>
              <Textarea rows={4} aria-label={t('vocabulary.fields.notes')} {...form.register('notes')} />
            </CardContent>
          </Card>
        </div>

        <div className="space-y-6">
          <Card>
            <CardContent className="space-y-4 pt-4 md:pt-6">
              <div className="space-y-1.5">
                <Label htmlFor="status">{t('vocabulary.fields.status')}</Label>
                <NativeSelect id="status" {...form.register('status')}>
                  {learningStatusSchema.options.map((s) => (
                    <option key={s} value={s}>
                      {t(`status.${s}`)}
                    </option>
                  ))}
                </NativeSelect>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label htmlFor="hsk">{t('vocabulary.fields.hskLevel')}</Label>
                  <NativeSelect id="hsk" {...form.register('hskLevel')}>
                    <option value="">—</option>
                    {[1, 2, 3, 4, 5, 6, 7, 8, 9].map((l) => (
                      <option key={l} value={l}>
                        {l}
                      </option>
                    ))}
                  </NativeSelect>
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="tocfl">{t('vocabulary.fields.tocflLevel')}</Label>
                  <NativeSelect id="tocfl" {...form.register('tocflLevel')}>
                    <option value="">—</option>
                    {[1, 2, 3, 4, 5, 6, 7].map((l) => (
                      <option key={l} value={l}>
                        {l}
                      </option>
                    ))}
                  </NativeSelect>
                </div>
              </div>
              <div className="flex items-center justify-between">
                <Label htmlFor="fav">{t('vocabulary.fields.favorite')}</Label>
                <Switch id="fav" checked={form.watch('isFavorite')} onCheckedChange={(c) => form.setValue('isFavorite', c, { shouldDirty: true })} />
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>{t('vocabulary.fields.tags')}</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              <div className="flex flex-wrap gap-1.5">
                {tags.data?.map((tag) => {
                  const on = tagIds.includes(tag.id);
                  return (
                    <button
                      key={tag.id}
                      type="button"
                      aria-pressed={on}
                      onClick={() => form.setValue('tagIds', on ? tagIds.filter((x) => x !== tag.id) : [...tagIds, tag.id], { shouldDirty: true })}
                      className={on ? 'rounded-full bg-primary px-2.5 py-1 text-xs text-primary-foreground' : 'rounded-full border px-2.5 py-1 text-xs hover:bg-muted'}
                    >
                      {tag.name}
                      {on && <X className="ml-1 inline size-3" />}
                    </button>
                  );
                })}
              </div>
              <div className="flex gap-2">
                <Input value={newTag} onChange={(e) => setNewTag(e.target.value)} placeholder={t('vocabulary.fields.newTag')} aria-label={t('vocabulary.fields.newTag')} />
                <Button
                  type="button"
                  variant="outline"
                  size="icon"
                  disabled={!newTag.trim() || createTag.isPending}
                  aria-label={t('common.add')}
                  onClick={() =>
                    createTag.mutate(
                      { name: newTag.trim() },
                      {
                        onSuccess: (tag) => {
                          form.setValue('tagIds', [...form.getValues('tagIds'), tag.id], { shouldDirty: true });
                          setNewTag('');
                        },
                        onError: (e) => toast.error(e.message),
                      },
                    )
                  }
                >
                  <Plus />
                </Button>
              </div>
            </CardContent>
          </Card>

          {!isEdit && (collections.data?.length ?? 0) > 0 && (
            <Card>
              <CardHeader>
                <CardTitle>{t('vocabulary.fields.collections')}</CardTitle>
              </CardHeader>
              <CardContent className="space-y-2">
                {collections.data!.map((c) => (
                  <label key={c.id} className="flex items-center gap-2 text-sm">
                    <input
                      type="checkbox"
                      className="size-4 accent-[var(--primary)]"
                      checked={collectionIds.includes(c.id)}
                      onChange={(e) =>
                        form.setValue('collectionIds', e.target.checked ? [...collectionIds, c.id] : collectionIds.filter((x) => x !== c.id), { shouldDirty: true })
                      }
                    />
                    {c.name}
                  </label>
                ))}
              </CardContent>
            </Card>
          )}
        </div>
      </div>
    </form>
  );
}
