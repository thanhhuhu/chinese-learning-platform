import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { useTranslation } from 'react-i18next';
import { ArrowLeft, FilePlus2, Layers, ListChecks, Pause, Pencil, Play, Plus, RefreshCw, RotateCcw, Search, Trash2, Wand2 } from 'lucide-react';
import { toast } from 'sonner';
import type { CardDirection, CardQuery, Flashcard } from '@clp/shared';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input, Label, NativeSelect, Textarea } from '@/components/ui/input';
import { Badge, Skeleton } from '@/components/ui/misc';
import { Dialog, DialogContent } from '@/components/ui/overlay';
import { EmptyState, ErrorState, ListSkeleton, PageHeader, Pagination, StatCard } from '@/components/common/states';
import { ConfirmDialog } from '@/components/common/ConfirmDialog';
import { HanziText, PinyinText } from '@/components/chinese/HanziText';
import { useDebounce } from '@/hooks/useDebounce';
import { useCollections, useVocabularyList } from '@/features/vocabulary/api';
import { formatInterval, formatWhen } from '@/lib/interval';
import { useUi } from '@/stores/ui';
import { cn } from '@/lib/utils';
import {
  useAddCustomCard,
  useAddWordCards,
  useDeck,
  useDeckCards,
  useDeleteCards,
  useDeleteDeck,
  useGenerateCards,
  useReviewHistory,
  useUpdateCard,
} from './api';
import { CardBack, CardFront, CardLabel } from './CardFace';
import { DeckDialog, DirectionPicker, reportGenerated } from './DecksPage';

type Filter = NonNullable<CardQuery['state']> | 'all';
const FILTERS: Filter[] = ['all', 'due', 'new', 'learning', 'review', 'relearning', 'suspended'];

const STATE_VARIANT = { new: 'default', learning: 'warning', review: 'success', relearning: 'destructive' } as const;

export function StateBadge({ card }: { card: Pick<Flashcard, 'state' | 'suspended'> }) {
  const { t } = useTranslation();
  if (card.suspended) return <Badge variant="outline">{t('flashcards.filter.suspended')}</Badge>;
  return <Badge variant={STATE_VARIANT[card.state]}>{t(`flashcards.state.${card.state}`)}</Badge>;
}

function AddWordsDialog({ open, onOpenChange, deckId, deckDirections }: { open: boolean; onOpenChange: (o: boolean) => void; deckId: string; deckDirections: CardDirection[] }) {
  const { t } = useTranslation();
  const [q, setQ] = useState('');
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [directions, setDirections] = useState<CardDirection[]>(deckDirections);
  const debounced = useDebounce(q, 300);
  const words = useVocabularyList({ q: debounced || undefined, pageSize: 50, page: 1 }, { enabled: open });
  const add = useAddWordCards(deckId);
  useEffect(() => {
    if (open) {
      setSelected(new Set());
      setDirections(deckDirections);
      setQ('');
    }
  }, [open, deckDirections]);
  const toggle = (id: string) =>
    setSelected((s) => {
      const n = new Set(s);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent title={t('flashcards.pickWords')} className="max-w-2xl">
        <div className="relative">
          <Search className="absolute left-2.5 top-2.5 size-4 text-muted-foreground" />
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t('vocabulary.searchPlaceholder')} className="pl-8" autoFocus />
        </div>
        <div className="max-h-72 overflow-y-auto rounded-md border">
          {words.isLoading ? (
            <ListSkeleton rows={4} />
          ) : !words.data?.items.length ? (
            <p className="p-4 text-center text-sm text-muted-foreground">{t('vocabulary.noMatch')}</p>
          ) : (
            <ul className="divide-y">
              {words.data.items.map((w) => (
                <li key={w.id}>
                  <label className="flex cursor-pointer items-center gap-3 px-3 py-2 hover:bg-muted">
                    <input type="checkbox" className="accent-primary" checked={selected.has(w.id)} onChange={() => toggle(w.id)} />
                    <HanziText simplified={w.simplified} traditional={w.traditional} pinyin={w.pinyin} className="min-w-12 text-xl" />
                    <PinyinText pinyin={w.pinyin} className="text-sm" />
                    <span className="truncate text-sm text-muted-foreground">{w.definitions.map((d) => d.text).join('; ')}</span>
                  </label>
                </li>
              ))}
            </ul>
          )}
        </div>
        <DirectionPicker value={directions} onChange={setDirections} />
        <div className="flex items-center justify-between gap-2">
          <span className="text-sm text-muted-foreground">{t('flashcards.selectedWords', { count: selected.size })}</span>
          <div className="flex gap-2">
            <Button variant="outline" onClick={() => onOpenChange(false)}>
              {t('common.cancel')}
            </Button>
            <Button
              disabled={!selected.size || !directions.length || add.isPending}
              onClick={() =>
                add.mutate(
                  { vocabularyIds: [...selected], directions },
                  {
                    onSuccess: (r) => {
                      reportGenerated(r, t);
                      onOpenChange(false);
                    },
                    onError: (e) => toast.error(e.message),
                  },
                )
              }
            >
              {t('flashcards.addSelected', { count: selected.size })}
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

function CustomCardDialog({ open, onOpenChange, deckId }: { open: boolean; onOpenChange: (o: boolean) => void; deckId: string }) {
  const { t } = useTranslation();
  const [front, setFront] = useState('');
  const [back, setBack] = useState('');
  const add = useAddCustomCard(deckId);
  useEffect(() => {
    if (open) {
      setFront('');
      setBack('');
    }
  }, [open]);
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent title={t('flashcards.addCustom')}>
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            add.mutate(
              { front: front.trim(), back: back.trim() },
              {
                onSuccess: () => {
                  toast.success(t('common.saved'));
                  setFront('');
                  setBack('');
                },
                onError: (err) => toast.error(err.message),
              },
            );
          }}
        >
          <div className="space-y-1.5">
            <Label htmlFor="cfront">{t('flashcards.front')}</Label>
            <Textarea id="cfront" value={front} onChange={(e) => setFront(e.target.value)} maxLength={500} required autoFocus className="min-h-16" />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="cback">{t('flashcards.back')}</Label>
            <Textarea id="cback" value={back} onChange={(e) => setBack(e.target.value)} maxLength={2000} required />
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              {t('common.close')}
            </Button>
            <Button type="submit" disabled={!front.trim() || !back.trim() || add.isPending}>
              <Plus />
              {t('common.add')}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function GenerateDialog({
  open,
  onOpenChange,
  deckId,
  deckDirections,
  sourceCollectionId,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  deckId: string;
  deckDirections: CardDirection[];
  sourceCollectionId: string | null;
}) {
  const { t } = useTranslation();
  const collections = useCollections();
  const generate = useGenerateCards(deckId);
  const [collectionId, setCollectionId] = useState('');
  const [directions, setDirections] = useState<CardDirection[]>(deckDirections);
  useEffect(() => {
    if (open) {
      setCollectionId(sourceCollectionId ?? '');
      setDirections(deckDirections);
    }
  }, [open, sourceCollectionId, deckDirections]);
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent title={t('flashcards.generate')} className="max-w-xl">
        <div className="space-y-1.5">
          <Label htmlFor="gcol">{t('vocabulary.filters.collection')}</Label>
          <NativeSelect id="gcol" value={collectionId} onChange={(e) => setCollectionId(e.target.value)}>
            <option value="">—</option>
            {collections.data?.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name} ({t('collections.words', { count: c.itemCount })})
              </option>
            ))}
          </NativeSelect>
        </div>
        <DirectionPicker value={directions} onChange={setDirections} />
        <div className="flex justify-end gap-2">
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            {t('common.cancel')}
          </Button>
          <Button
            disabled={!collectionId || !directions.length || generate.isPending}
            onClick={() =>
              generate.mutate(
                { collectionId, directions },
                {
                  onSuccess: (r) => {
                    reportGenerated(r, t);
                    onOpenChange(false);
                  },
                  onError: (e) => toast.error(e.message),
                },
              )
            }
          >
            <Wand2 />
            {t('flashcards.generate')}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

function CardDetailDialog({ card, onOpenChange }: { card: Flashcard | null; onOpenChange: (o: boolean) => void }) {
  const { t } = useTranslation();
  const lang = useUi((s) => s.language);
  const update = useUpdateCard();
  const del = useDeleteCards();
  const [confirmReset, setConfirmReset] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [page, setPage] = useState(1);
  const history = useReviewHistory({ cardId: card?.id, page, pageSize: 10 }, !!card);
  useEffect(() => setPage(1), [card?.id]);
  if (!card) return null;
  const total = card.correctCount + card.incorrectCount;
  const facts: [string, React.ReactNode][] = [
    [t('flashcards.col.type'), t(`flashcards.direction.${card.direction}`)],
    [t('flashcards.col.state'), <StateBadge key="s" card={card} />],
    [t('flashcards.col.reviews'), card.reps],
    [t('flashcards.col.correct'), total ? `${card.correctCount} / ${card.incorrectCount}` : '—'],
    [t('flashcards.col.lapses'), card.lapses],
    [t('flashcards.col.last'), card.lastReview ? formatWhen(card.lastReview, lang) : t('flashcards.never')],
    [t('flashcards.col.next'), card.state === 'new' ? '—' : formatWhen(card.due, lang)],
    [t('flashcards.col.difficulty'), card.state === 'new' ? '—' : `${card.difficulty.toFixed(1)} / 10`],
    [t('flashcards.col.stability'), card.state === 'new' ? '—' : t('flashcards.stabilityDays', { value: card.stability < 10 ? card.stability.toFixed(1) : Math.round(card.stability) })],
  ];
  return (
    <>
      <Dialog open={!!card} onOpenChange={onOpenChange}>
        <DialogContent title={t('flashcards.cardDetail')} className="max-h-[90vh] max-w-2xl overflow-y-auto">
          <div className="grid gap-4 rounded-lg border bg-muted/30 p-4 sm:grid-cols-2">
            <div className="flex min-h-24 items-center justify-center">
              <CardFront card={card} autoPlay={false} />
            </div>
            <div className="flex min-h-24 items-center justify-center border-t pt-4 sm:border-l sm:border-t-0 sm:pl-4 sm:pt-0">
              <CardBack card={card} />
            </div>
          </div>
          <dl className="grid grid-cols-2 gap-x-4 gap-y-2 text-sm sm:grid-cols-3">
            {facts.map(([k, v]) => (
              <div key={k}>
                <dt className="text-xs text-muted-foreground">{k}</dt>
                <dd className="font-medium tabular-nums">{v}</dd>
              </div>
            ))}
          </dl>
          <div className="flex flex-wrap gap-2">
            {card.vocabularyId && (
              <Button variant="outline" size="sm" asChild>
                <Link to={`/vocabulary/${card.vocabularyId}`}>
                  <Pencil />
                  {t('vocabulary.edit')}
                </Link>
              </Button>
            )}
            <Button variant="outline" size="sm" onClick={() => update.mutate({ id: card.id, suspended: !card.suspended }, { onSuccess: () => onOpenChange(false) })}>
              <Pause />
              {card.suspended ? t('flashcards.unsuspend') : t('flashcards.suspend')}
            </Button>
            <Button variant="outline" size="sm" onClick={() => setConfirmReset(true)} disabled={card.state === 'new'}>
              <RotateCcw />
              {t('flashcards.reset')}
            </Button>
            <Button variant="outline" size="sm" onClick={() => setConfirmDelete(true)}>
              <Trash2 />
              {t('flashcards.deleteCard')}
            </Button>
          </div>
          <div className="space-y-2">
            <h3 className="text-sm font-semibold">{t('flashcards.history')}</h3>
            {history.isLoading ? (
              <Skeleton className="h-20" />
            ) : !history.data?.items.length ? (
              <p className="text-sm text-muted-foreground">{t('flashcards.noHistory')}</p>
            ) : (
              <>
                <ul className="divide-y rounded-md border text-sm">
                  {history.data.items.map((l) => (
                    <li key={l.id} className="flex items-center justify-between gap-3 px-3 py-1.5">
                      <span className="tabular-nums text-muted-foreground">{formatWhen(l.reviewedAt, lang)}</span>
                      <RatingBadge rating={l.rating} />
                      <span className="tabular-nums">→ {l.scheduledDays ? t('interval.days', { count: l.scheduledDays }) : t('interval.sameDay')}</span>
                    </li>
                  ))}
                </ul>
                <Pagination page={page} pageSize={10} total={history.data.total} onPage={setPage} />
              </>
            )}
          </div>
        </DialogContent>
      </Dialog>
      <ConfirmDialog
        open={confirmReset}
        onOpenChange={setConfirmReset}
        title={t('flashcards.reset')}
        description={t('flashcards.resetConfirm')}
        pending={update.isPending}
        onConfirm={() =>
          update.mutate(
            { id: card.id, reset: true },
            {
              onSuccess: () => {
                setConfirmReset(false);
                onOpenChange(false);
              },
            },
          )
        }
      />
      <ConfirmDialog
        open={confirmDelete}
        onOpenChange={setConfirmDelete}
        title={t('flashcards.deleteCard')}
        description={t('common.deleteConfirm')}
        pending={del.isPending}
        onConfirm={() =>
          del.mutate([card.id], {
            onSuccess: () => {
              setConfirmDelete(false);
              onOpenChange(false);
              toast.success(t('common.deleted'));
            },
          })
        }
      />
    </>
  );
}

export function RatingBadge({ rating }: { rating: 'again' | 'hard' | 'good' | 'easy' }) {
  const { t } = useTranslation();
  const variant = { again: 'destructive', hard: 'warning', good: 'success', easy: 'default' } as const;
  return <Badge variant={variant[rating]}>{t(`review.${rating}`)}</Badge>;
}

export function DeckDetailPage() {
  const { t } = useTranslation();
  const lang = useUi((s) => s.language);
  const navigate = useNavigate();
  const { id } = useParams();
  const deck = useDeck(id);
  const [filter, setFilter] = useState<Filter>('all');
  const [sort, setSort] = useState<CardQuery['sort']>('due');
  const [q, setQ] = useState('');
  const [page, setPage] = useState(1);
  const debounced = useDebounce(q, 300);
  const cards = useDeckCards(id, { state: filter === 'all' ? undefined : filter, sort, q: debounced || undefined, page, pageSize: 25 });
  const [dialog, setDialog] = useState<'edit' | 'words' | 'custom' | 'generate' | 'delete' | null>(null);
  const [detail, setDetail] = useState<Flashcard | null>(null);
  const delDeck = useDeleteDeck();
  const generate = useGenerateCards(id ?? '');

  useEffect(() => setPage(1), [filter, sort, debounced]);

  if (deck.isError) return <ErrorState onRetry={() => void deck.refetch()} />;
  if (!deck.data) return <Skeleton className="h-64" />;
  const d = deck.data;
  const now = Date.now();

  return (
    <div>
      <Button variant="ghost" size="sm" asChild className="mb-2">
        <Link to="/flashcards">
          <ArrowLeft />
          {t('common.back')}
        </Link>
      </Button>
      <PageHeader
        title={d.name}
        description={d.description ?? d.directions.map((x) => t(`flashcards.direction.${x}`)).join(' · ')}
        actions={
          <>
            <Button variant="outline" size="icon" aria-label={t('flashcards.editDeck')} onClick={() => setDialog('edit')}>
              <Pencil />
            </Button>
            <Button variant="outline" size="icon" aria-label={t('flashcards.deleteDeck')} onClick={() => setDialog('delete')}>
              <Trash2 />
            </Button>
            <Button asChild variant="outline">
              <Link to={`/exercises?source=deck&ref=${d.id}`}>
                <ListChecks />
                {t('exercises.fromDeck')}
              </Link>
            </Button>
            <Button asChild>
              <Link to={`/flashcards/review?deck=${d.id}`}>
                <Play />
                {t('flashcards.study')}
              </Link>
            </Button>
          </>
        }
      />

      <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard icon={Layers} label={t('flashcards.col.card')} value={d.counts.total} hint={d.counts.suspended ? `${d.counts.suspended} ${t('flashcards.filter.suspended').toLowerCase()}` : undefined} />
        <StatCard icon={Play} label={t('flashcards.due')} value={d.counts.due} />
        <StatCard icon={Plus} label={t('flashcards.newCards')} value={d.counts.new} tone="success" />
        <StatCard icon={RefreshCw} label={t('flashcards.learning')} value={d.counts.learning} tone="warning" />
      </div>

      <div className="mb-3 flex flex-wrap gap-2">
        <Button variant="outline" size="sm" onClick={() => setDialog('words')}>
          <Plus />
          {t('flashcards.addWords')}
        </Button>
        <Button variant="outline" size="sm" onClick={() => setDialog('custom')}>
          <FilePlus2 />
          {t('flashcards.addCustom')}
        </Button>
        <Button variant="outline" size="sm" onClick={() => setDialog('generate')}>
          <Wand2 />
          {t('flashcards.generate')}
        </Button>
        {d.sourceCollectionId && (
          <Button
            variant="outline"
            size="sm"
            disabled={generate.isPending}
            onClick={() => generate.mutate({}, { onSuccess: (r) => reportGenerated(r, t), onError: (e) => toast.error(e.message) })}
          >
            <RefreshCw className={generate.isPending ? 'animate-spin' : undefined} />
            {t('flashcards.sync')}
          </Button>
        )}
      </div>

      <div className="mb-3 flex flex-col gap-2 md:flex-row md:items-center">
        <div className="flex flex-wrap gap-1" role="tablist">
          {FILTERS.map((f) => (
            <button
              key={f}
              role="tab"
              aria-selected={filter === f}
              onClick={() => setFilter(f)}
              className={cn('rounded-full px-3 py-1 text-xs font-medium transition-colors', filter === f ? 'bg-primary text-primary-foreground' : 'bg-muted hover:bg-muted/70')}
            >
              {t(`flashcards.filter.${f}`)}
            </button>
          ))}
        </div>
        <div className="flex flex-1 gap-2 md:justify-end">
          <div className="relative flex-1 md:max-w-56">
            <Search className="absolute left-2.5 top-2.5 size-4 text-muted-foreground" />
            <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t('common.search')} className="pl-8" />
          </div>
          <NativeSelect aria-label={t('vocabulary.filters.sort')} value={sort} onChange={(e) => setSort(e.target.value as CardQuery['sort'])} className="w-auto">
            {(['due', 'created_desc', 'difficulty_desc', 'lapses_desc'] as const).map((s) => (
              <option key={s} value={s}>
                {t(`flashcards.sort.${s}`)}
              </option>
            ))}
          </NativeSelect>
        </div>
      </div>

      {cards.isLoading ? (
        <ListSkeleton />
      ) : !cards.data?.items.length ? (
        <EmptyState icon={Layers} title={filter === 'all' && !debounced ? t('flashcards.noCards') : t('vocabulary.noMatch')} />
      ) : (
        <>
          <Card className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="border-b text-left text-xs text-muted-foreground">
                <tr>
                  <th className="px-3 py-2 font-medium">{t('flashcards.col.card')}</th>
                  <th className="hidden px-3 py-2 font-medium md:table-cell">{t('flashcards.col.type')}</th>
                  <th className="px-3 py-2 font-medium">{t('flashcards.col.state')}</th>
                  <th className="hidden px-3 py-2 text-right font-medium sm:table-cell">{t('flashcards.col.reviews')}</th>
                  <th className="hidden px-3 py-2 text-right font-medium lg:table-cell">{t('flashcards.col.correct')}</th>
                  <th className="hidden px-3 py-2 font-medium lg:table-cell">{t('flashcards.col.last')}</th>
                  <th className="px-3 py-2 font-medium">{t('flashcards.col.next')}</th>
                  <th className="hidden px-3 py-2 text-right font-medium xl:table-cell">{t('flashcards.col.difficulty')}</th>
                  <th className="hidden px-3 py-2 text-right font-medium xl:table-cell">{t('flashcards.col.stability')}</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {cards.data.items.map((c) => (
                  <tr key={c.id} className="cursor-pointer hover:bg-muted/50" onClick={() => setDetail(c)}>
                    <td className="max-w-64 px-3 py-2">
                      <CardLabel card={c} />
                    </td>
                    <td className="hidden whitespace-nowrap px-3 py-2 text-xs text-muted-foreground md:table-cell">{t(`flashcards.direction.${c.direction}`)}</td>
                    <td className="px-3 py-2">
                      <StateBadge card={c} />
                    </td>
                    <td className="hidden px-3 py-2 text-right tabular-nums sm:table-cell">{c.reps}</td>
                    <td className="hidden px-3 py-2 text-right tabular-nums lg:table-cell">
                      <span className="text-success">{c.correctCount}</span> / <span className="text-destructive">{c.incorrectCount}</span>
                    </td>
                    <td className="hidden whitespace-nowrap px-3 py-2 text-xs lg:table-cell">{c.lastReview ? formatWhen(c.lastReview, lang) : '—'}</td>
                    <td className="whitespace-nowrap px-3 py-2 text-xs">
                      {c.state === 'new' ? '—' : new Date(c.due).getTime() <= now ? <span className="font-medium text-primary">{t('flashcards.filter.due')}</span> : formatInterval((new Date(c.due).getTime() - now) / 1000, t)}
                    </td>
                    <td className="hidden px-3 py-2 text-right tabular-nums xl:table-cell">{c.state === 'new' ? '—' : c.difficulty.toFixed(1)}</td>
                    <td className="hidden px-3 py-2 text-right tabular-nums xl:table-cell">{c.state === 'new' ? '—' : t('flashcards.stabilityDays', { value: c.stability < 10 ? c.stability.toFixed(1) : Math.round(c.stability) })}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Card>
          <Pagination page={page} pageSize={25} total={cards.data.total} onPage={setPage} />
        </>
      )}

      <DeckDialog open={dialog === 'edit'} onOpenChange={(o) => setDialog(o ? 'edit' : null)} initial={d} />
      <AddWordsDialog open={dialog === 'words'} onOpenChange={(o) => setDialog(o ? 'words' : null)} deckId={d.id} deckDirections={d.directions} />
      <CustomCardDialog open={dialog === 'custom'} onOpenChange={(o) => setDialog(o ? 'custom' : null)} deckId={d.id} />
      <GenerateDialog
        open={dialog === 'generate'}
        onOpenChange={(o) => setDialog(o ? 'generate' : null)}
        deckId={d.id}
        deckDirections={d.directions}
        sourceCollectionId={d.sourceCollectionId}
      />
      <ConfirmDialog
        open={dialog === 'delete'}
        onOpenChange={(o) => setDialog(o ? 'delete' : null)}
        title={t('flashcards.deleteDeck')}
        description={t('flashcards.deleteDeckBody')}
        pending={delDeck.isPending}
        onConfirm={() =>
          delDeck.mutate(d.id, {
            onSuccess: () => {
              toast.success(t('common.deleted'));
              navigate('/flashcards');
            },
          })
        }
      />
      <CardDetailDialog card={detail} onOpenChange={(o) => !o && setDetail(null)} />
    </div>
  );
}
