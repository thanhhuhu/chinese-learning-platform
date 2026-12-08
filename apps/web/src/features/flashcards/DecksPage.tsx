import { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router';
import { useTranslation } from 'react-i18next';
import { motion } from 'framer-motion';
import { BarChart3, Layers, Play, Plus } from 'lucide-react';
import { toast } from 'sonner';
import type { TFunction } from 'i18next';
import type { CardDirection, Deck, GenerateCardsResult } from '@clp/shared';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input, Label, NativeSelect, Textarea } from '@/components/ui/input';
import { Dialog, DialogContent } from '@/components/ui/overlay';
import { EmptyState, ErrorState, ListSkeleton, PageHeader } from '@/components/common/states';
import { useCollections } from '@/features/vocabulary/api';
import { useDecks, useSaveDeck } from './api';
import { WORD_DIRECTIONS } from './CardFace';

/** Toast that reports what card generation did, including skipped words, so nothing is silently dropped. */
export function reportGenerated(r: GenerateCardsResult | null, t: TFunction) {
  if (!r) return;
  toast.success(t('flashcards.generated', { created: r.created }), {
    description: [
      r.existing ? t('flashcards.generatedExisting', { count: r.existing }) : '',
      r.skippedMissingContent ? t('flashcards.generatedSkipped', { count: r.skippedMissingContent }) : '',
    ]
      .filter(Boolean)
      .join(' ') || undefined,
    duration: r.skippedMissingContent ? 10_000 : 4000,
  });
}

export function DirectionPicker({ value, onChange }: { value: CardDirection[]; onChange: (v: CardDirection[]) => void }) {
  const { t } = useTranslation();
  return (
    <fieldset className="space-y-1.5">
      <legend className="text-sm font-medium">{t('flashcards.directions')}</legend>
      <p className="text-xs text-muted-foreground">{t('flashcards.directionsHint')}</p>
      <div className="grid gap-1.5 pt-1 sm:grid-cols-2">
        {WORD_DIRECTIONS.map((d) => (
          <label key={d} className="flex cursor-pointer items-center gap-2 rounded-md border px-3 py-2 text-sm has-[:checked]:border-primary has-[:checked]:bg-accent">
            <input
              type="checkbox"
              className="accent-primary"
              checked={value.includes(d)}
              onChange={(e) => onChange(e.target.checked ? [...value, d] : value.filter((x) => x !== d))}
            />
            {t(`flashcards.direction.${d}`)}
          </label>
        ))}
      </div>
    </fieldset>
  );
}

export function DeckDialog({
  open,
  onOpenChange,
  initial,
  initialCollectionId,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  initial?: Deck;
  initialCollectionId?: string;
}) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const save = useSaveDeck();
  const collections = useCollections();
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [directions, setDirections] = useState<CardDirection[]>(['hanzi_vi']);
  const [collectionId, setCollectionId] = useState('');

  useEffect(() => {
    if (!open) return;
    setName(initial?.name ?? '');
    setDescription(initial?.description ?? '');
    setDirections(initial?.directions ?? ['hanzi_vi', 'hanzi_pinyin']);
    setCollectionId(initial?.sourceCollectionId ?? initialCollectionId ?? '');
  }, [open, initial, initialCollectionId]);

  // Name a new deck after the collection it is made from
  useEffect(() => {
    if (open && !initial && collectionId && !name) {
      const c = collections.data?.find((x) => x.id === collectionId);
      if (c) setName(c.name);
    }
  }, [open, initial, collectionId, collections.data, name]);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent title={initial ? t('flashcards.editDeck') : t('flashcards.newDeck')} className="max-w-xl">
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            save.mutate(
              {
                id: initial?.id,
                name: name.trim(),
                description: description.trim() || undefined,
                directions,
                sourceCollectionId: collectionId || null,
              },
              {
                onSuccess: ({ deck, generated }) => {
                  if (generated) reportGenerated(generated, t);
                  else toast.success(t('common.saved'));
                  onOpenChange(false);
                  if (!initial) navigate(`/flashcards/decks/${deck.id}`);
                },
                onError: (err) => toast.error(err.message),
              },
            );
          }}
        >
          <div className="space-y-1.5">
            <Label htmlFor="dsource">{t('flashcards.sourceCollection')}</Label>
            <NativeSelect id="dsource" value={collectionId} onChange={(e) => setCollectionId(e.target.value)}>
              <option value="">{t('flashcards.noSource')}</option>
              {collections.data?.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} ({t('collections.words', { count: c.itemCount })})
                </option>
              ))}
            </NativeSelect>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="dname">{t('flashcards.name')}</Label>
            <Input id="dname" value={name} onChange={(e) => setName(e.target.value)} required maxLength={120} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="ddesc">{t('flashcards.description')}</Label>
            <Textarea id="ddesc" value={description} onChange={(e) => setDescription(e.target.value)} maxLength={1000} className="min-h-14" />
          </div>
          <DirectionPicker value={directions} onChange={setDirections} />
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              {t('common.cancel')}
            </Button>
            <Button type="submit" disabled={!name.trim() || !directions.length || save.isPending}>
              {save.isPending ? t('common.saving') : t('common.save')}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function CountPill({ label, value, tone }: { label: string; value: number; tone: string }) {
  return (
    <div className="flex flex-col items-center rounded-md bg-muted/60 px-2 py-1.5">
      <span className={`text-lg font-semibold tabular-nums ${value ? tone : 'text-muted-foreground'}`}>{value}</span>
      <span className="text-[11px] text-muted-foreground">{label}</span>
    </div>
  );
}

export function DecksPage() {
  const { t } = useTranslation();
  const decks = useDecks();
  const [params, setParams] = useSearchParams();
  const fromCollection = params.get('fromCollection') ?? undefined;
  const [open, setOpen] = useState(!!fromCollection);

  useEffect(() => {
    if (fromCollection) setOpen(true);
  }, [fromCollection]);

  const totalDue = decks.data?.reduce((n, d) => n + d.counts.due, 0) ?? 0;
  const totalNew = decks.data?.reduce((n, d) => n + d.counts.new, 0) ?? 0;

  return (
    <div>
      <PageHeader
        title={t('flashcards.title')}
        description={t('flashcards.subtitle')}
        actions={
          <>
            <Button variant="outline" asChild>
              <Link to="/statistics">
                <BarChart3 />
                {t('nav.statistics')}
              </Link>
            </Button>
            <Button variant="outline" onClick={() => setOpen(true)}>
              <Plus />
              {t('flashcards.newDeck')}
            </Button>
            <Button asChild disabled={!totalDue && !totalNew}>
              <Link to="/flashcards/review">
                <Play />
                {t('flashcards.studyAll')}
                {totalDue > 0 && <span className="rounded-full bg-primary-foreground/20 px-1.5 text-xs tabular-nums">{totalDue}</span>}
              </Link>
            </Button>
          </>
        }
      />

      {decks.isError ? (
        <ErrorState onRetry={() => void decks.refetch()} />
      ) : decks.isLoading ? (
        <ListSkeleton rows={3} />
      ) : !decks.data?.length ? (
        <EmptyState
          icon={Layers}
          title={t('flashcards.empty')}
          body={t('flashcards.emptyBody')}
          action={
            <Button size="sm" onClick={() => setOpen(true)}>
              <Plus />
              {t('flashcards.newDeck')}
            </Button>
          }
        />
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {decks.data.map((d, i) => (
            <motion.div key={d.id} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: Math.min(i * 0.03, 0.3) }}>
              <Card className="flex h-full flex-col gap-3 p-4">
                <Link to={`/flashcards/decks/${d.id}`} className="group space-y-1">
                  <h2 className="font-semibold group-hover:underline">{d.name}</h2>
                  <p className="line-clamp-2 text-sm text-muted-foreground">{d.description || t('flashcards.cards', { count: d.counts.total })}</p>
                </Link>
                <div className="grid grid-cols-3 gap-2">
                  <CountPill label={t('flashcards.due')} value={d.counts.due} tone="text-primary" />
                  <CountPill label={t('flashcards.newCards')} value={d.counts.new} tone="text-success" />
                  <CountPill label={t('flashcards.learning')} value={d.counts.learning} tone="text-warning" />
                </div>
                <div className="mt-auto flex gap-2">
                  <Button className="flex-1" size="sm" asChild disabled={!d.counts.due && !d.counts.new}>
                    <Link to={`/flashcards/review?deck=${d.id}`}>
                      <Play />
                      {t('flashcards.study')}
                    </Link>
                  </Button>
                  <Button variant="outline" size="sm" asChild>
                    <Link to={`/flashcards/decks/${d.id}`}>{t('flashcards.cards', { count: d.counts.total })}</Link>
                  </Button>
                </div>
              </Card>
            </motion.div>
          ))}
        </div>
      )}

      <DeckDialog
        open={open}
        onOpenChange={(o) => {
          setOpen(o);
          if (!o && fromCollection) setParams({}, { replace: true });
        }}
        initialCollectionId={fromCollection}
      />
    </div>
  );
}
