import { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router';
import { useTranslation } from 'react-i18next';
import { BookMarked, Download, FolderPlus, Plus, Printer, Search, Star, Trash2, Upload } from 'lucide-react';
import { toast } from 'sonner';
import { learningStatusSchema, type LearningStatus } from '@clp/shared';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input, NativeSelect } from '@/components/ui/input';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/overlay';
import { EmptyState, ErrorState, ListSkeleton, PageHeader, Pagination } from '@/components/common/states';
import { ConfirmDialog } from '@/components/common/ConfirmDialog';
import { HanziText, Phonetics } from '@/components/chinese/HanziText';
import { LevelBadge, SourceBadge, StatusBadge } from '@/components/chinese/badges';
import { AudioButton } from '@/components/chinese/AudioButton';
import { useDebounce } from '@/hooks/useDebounce';
import { downloadFromApi } from '@/lib/api';
import { cn } from '@/lib/utils';
import { useUi } from '@/stores/ui';
import { useSheets } from '@/features/writing/sheets/store';
import { vocabularyToSheetWord } from '@/features/writing/sheets/words';
import { useAddToCollection, useCollections, useDeleteVocabulary, useTags, useToggleFavorite, useVocabularyList, type VocabularyFilters } from './api';

export function VocabularyListPage() {
  const { t } = useTranslation();
  const [params, setParams] = useSearchParams();
  const [q, setQ] = useState(params.get('q') ?? '');
  const dq = useDebounce(q.trim(), 300);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [confirmOpen, setConfirmOpen] = useState(false);
  const script = useUi((s) => s.script);

  const statusParam = params.get('status');
  const filters: VocabularyFilters = {
    q: dq || undefined,
    status: learningStatusSchema.safeParse(statusParam).success ? (statusParam as LearningStatus) : undefined,
    hsk: params.get('hsk') ? Number(params.get('hsk')) : undefined,
    tagId: params.get('tag') ?? undefined,
    collectionId: params.get('collection') ?? undefined,
    favorite: params.get('favorite') === '1' ? true : undefined,
    sort: (params.get('sort') as VocabularyFilters['sort']) ?? 'created_desc',
    page: Number(params.get('page') ?? 1),
    pageSize: 25,
  };
  const list = useVocabularyList(filters);
  const tags = useTags();
  const collections = useCollections();
  const del = useDeleteVocabulary();
  const fav = useToggleFavorite();
  const addTo = useAddToCollection();

  const navigate = useNavigate();
  const addToSheet = () => {
    const words = (list.data?.items ?? []).filter((w) => selected.has(w.id)).map(vocabularyToSheetWord);
    const count = useSheets.getState().addWords(words);
    const name = useSheets.getState().lists.find((l) => l.id === useSheets.getState().activeId)?.name ?? '';
    toast.success(t('sheets.addedFromVocab', { count, name }), { action: { label: t('sheets.open'), onClick: () => navigate('/writing/sheets') } });
  };

  const setParam = (k: string, v: string | undefined) => {
    const next = new URLSearchParams(params);
    if (v) next.set(k, v);
    else next.delete(k);
    if (k !== 'page') next.delete('page');
    setParams(next, { replace: true });
  };

  const toggle = (id: string) =>
    setSelected((s) => {
      const n = new Set(s);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });

  const hasFilters = !!(filters.q || filters.status || filters.hsk || filters.tagId || filters.collectionId || filters.favorite);

  return (
    <div>
      <PageHeader
        title={t('vocabulary.title')}
        description={t('vocabulary.subtitle')}
        actions={
          <>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="outline">
                  <Download />
                  {t('vocabulary.export')}
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent>
                <DropdownMenuItem onSelect={() => void downloadFromApi('/vocabulary/export', { format: 'csv' }).catch((e: Error) => toast.error(e.message))}>CSV (Excel)</DropdownMenuItem>
                <DropdownMenuItem onSelect={() => void downloadFromApi('/vocabulary/export', { format: 'json' }).catch((e: Error) => toast.error(e.message))}>JSON</DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
            <Button variant="outline" asChild>
              <Link to="/vocabulary/import">
                <Upload />
                {t('vocabulary.import')}
              </Link>
            </Button>
            <Button asChild>
              <Link to="/vocabulary/new">
                <Plus />
                {t('vocabulary.add')}
              </Link>
            </Button>
          </>
        }
      />

      <Card className="mb-4 space-y-3 p-3">
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t('vocabulary.searchPlaceholder')} className="pl-9" aria-label={t('common.search')} />
        </div>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
          <NativeSelect aria-label={t('vocabulary.filters.status')} value={filters.status ?? ''} onChange={(e) => setParam('status', e.target.value || undefined)}>
            <option value="">{t('vocabulary.filters.status')}: {t('common.all')}</option>
            {learningStatusSchema.options.map((s) => (
              <option key={s} value={s}>
                {t(`status.${s}`)}
              </option>
            ))}
          </NativeSelect>
          <NativeSelect aria-label="HSK" value={filters.hsk ?? ''} onChange={(e) => setParam('hsk', e.target.value || undefined)}>
            <option value="">HSK: {t('common.all')}</option>
            {[1, 2, 3, 4, 5, 6, 7, 8, 9].map((l) => (
              <option key={l} value={l}>
                HSK {l}
              </option>
            ))}
          </NativeSelect>
          <NativeSelect aria-label={t('vocabulary.filters.tag')} value={filters.tagId ?? ''} onChange={(e) => setParam('tag', e.target.value || undefined)}>
            <option value="">{t('vocabulary.filters.tag')}: {t('common.all')}</option>
            {tags.data?.map((tag) => (
              <option key={tag.id} value={tag.id}>
                {tag.name}
              </option>
            ))}
          </NativeSelect>
          <NativeSelect aria-label={t('vocabulary.filters.collection')} value={filters.collectionId ?? ''} onChange={(e) => setParam('collection', e.target.value || undefined)}>
            <option value="">{t('vocabulary.filters.collection')}: {t('common.all')}</option>
            {collections.data?.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </NativeSelect>
          <NativeSelect aria-label={t('vocabulary.filters.sort')} value={filters.sort} onChange={(e) => setParam('sort', e.target.value)}>
            {(['created_desc', 'created_asc', 'pinyin'] as const).map((s) => (
              <option key={s} value={s}>
                {t(`vocabulary.sort.${s}`)}
              </option>
            ))}
          </NativeSelect>
          <Button variant={filters.favorite ? 'default' : 'outline'} onClick={() => setParam('favorite', filters.favorite ? undefined : '1')} aria-pressed={!!filters.favorite}>
            <Star />
            {t('vocabulary.filters.favorite')}
          </Button>
        </div>
      </Card>

      {selected.size > 0 && (
        <div className="sticky top-16 z-20 mb-3 flex flex-wrap items-center gap-2 rounded-lg border bg-card p-2 shadow-sm">
          <span className="px-2 text-sm">{t('vocabulary.selected', { count: selected.size })}</span>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="outline" size="sm" disabled={!collections.data?.length}>
                <FolderPlus />
                {t('vocabulary.addToCollection')}
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent>
              {collections.data?.map((c) => (
                <DropdownMenuItem
                  key={c.id}
                  onSelect={() =>
                    addTo.mutate(
                      { collectionId: c.id, vocabularyIds: [...selected] },
                      { onSuccess: () => toast.success(t('common.saved')), onError: (e) => toast.error(e.message) },
                    )
                  }
                >
                  {c.name}
                </DropdownMenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>
          <Button variant="outline" size="sm" onClick={addToSheet}>
            <Printer />
            {t('sheets.addToSheet')}
          </Button>
          <Button variant="destructive" size="sm" onClick={() => setConfirmOpen(true)}>
            <Trash2 />
            {t('vocabulary.deleteSelected')}
          </Button>
          <Button variant="ghost" size="sm" onClick={() => setSelected(new Set())}>
            {t('common.cancel')}
          </Button>
        </div>
      )}

      {list.isError ? (
        <ErrorState onRetry={() => void list.refetch()} />
      ) : list.isLoading ? (
        <ListSkeleton rows={6} />
      ) : !list.data?.items.length ? (
        <EmptyState
          icon={BookMarked}
          title={hasFilters ? t('vocabulary.noMatch') : t('vocabulary.empty')}
          body={hasFilters ? undefined : t('vocabulary.emptyBody')}
          action={
            !hasFilters && (
              <div className="flex gap-2">
                <Button size="sm" asChild>
                  <Link to="/dictionary">{t('dashboard.lookUp')}</Link>
                </Button>
                <Button size="sm" variant="outline" asChild>
                  <Link to="/vocabulary/import">{t('vocabulary.import')}</Link>
                </Button>
              </div>
            )
          }
        />
      ) : (
        <>
          <ul className={cn('space-y-2', list.isFetching && 'opacity-70')}>
            {list.data.items.map((w) => {
              const vi = w.definitions.filter((d) => d.lang === 'vi');
              const en = w.definitions.filter((d) => d.lang === 'en');
              return (
                <li key={w.id}>
                  <Card className={cn('flex items-center gap-3 p-3 transition-colors hover:bg-muted/40', selected.has(w.id) && 'ring-2 ring-primary')}>
                    <input type="checkbox" className="size-4 accent-[var(--primary)]" checked={selected.has(w.id)} onChange={() => toggle(w.id)} aria-label={w.simplified} />
                    <Link to={`/vocabulary/${w.id}`} className="flex min-w-0 flex-1 items-center gap-4">
                      <HanziText simplified={w.simplified} traditional={w.traditional} pinyin={w.pinyin} className="min-w-14 text-2xl" />
                      <div className="min-w-0 flex-1">
                        <Phonetics pinyin={w.pinyin} zhuyin={w.zhuyin} className="text-sm" />
                        <p className="truncate text-sm">
                          {(vi.length ? vi : en).map((d) => d.text).join('; ')}
                          {(vi.length ? vi : en).some((d) => d.source === 'ai') && <SourceBadge source="ai" />}
                        </p>
                      </div>
                      <div className="hidden flex-wrap items-center justify-end gap-1 sm:flex">
                        {w.hskLevel && <LevelBadge system="hsk" level={w.hskLevel} />}
                        {w.tocflLevel && <LevelBadge system="tocfl" level={w.tocflLevel} />}
                        {w.tags.slice(0, 2).map((tag) => (
                          <span key={tag.id} className="rounded-full bg-muted px-2 py-0.5 text-xs">
                            {tag.name}
                          </span>
                        ))}
                        <StatusBadge status={w.status} />
                      </div>
                    </Link>
                    <AudioButton text={script === 'traditional' ? w.traditional : w.simplified} slow={false} />
                    <Button
                      variant="ghost"
                      size="icon-sm"
                      aria-label={t('vocabulary.fields.favorite')}
                      aria-pressed={w.isFavorite}
                      onClick={() => fav.mutate({ id: w.id, isFavorite: !w.isFavorite })}
                    >
                      <Star className={w.isFavorite ? 'fill-warning text-warning' : undefined} />
                    </Button>
                  </Card>
                </li>
              );
            })}
          </ul>
          <Pagination page={list.data.page} pageSize={list.data.pageSize} total={list.data.total} onPage={(p) => setParam('page', String(p))} />
        </>
      )}

      <ConfirmDialog
        open={confirmOpen}
        onOpenChange={setConfirmOpen}
        title={t('vocabulary.deleteSelected')}
        pending={del.isPending}
        onConfirm={() =>
          del.mutate([...selected], {
            onSuccess: () => {
              toast.success(t('common.deleted'));
              setSelected(new Set());
              setConfirmOpen(false);
            },
            onError: (e) => toast.error(e.message),
          })
        }
      />
    </div>
  );
}
