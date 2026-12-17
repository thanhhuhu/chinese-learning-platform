import { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { Link } from 'react-router';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { ArrowDown, ArrowUp, ChevronLeft, FileText, ListPlus, Loader2, Pencil, Plus, Printer, Search, Trash2, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input, Label, NativeSelect, Textarea } from '@/components/ui/input';
import { Switch } from '@/components/ui/misc';
import { EmptyState, PageHeader } from '@/components/common/states';
import { ConfirmDialog } from '@/components/common/ConfirmDialog';
import { useDebounce } from '@/hooks/useDebounce';
import { useCollections, useVocabularyList } from '@/features/vocabulary/api';
import { api } from '@/lib/api';
import { cn } from '@/lib/utils';
import type { Paginated, Vocabulary } from '@clp/shared';
import { MAX_WORD_CHARS, paginate, wordChars, wordsPerPage, type GridColor, type SheetSettings } from './layout';
import { SheetPage } from './SheetPage';
import { defaultListName, useActiveList, useSheets } from './store';
import { lookUpWord, parseTypedWords, useStrokeData, vocabularyToSheetWord } from './words';

type AddSource = 'typed' | 'vocabulary' | 'collection';

function ListBar() {
  const { t } = useTranslation();
  const { lists, activeId, setActive, createList, renameList, deleteList } = useSheets();
  const active = useActiveList();
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState('');
  const [confirm, setConfirm] = useState(false);

  return (
    <div className="flex flex-wrap items-end gap-2">
      <div className="min-w-48 flex-1 space-y-1.5">
        <Label htmlFor="sheet-list">{t('sheets.list')}</Label>
        {editing && active ? (
          <form
            className="flex gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              if (name.trim()) renameList(active.id, name.trim());
              setEditing(false);
            }}
          >
            <Input id="sheet-list" autoFocus value={name} onChange={(e) => setName(e.target.value)} maxLength={80} />
            <Button type="submit" size="sm" className="h-9">
              {t('common.save')}
            </Button>
          </form>
        ) : (
          <NativeSelect id="sheet-list" value={activeId ?? ''} onChange={(e) => setActive(e.target.value)} disabled={!lists.length}>
            {!lists.length && <option value="">{t('sheets.noLists')}</option>}
            {lists.map((l) => (
              <option key={l.id} value={l.id}>
                {t('sheets.listOption', { name: l.name, count: l.words.length })}
              </option>
            ))}
          </NativeSelect>
        )}
      </div>
      <Button variant="outline" onClick={() => createList(defaultListName())}>
        <Plus /> {t('sheets.newList')}
      </Button>
      {active && !editing && (
        <>
          <Button
            variant="ghost"
            size="icon"
            aria-label={t('sheets.rename')}
            title={t('sheets.rename')}
            onClick={() => {
              setName(active.name);
              setEditing(true);
            }}
          >
            <Pencil />
          </Button>
          <Button variant="ghost" size="icon" aria-label={t('sheets.deleteList')} title={t('sheets.deleteList')} onClick={() => setConfirm(true)}>
            <Trash2 />
          </Button>
        </>
      )}
      <ConfirmDialog
        open={confirm}
        onOpenChange={setConfirm}
        title={t('sheets.deleteListTitle', { name: active?.name ?? '' })}
        description={t('common.deleteConfirm')}
        confirmLabel={t('common.delete')}
        onConfirm={() => {
          if (active) deleteList(active.id);
          setConfirm(false);
        }}
      />
    </div>
  );
}

function AddWords() {
  const { t } = useTranslation();
  const addWords = useSheets((s) => s.addWords);
  const [source, setSource] = useState<AddSource>('typed');
  const [typed, setTyped] = useState('');
  const [looking, setLooking] = useState(false);
  const [q, setQ] = useState('');
  const debounced = useDebounce(q, 300);
  const vocab = useVocabularyList({ q: debounced || undefined, pageSize: 20 }, { enabled: source === 'vocabulary' });
  const collections = useCollections();
  const [collectionId, setCollectionId] = useState('');
  const [loadingCollection, setLoadingCollection] = useState(false);

  const report = (added: number, total: number) => {
    if (added) toast.success(t('sheets.added', { count: added }));
    if (total > added) toast.info(t('sheets.skipped', { count: total - added }));
  };

  const addTyped = async () => {
    const words = parseTypedWords(typed);
    if (!words.length) return;
    setLooking(true);
    try {
      const found = await Promise.all(words.map(lookUpWord));
      report(addWords(found), found.length);
      setTyped('');
    } finally {
      setLooking(false);
    }
  };

  const addCollection = async () => {
    if (!collectionId) return;
    setLoadingCollection(true);
    try {
      const items: Vocabulary[] = [];
      for (let page = 1; page <= 10; page++) {
        const res = await api<Paginated<Vocabulary>>('/vocabulary', { query: { collectionId, page, pageSize: 100, sort: 'created_asc' } });
        items.push(...res.items);
        if (items.length >= res.total || !res.items.length) break;
      }
      report(addWords(items.map(vocabularyToSheetWord)), items.length);
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setLoadingCollection(false);
    }
  };

  const typedCount = parseTypedWords(typed).length;

  return (
    <Card>
      <CardHeader>
        <CardTitle>{t('sheets.addTitle')}</CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="inline-flex rounded-lg border bg-muted p-0.5" role="tablist">
          {(['typed', 'vocabulary', 'collection'] as AddSource[]).map((s) => (
            <button
              key={s}
              role="tab"
              aria-selected={source === s}
              onClick={() => setSource(s)}
              className={cn('rounded-md px-3 py-1.5 text-sm transition-colors', source === s ? 'bg-card font-medium shadow-sm' : 'text-muted-foreground hover:text-foreground')}
            >
              {t(`sheets.source.${s}`)}
            </button>
          ))}
        </div>

        {source === 'typed' && (
          <div className="space-y-2">
            <Textarea lang="zh" rows={3} value={typed} onChange={(e) => setTyped(e.target.value)} placeholder={'結婚, 日子, 親戚\n熱鬧 慶祝'} aria-label={t('sheets.typedLabel')} />
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs text-muted-foreground">{t('sheets.typedHint', { count: typedCount, max: MAX_WORD_CHARS })}</p>
              <Button onClick={() => void addTyped()} disabled={!typedCount || looking}>
                {looking ? <Loader2 className="animate-spin" /> : <ListPlus />} {t('sheets.addToList')}
              </Button>
            </div>
          </div>
        )}

        {source === 'vocabulary' && (
          <div className="space-y-2">
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
              <Input className="pl-9" value={q} onChange={(e) => setQ(e.target.value)} placeholder={t('sheets.searchVocab')} aria-label={t('sheets.searchVocab')} />
            </div>
            <div className="max-h-72 divide-y overflow-y-auto rounded-lg border">
              {vocab.isLoading ? (
                <p className="p-3 text-sm text-muted-foreground">{t('common.loading')}</p>
              ) : !vocab.data?.items.length ? (
                <p className="p-3 text-sm text-muted-foreground">{t('sheets.noVocab')}</p>
              ) : (
                vocab.data.items.map((v) => (
                  <div key={v.id} className="flex items-center gap-3 px-3 py-2">
                    <span lang="zh" className="text-lg">
                      {v.simplified}
                      {v.traditional && v.traditional !== v.simplified && <span className="ml-1 text-sm text-muted-foreground">({v.traditional})</span>}
                    </span>
                    <span className="min-w-0 flex-1 truncate text-sm text-muted-foreground">
                      {v.pinyin} · {vocabularyToSheetWord(v).meaning}
                    </span>
                    <Button size="icon-sm" variant="ghost" aria-label={t('sheets.addOne', { word: v.simplified })} onClick={() => report(addWords([vocabularyToSheetWord(v)]), 1)}>
                      <Plus />
                    </Button>
                  </div>
                ))
              )}
            </div>
            {!!vocab.data?.items.length && (
              <Button variant="outline" size="sm" onClick={() => report(addWords(vocab.data!.items.map(vocabularyToSheetWord)), vocab.data!.items.length)}>
                <ListPlus /> {t('sheets.addShown', { count: vocab.data.items.length })}
              </Button>
            )}
          </div>
        )}

        {source === 'collection' && (
          <div className="flex flex-wrap items-end gap-2">
            <div className="min-w-48 flex-1 space-y-1.5">
              <Label htmlFor="sheet-coll">{t('writing.collection')}</Label>
              <NativeSelect id="sheet-coll" value={collectionId} onChange={(e) => setCollectionId(e.target.value)}>
                <option value="">{t('writing.pickCollection')}</option>
                {(collections.data ?? []).map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} ({c.itemCount})
                  </option>
                ))}
              </NativeSelect>
            </div>
            <Button onClick={() => void addCollection()} disabled={!collectionId || loadingCollection}>
              {loadingCollection ? <Loader2 className="animate-spin" /> : <ListPlus />} {t('sheets.addCollection')}
            </Button>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

function WordTable({ script }: { script: SheetSettings['script'] }) {
  const { t } = useTranslation();
  const active = useActiveList();
  const { updateWord, removeWord, moveWord, clearWords } = useSheets();
  const [confirm, setConfirm] = useState(false);
  if (!active) return null;
  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between gap-2 space-y-0">
        <CardTitle>{t('sheets.wordsTitle', { count: active.words.length })}</CardTitle>
        {!!active.words.length && (
          <Button variant="ghost" size="sm" onClick={() => setConfirm(true)}>
            <X /> {t('sheets.clear')}
          </Button>
        )}
      </CardHeader>
      <CardContent>
        {!active.words.length ? (
          <p className="text-sm text-muted-foreground">{t('sheets.emptyList')}</p>
        ) : (
          <ol className="space-y-2">
            {active.words.map((w, i) => (
              <li key={w.id} className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-2 rounded-lg border p-2 sm:grid-cols-[2rem_6rem_minmax(0,1fr)_minmax(0,1.4fr)_auto]">
                <span className="text-center text-xs tabular-nums text-muted-foreground">{i + 1}</span>
                <span lang="zh" className="truncate text-xl" title={`${w.simplified} / ${w.traditional}`}>
                  {wordChars(w, script).join('')}
                </span>
                <Input
                  className="col-span-3 col-start-1 h-8 sm:col-span-1 sm:col-start-auto"
                  value={w.pinyin}
                  onChange={(e) => updateWord(w.id, { pinyin: e.target.value })}
                  placeholder="pinyin"
                  aria-label={t('sheets.pinyinOf', { word: w.simplified })}
                />
                <Input
                  className="col-span-3 col-start-1 h-8 sm:col-span-1 sm:col-start-auto"
                  value={w.meaning}
                  onChange={(e) => updateWord(w.id, { meaning: e.target.value })}
                  placeholder={t('sheets.meaning')}
                  aria-label={t('sheets.meaningOf', { word: w.simplified })}
                />
                <div className="col-start-3 row-start-1 flex sm:col-start-auto sm:row-start-auto">
                  <Button variant="ghost" size="icon-sm" disabled={i === 0} onClick={() => moveWord(w.id, -1)} aria-label={t('sheets.moveUp')}>
                    <ArrowUp />
                  </Button>
                  <Button variant="ghost" size="icon-sm" disabled={i === active.words.length - 1} onClick={() => moveWord(w.id, 1)} aria-label={t('sheets.moveDown')}>
                    <ArrowDown />
                  </Button>
                  <Button variant="ghost" size="icon-sm" onClick={() => removeWord(w.id)} aria-label={t('sheets.remove', { word: w.simplified })}>
                    <Trash2 />
                  </Button>
                </div>
              </li>
            ))}
          </ol>
        )}
      </CardContent>
      <ConfirmDialog
        open={confirm}
        onOpenChange={setConfirm}
        title={t('sheets.clearTitle')}
        description={t('common.deleteConfirm')}
        confirmLabel={t('sheets.clear')}
        onConfirm={() => {
          clearWords();
          setConfirm(false);
        }}
      />
    </Card>
  );
}

function SettingsCard() {
  const { t } = useTranslation();
  const settings = useSheets((s) => s.settings);
  const set = useSheets((s) => s.setSettings);
  return (
    <Card>
      <CardHeader>
        <CardTitle>{t('sheets.settingsTitle')}</CardTitle>
      </CardHeader>
      <CardContent className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-1.5 sm:col-span-2">
          <Label htmlFor="sheet-title">{t('sheets.title')}</Label>
          <Input id="sheet-title" value={settings.title} onChange={(e) => set({ title: e.target.value })} placeholder={t('sheets.titlePlaceholder')} maxLength={80} />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="sheet-script">{t('sheets.script')}</Label>
          <NativeSelect id="sheet-script" value={settings.script} onChange={(e) => set({ script: e.target.value as SheetSettings['script'] })}>
            <option value="traditional">{t('sheets.scriptOption.traditional')}</option>
            <option value="simplified">{t('sheets.scriptOption.simplified')}</option>
          </NativeSelect>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="sheet-grid">{t('sheets.grid')}</Label>
          <NativeSelect id="sheet-grid" value={settings.gridStyle} onChange={(e) => set({ gridStyle: e.target.value as SheetSettings['gridStyle'] })}>
            <option value="tian">{t('sheets.gridOption.tian')}</option>
            <option value="mi">{t('sheets.gridOption.mi')}</option>
          </NativeSelect>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="sheet-trace">{t('sheets.trace')}</Label>
          <NativeSelect id="sheet-trace" value={settings.trace} onChange={(e) => set({ trace: e.target.value as SheetSettings['trace'] })}>
            <option value="model">{t('sheets.traceOption.model')}</option>
            <option value="row">{t('sheets.traceOption.row')}</option>
            <option value="none">{t('sheets.traceOption.none')}</option>
          </NativeSelect>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="sheet-rows">{t('sheets.rows')}</Label>
          <NativeSelect id="sheet-rows" value={settings.practiceRows} onChange={(e) => set({ practiceRows: Number(e.target.value) })}>
            {[1, 2, 3, 4].map((n) => (
              <option key={n} value={n}>
                {t('sheets.rowsOption', { count: n, perPage: wordsPerPage(n) })}
              </option>
            ))}
          </NativeSelect>
        </div>
        <div className="space-y-1.5 sm:col-span-2">
          <span className="text-sm font-medium">{t('sheets.color')}</span>
          <div className="flex gap-2">
            {(['green', 'red', 'blue', 'gray'] as GridColor[]).map((c) => (
              <button
                key={c}
                type="button"
                onClick={() => set({ color: c })}
                aria-pressed={settings.color === c}
                aria-label={t(`sheets.colorOption.${c}`)}
                title={t(`sheets.colorOption.${c}`)}
                className={cn('size-8 rounded-full border-2 transition', settings.color === c ? 'border-foreground' : 'border-transparent')}
                style={{ background: { green: '#1fa85a', red: '#d9443a', blue: '#2f6fd6', gray: '#8a8f98' }[c] }}
              />
            ))}
          </div>
        </div>
        <label className="flex items-center justify-between gap-3 text-sm">
          {t('sheets.strokeOrder')}
          <Switch checked={settings.showStrokeOrder} onCheckedChange={(v) => set({ showStrokeOrder: v })} />
        </label>
        <label className="flex items-center justify-between gap-3 text-sm">
          {t('sheets.showMeaning')}
          <Switch checked={settings.showMeaning} onCheckedChange={(v) => set({ showMeaning: v })} />
        </label>
      </CardContent>
    </Card>
  );
}

export function PracticeSheetsPage() {
  const { t } = useTranslation();
  const active = useActiveList();
  const settings = useSheets((s) => s.settings);
  const lists = useSheets((s) => s.lists);
  const createList = useSheets((s) => s.createList);
  const words = useMemo(() => (active?.words ?? []).filter((w) => wordChars(w, settings.script).length), [active, settings.script]);
  const pages = paginate(words, wordsPerPage(settings.practiceRows));
  const strokes = useStrokeData(words.flatMap((w) => wordChars(w, settings.script)));

  // Printing shows only the sheet pages, not the app around them.
  useEffect(() => {
    document.body.classList.add('has-practice-sheet');
    return () => document.body.classList.remove('has-practice-sheet');
  }, []);

  const print = () => {
    const previous = document.title;
    if (active) document.title = settings.title || active.name;
    window.print();
    document.title = previous;
  };

  const sheet = (className: string) =>
    pages.map((p, i) => <SheetPage key={i} words={p} settings={settings} data={strokes.data} page={i + 1} pages={pages.length} className={className} />);

  return (
    <div>
      <Link to="/writing" className="mb-2 inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
        <ChevronLeft className="size-4" /> {t('writing.back')}
      </Link>
      <PageHeader
        title={t('sheets.pageTitle')}
        description={t('sheets.pageSubtitle')}
        actions={
          <Button size="lg" onClick={print} disabled={!pages.length || strokes.loading > 0}>
            {strokes.loading > 0 ? <Loader2 className="animate-spin" /> : <Printer />}
            {strokes.loading > 0 ? t('sheets.preparing', { count: strokes.loading }) : t('sheets.print', { count: pages.length })}
          </Button>
        }
      />

      {!lists.length ? (
        <EmptyState
          icon={FileText}
          title={t('sheets.emptyTitle')}
          body={t('sheets.emptyBody')}
          action={
            <Button onClick={() => createList(defaultListName())}>
              <Plus /> {t('sheets.newList')}
            </Button>
          }
        />
      ) : (
        <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
          <div className="space-y-6">
            <Card>
              <CardContent className="pt-6">
                <ListBar />
              </CardContent>
            </Card>
            <AddWords />
            <WordTable script={settings.script} />
            <SettingsCard />
          </div>
          <div className="space-y-3 xl:sticky xl:top-20 xl:max-h-[calc(100vh-6rem)] xl:self-start xl:overflow-y-auto">
            <Card>
              <CardHeader>
                <CardTitle>{t('sheets.preview')}</CardTitle>
                <CardDescription>{t('sheets.previewHint')}</CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                {strokes.missing.length > 0 && <p className="text-xs text-warning">{t('sheets.missing', { chars: strokes.missing.join(' ') })}</p>}
                {pages.length ? (
                  sheet('w-full rounded-sm border shadow-sm')
                ) : (
                  <p className="text-sm text-muted-foreground">{t('sheets.previewEmpty')}</p>
                )}
              </CardContent>
            </Card>
          </div>
        </div>
      )}

      {createPortal(
        <div className="practice-sheet-print">
          {/* Page size only while this page is open, so printing elsewhere keeps the browser's margins. */}
          <style>{'@page { size: A4; margin: 0; }'}</style>
          {sheet('practice-sheet-page')}
        </div>,
        document.body,
      )}
    </div>
  );
}
