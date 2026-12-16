import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { useTranslation } from 'react-i18next';
import { AnimatePresence, motion } from 'framer-motion';
import { BarChart3, CheckCircle2, CloudOff, Layers, PartyPopper, RefreshCw, Undo2, WifiOff, X } from 'lucide-react';
import { toast } from 'sonner';
import { previewReview, REVIEW_RATINGS, scheduleReview, type Flashcard, type ReviewQueue, type ReviewRating } from '@clp/shared';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/misc';
import { EmptyState, ErrorState } from '@/components/common/states';
import { ApiRequestError } from '@/lib/api';
import { formatInterval } from '@/lib/interval';
import { formatDuration, cn } from '@/lib/utils';
import { useUi } from '@/stores/ui';
import { fetchReviewQueue, submitReview, undoReview, useDeck, useRecordSession } from './api';
import { CardBack, CardFront } from './CardFace';
import { isNetworkError, newClientId, offlineQueue, queueReview, queueSession, rememberCard, syncNow, useOffline } from '@/features/offline/sync';
import { takeBackFromOutbox } from '@/features/offline/store';

/** Learning cards answered in this session come back once due, or up to this early when nothing else is left. */
const LEARN_AHEAD_MS = 20 * 60_000;

const RATING_STYLE: Record<ReviewRating, string> = {
  again: 'border-destructive/40 hover:bg-destructive/10 text-destructive',
  hard: 'border-warning/40 hover:bg-warning/10 text-warning',
  good: 'border-success/40 hover:bg-success/10 text-success',
  easy: 'border-primary/40 hover:bg-primary/10 text-primary',
};

interface Answered {
  logId: string;
  before: Flashcard;
  requeued: boolean;
  rating: ReviewRating;
}

function isShortTerm(c: Flashcard) {
  return c.state === 'learning' || c.state === 'relearning';
}

/** Next card: a learning card that is due, else the next queued card, else a learning card within the learn-ahead window. */
function pickNext(queue: Flashcard[], learning: Flashcard[], now: number): { card: Flashcard; from: 'queue' | 'learning' } | null {
  const sorted = [...learning].sort((a, b) => a.due.localeCompare(b.due));
  const dueLearning = sorted.find((c) => new Date(c.due).getTime() <= now);
  if (dueLearning) return { card: dueLearning, from: 'learning' };
  if (queue[0]) return { card: queue[0], from: 'queue' };
  const ahead = sorted.find((c) => new Date(c.due).getTime() <= now + LEARN_AHEAD_MS);
  return ahead ? { card: ahead, from: 'learning' } : null;
}

export function ReviewPage() {
  const { t } = useTranslation();
  const lang = useUi((s) => s.language);
  const [params] = useSearchParams();
  const deckId = params.get('deck') ?? undefined;
  const deck = useDeck(deckId);
  const recordSession = useRecordSession();

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<false | 'failed' | 'noPack'>(false);
  /** Answers are kept on the device and sent later (no connection when the session started or mid-way). */
  const [offline, setOffline] = useState(false);
  const pending = useOffline((s) => s.pending);
  const [meta, setMeta] = useState<Omit<ReviewQueue, 'cards'> | null>(null);
  const [queue, setQueue] = useState<Flashcard[]>([]);
  const [learning, setLearning] = useState<Flashcard[]>([]);
  const [revealed, setRevealed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [answered, setAnswered] = useState<Answered[]>([]);
  const [clock, setClock] = useState(() => Date.now());
  const shownAt = useRef(Date.now());
  const startedAt = useRef(new Date());
  const recorded = useRef(false);
  const answeredCount = useRef(0);

  const load = useCallback(async () => {
    setLoading(true);
    setError(false);
    try {
      let q: ReviewQueue;
      try {
        // Send answers kept on the device first, so the server's queue already counts them
        if (navigator.onLine) await syncNow();
        if (useOffline.getState().pending > 0 && navigator.onLine) throw new TypeError('sync pending');
        q = await fetchReviewQueue(deckId);
        setOffline(false);
      } catch (e) {
        if (!isNetworkError(e)) throw e;
        const saved = await offlineQueue(deckId);
        if (!saved) {
          setError('noPack');
          return;
        }
        q = saved;
        setOffline(true);
      }
      setMeta({ limits: q.limits, desiredRetention: q.desiredRetention });
      setQueue(q.cards);
      setLearning([]);
      setRevealed(false);
      shownAt.current = Date.now();
    } catch {
      setError('failed');
    } finally {
      setLoading(false);
    }
  }, [deckId]);

  useEffect(() => {
    void load();
  }, [load]);

  // Re-check the clock so learning cards come back when they fall due
  useEffect(() => {
    const id = window.setInterval(() => setClock(Date.now()), 15_000);
    return () => window.clearInterval(id);
  }, []);

  const next = useMemo(() => pickNext(queue, learning, clock), [queue, learning, clock]);
  const current = next?.card ?? null;
  const finished = !loading && !error && !current;

  useEffect(() => {
    shownAt.current = Date.now();
  }, [current?.id, current?.reps]);

  const saveSession = useCallback(() => {
    if (recorded.current || answeredCount.current === 0) return;
    recorded.current = true;
    const session = {
      startedAt: startedAt.current.toISOString(),
      durationSeconds: Math.min(86400, Math.round((Date.now() - startedAt.current.getTime()) / 1000)),
      itemsDone: answeredCount.current,
    };
    if (offline) void queueSession(session);
    else recordSession.mutate(session, { onError: (e) => void (isNetworkError(e) && queueSession(session)) });
  }, [recordSession, offline]);

  useEffect(() => {
    if (finished) saveSession();
  }, [finished, saveSession]);
  // Also save when leaving the page mid-session. The latest function is kept in a ref so the
  // cleanup runs only on unmount (useMutation returns a new object each render, which used to
  // record the session early, after the first answer).
  const saveSessionRef = useRef(saveSession);
  saveSessionRef.current = saveSession;
  useEffect(() => () => saveSessionRef.current(), []);

  const preview = useMemo(
    () => (current && revealed ? previewReview(current, new Date(), { desiredRetention: meta?.desiredRetention }) : null),
    [current, revealed, meta?.desiredRetention],
  );

  const answer = useCallback(
    async (rating: ReviewRating) => {
      if (!current || !next || busy || !revealed) return;
      setBusy(true);
      const clientId = newClientId();
      const durationMs = Math.min(600_000, Date.now() - shownAt.current);
      // Offline: schedule on the device with the same FSRS code the server uses, and queue the answer
      const answerLocally = async () => {
        const at = new Date();
        const fields = scheduleReview(current, rating, at, { desiredRetention: meta?.desiredRetention });
        await queueReview({ clientId, cardId: current.id, rating, durationMs, reviewedAt: at.toISOString() });
        return { logId: `local:${clientId}`, card: { ...current, ...fields } };
      };
      try {
        let res: { logId: string; card: Flashcard };
        if (offline) res = await answerLocally();
        else {
          try {
            res = await submitReview({ cardId: current.id, rating, durationMs, expectedReps: current.reps, clientId });
          } catch (e) {
            if (!isNetworkError(e)) throw e;
            // Lost connection mid-session. If the server did get the answer, the shared id stops it counting twice.
            setOffline(true);
            res = await answerLocally();
          }
        }
        const updated: Flashcard = { ...res.card, word: current.word };
        void rememberCard(updated);
        const requeue = isShortTerm(updated) && new Date(updated.due).getTime() - Date.now() <= LEARN_AHEAD_MS;
        if (next.from === 'queue') setQueue((q) => q.filter((c) => c.id !== current.id));
        setLearning((l) => [...l.filter((c) => c.id !== current.id), ...(requeue ? [updated] : [])]);
        setAnswered((a) => [...a, { logId: res.logId, before: current, requeued: requeue, rating }]);
        answeredCount.current += 1;
        setRevealed(false);
        setClock(Date.now());
      } catch (e) {
        if (e instanceof ApiRequestError && e.status === 409) {
          toast.info(t('review.alreadyReviewed'));
          setQueue((q) => q.filter((c) => c.id !== current.id));
          setLearning((l) => l.filter((c) => c.id !== current.id));
          setRevealed(false);
        } else {
          toast.error(e instanceof Error ? e.message : t('common.errorBody'));
        }
      } finally {
        setBusy(false);
      }
    },
    [current, next, busy, revealed, t, offline, meta?.desiredRetention],
  );

  const undo = useCallback(async () => {
    const last = answered[answered.length - 1];
    if (!last || busy) return;
    setBusy(true);
    try {
      let card: Flashcard;
      if (last.logId.startsWith('local:')) {
        // Not sent yet: take it back off the device's queue
        if (!(await takeBackFromOutbox(last.logId.slice(6)))) {
          toast.info(t('offline.undoAlreadySent'));
          return;
        }
        card = last.before;
      } else {
        const restored = await undoReview(last.logId);
        card = { ...restored, word: last.before.word };
      }
      void rememberCard(card);
      setLearning((l) => l.filter((c) => c.id !== card.id));
      if (isShortTerm(card)) setLearning((l) => [...l, { ...card, due: new Date(0).toISOString() }]);
      else setQueue((q) => [card, ...q.filter((c) => c.id !== card.id)]);
      setAnswered((a) => a.slice(0, -1));
      answeredCount.current = Math.max(0, answeredCount.current - 1);
      setRevealed(true);
      setClock(Date.now());
      toast.success(t('review.undone'));
    } catch (e) {
      toast.error(e instanceof Error ? e.message : t('common.errorBody'));
    } finally {
      setBusy(false);
    }
  }, [answered, busy, t]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement || e.metaKey || e.ctrlKey || e.altKey) return;
      if (!revealed && (e.key === ' ' || e.key === 'Enter')) {
        e.preventDefault();
        if (current) setRevealed(true);
      } else if (revealed && ['1', '2', '3', '4'].includes(e.key)) {
        e.preventDefault();
        void answer(REVIEW_RATINGS[Number(e.key) - 1]!);
      } else if (revealed && (e.key === ' ' || e.key === 'Enter')) {
        e.preventDefault();
        void answer('good');
      } else if (e.key === 'z' || e.key === 'Z') {
        void undo();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [revealed, current, answer, undo]);

  const counts = {
    new: queue.filter((c) => c.state === 'new').length,
    learning: learning.length + queue.filter(isShortTerm).length,
    review: queue.filter((c) => c.state === 'review').length,
  };
  const remaining = counts.new + counts.learning + counts.review;
  const done = answered.length;
  const title = deckId ? (deck.data?.name ?? t('review.title')) : t('review.allDecks');

  if (error === 'noPack')
    return (
      <div className="mx-auto max-w-xl">
        <EmptyState
          icon={CloudOff}
          title={t('offline.noPackTitle')}
          body={t('offline.noPackBody')}
          action={
            <Button size="sm" variant="outline" onClick={() => void load()}>
              <RefreshCw />
              {t('common.retry')}
            </Button>
          }
        />
      </div>
    );
  if (error) return <ErrorState onRetry={() => void load()} />;
  if (loading) return <Skeleton className="mx-auto h-96 max-w-2xl" />;

  if (finished) {
    const by = Object.fromEntries(REVIEW_RATINGS.map((r) => [r, answered.filter((a) => a.rating === r).length])) as Record<ReviewRating, number>;
    const seconds = Math.round((Date.now() - startedAt.current.getTime()) / 1000);
    return (
      <div className="mx-auto max-w-xl">
        {done === 0 ? (
          <EmptyState
            icon={CheckCircle2}
            title={t('review.nothingTitle')}
            body={[t('review.nothingBody'), meta ? t('review.limitNote', meta.limits) : ''].filter(Boolean).join(' ')}
            action={
              <div className="flex flex-wrap justify-center gap-2">
                <Button variant="outline" size="sm" asChild>
                  <Link to={deckId ? `/flashcards/decks/${deckId}` : '/flashcards'}>{t('review.backToDecks')}</Link>
                </Button>
                <Button size="sm" variant="outline" onClick={() => void load()}>
                  <RefreshCw />
                  {t('review.studyMore')}
                </Button>
              </div>
            }
          />
        ) : (
          <motion.div initial={{ opacity: 0, scale: 0.98 }} animate={{ opacity: 1, scale: 1 }}>
            <Card className="space-y-5 p-6 text-center">
              <PartyPopper className="mx-auto size-10 text-primary" />
              <div className="space-y-1">
                <h1 className="text-xl font-semibold">{t('review.doneTitle')}</h1>
                <p className="text-sm text-muted-foreground">{t('review.doneBody', { count: done, time: formatDuration(Math.max(60, seconds), lang) })}</p>
              </div>
              <div>
                <p className="mb-2 text-xs font-medium text-muted-foreground">{t('review.breakdown')}</p>
                <div className="grid grid-cols-4 gap-2">
                  {REVIEW_RATINGS.map((r) => (
                    <div key={r} className={cn('rounded-md border px-2 py-2', RATING_STYLE[r])}>
                      <div className="text-lg font-semibold tabular-nums">{by[r]}</div>
                      <div className="text-xs">{t(`review.${r}`)}</div>
                    </div>
                  ))}
                </div>
              </div>
              <div className="flex flex-wrap justify-center gap-2">
                <Button variant="outline" asChild>
                  <Link to={deckId ? `/flashcards/decks/${deckId}` : '/flashcards'}>
                    <Layers />
                    {t('review.backToDecks')}
                  </Link>
                </Button>
                <Button variant="outline" asChild>
                  <Link to="/statistics">
                    <BarChart3 />
                    {t('nav.statistics')}
                  </Link>
                </Button>
                <Button
                  onClick={() => {
                    recorded.current = false;
                    answeredCount.current = 0;
                    startedAt.current = new Date();
                    setAnswered([]);
                    void load();
                  }}
                >
                  <RefreshCw />
                  {t('review.studyMore')}
                </Button>
              </div>
            </Card>
          </motion.div>
        )}
      </div>
    );
  }

  const card = current!;
  return (
    <div className="mx-auto flex max-w-2xl flex-col gap-4">
      <div className="flex items-center gap-3">
        <Button variant="ghost" size="icon-sm" asChild aria-label={t('review.end')}>
          <Link to={deckId ? `/flashcards/decks/${deckId}` : '/flashcards'}>
            <X />
          </Link>
        </Button>
        <div className="min-w-0 flex-1">
          <div className="flex items-baseline justify-between gap-2">
            <h1 className="truncate text-sm font-semibold">{title}</h1>
            <span className="flex gap-2 text-xs tabular-nums" aria-label={t('review.remaining', { count: remaining })}>
              <span className="text-success" title={t('flashcards.newCards')}>{counts.new}</span>
              <span className="text-warning" title={t('flashcards.learning')}>{counts.learning}</span>
              <span className="text-primary" title={t('flashcards.due')}>{counts.review}</span>
            </span>
          </div>
          <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-muted" role="progressbar" aria-valuemin={0} aria-valuemax={done + remaining} aria-valuenow={done}>
            <motion.div className="h-full bg-primary" animate={{ width: `${(done / Math.max(1, done + remaining)) * 100}%` }} />
          </div>
        </div>
        <Button variant="ghost" size="icon-sm" onClick={() => void undo()} disabled={!answered.length || busy} aria-label={t('review.undo')} title={`${t('review.undo')} (Z)`}>
          <Undo2 />
        </Button>
      </div>

      {offline && (
        <p role="status" className="flex items-center gap-2 rounded-md border border-warning/40 bg-warning/10 px-3 py-2 text-xs text-warning">
          <WifiOff className="size-4 shrink-0" />
          <span>{pending ? t('offline.reviewBanner', { count: pending }) : t('offline.reviewBannerEmpty')}</span>
        </p>
      )}

      <AnimatePresence mode="wait">
        <motion.div key={`${card.id}:${card.reps}`} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }} transition={{ duration: 0.15 }}>
          <Card className="flex min-h-[22rem] flex-col p-6">
            <p className="mb-2 text-center text-xs text-muted-foreground">{t(`flashcards.direction.${card.direction}`)}</p>
            <div className="flex flex-1 items-center justify-center py-6">
              <CardFront card={card} />
            </div>
            {revealed && (
              <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="border-t pt-6">
                <CardBack card={card} />
              </motion.div>
            )}
          </Card>
        </motion.div>
      </AnimatePresence>

      {!revealed ? (
        <Button size="lg" className="w-full" onClick={() => setRevealed(true)}>
          {t('review.showAnswer')}
        </Button>
      ) : (
        <div className="grid grid-cols-4 gap-2">
          {REVIEW_RATINGS.map((r, i) => (
            <Button key={r} variant="outline" size="lg" disabled={busy} onClick={() => void answer(r)} className={cn('h-auto flex-col gap-0.5 py-2', RATING_STYLE[r])}>
              <span className="text-sm font-semibold">{t(`review.${r}`)}</span>
              <span className="text-[11px] font-normal opacity-80">
                {preview ? `${t('review.approx')} ${formatInterval(preview[r].seconds, t)}` : ''}
                <kbd className="ml-1 hidden opacity-60 sm:inline">{i + 1}</kbd>
              </span>
            </Button>
          ))}
        </div>
      )}
      <p className="hidden text-center text-xs text-muted-foreground sm:block">{t('review.keyboard')}</p>
    </div>
  );
}
