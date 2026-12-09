import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { useTranslation } from 'react-i18next';
import { ArrowRight, Eye, PartyPopper, PenLine, RotateCcw, X } from 'lucide-react';
import { toast } from 'sonner';
import { WRITING_PASS_SCORE, type PracticeWord, type WritingItem, type WritingMode } from '@clp/shared';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/misc';
import { EmptyState, ErrorState } from '@/components/common/states';
import { AudioButton } from '@/components/chinese/AudioButton';
import { PinyinText } from '@/components/chinese/HanziText';
import { WritingPad, type WritingResult } from '@/components/chinese/WritingPad';
import { fetchWritingItems, useRecordStudy, useSaveWritingAttempt, type PracticeSource } from '@/features/skills-api';
import { isHanzi } from '@/lib/chinese';
import { cn } from '@/lib/utils';
import { useUi } from '@/stores/ui';
import { scoreTone, WRITING_MODES } from './WritingPage';

/** The word the character comes from, with the character highlighted, or hidden in dictation. */
export function WordContext({ char, word, mode }: { char: string; word: PracticeWord | null; mode: WritingMode }) {
  const { t } = useTranslation();
  const script = useUi((s) => s.script);
  const [showPinyin, setShowPinyin] = useState(mode !== 'dictation');
  useEffect(() => setShowPinyin(mode !== 'dictation'), [mode, char]);
  const hide = mode === 'dictation' || mode === 'memory';
  const text = word ? (script === 'traditional' ? word.traditional : word.simplified) : char;
  const meaning = word?.meaningVi ?? word?.meaningEn ?? null;

  return (
    <div className="flex flex-col items-center gap-3 text-center">
      <p className="text-sm text-muted-foreground">{t(`writing.prompt.${mode}`)}</p>
      <div lang={script === 'traditional' ? 'zh-Hant' : 'zh-Hans'} className="flex gap-1 text-4xl">
        {[...text].map((c, i) =>
          c === char ? (
            <span key={i} className={cn('rounded-md px-1', hide ? 'bg-muted text-transparent' : 'bg-primary/10 text-primary')} aria-label={hide ? t('writing.hidden') : c}>
              {hide ? '口' : c}
            </span>
          ) : (
            <span key={i} className="text-muted-foreground">
              {c}
            </span>
          ),
        )}
      </div>
      {word && (
        <div className="flex min-h-8 items-center gap-2">
          {showPinyin ? (
            <PinyinText pinyin={word.pinyin} className="text-lg" />
          ) : (
            <Button variant="ghost" size="sm" onClick={() => setShowPinyin(true)}>
              <Eye /> {t('writing.showPinyin')}
            </Button>
          )}
          <AudioButton text={word.simplified} audioUrl={null} />
        </div>
      )}
      {meaning ? <p className="max-w-sm text-base">{meaning}</p> : word && <p className="text-sm text-muted-foreground">{t('writing.noMeaning')}</p>}
      {!word && <AudioButton text={char} audioUrl={null} />}
    </div>
  );
}

interface Done extends WritingResult {
  index: number;
}

export function WritingSessionPage() {
  const { t } = useTranslation();
  const [params] = useSearchParams();
  const script = useUi((s) => s.script);
  const modeParam = params.get('mode') as WritingMode | null;
  const mode: WritingMode = modeParam && WRITING_MODES.includes(modeParam) ? modeParam : 'guided';
  const chars = params.get('chars');
  const source = (params.get('source') ?? 'vocabulary') as PracticeSource;
  const collectionId = params.get('collectionId') ?? undefined;
  const limit = Number(params.get('limit') ?? 10) || 10;

  const save = useSaveWritingAttempt();
  const recordStudy = useRecordStudy();
  const [items, setItems] = useState<WritingItem[] | null>(null);
  const [error, setError] = useState(false);
  const [index, setIndex] = useState(0);
  const [results, setResults] = useState<Done[]>([]);
  const [current, setCurrent] = useState<WritingResult | null>(null);
  const [round, setRound] = useState(0);
  const startedAt = useRef(new Date());
  const recorded = useRef(false);
  const count = useRef(0);

  const load = useCallback(async () => {
    setError(false);
    setItems(null);
    try {
      if (chars) {
        setItems([...new Set([...chars].filter(isHanzi))].slice(0, 50).map((c) => ({ char: c, word: null, progress: null })));
      } else {
        setItems(await fetchWritingItems({ source, collectionId, limit, script }));
      }
    } catch {
      setError(true);
    }
  }, [chars, source, collectionId, limit, script]);

  useEffect(() => {
    void load();
  }, [load]);

  const saveStudy = useCallback(() => {
    if (recorded.current || count.current === 0) return;
    recorded.current = true;
    const seconds = Math.round((Date.now() - startedAt.current.getTime()) / 1000);
    if (seconds >= 1) recordStudy.mutate({ kind: 'writing', startedAt: startedAt.current.toISOString(), durationSeconds: Math.min(seconds, 4 * 3600), itemsDone: count.current });
  }, [recordStudy]);
  useEffect(() => () => saveStudy(), [saveStudy]);

  const finished = items !== null && index >= items.length;
  useEffect(() => {
    if (finished) saveStudy();
  }, [finished, saveStudy]);

  const item = items?.[index];

  const onDone = (r: WritingResult) => {
    setCurrent(r);
    count.current += 1;
    setResults((rs) => [...rs, { ...r, index }]);
    save.mutate(
      { char: r.char, mode, vocabularyId: item?.word?.id ?? null, mistakesPerStroke: r.mistakesPerStroke, durationMs: r.durationMs },
      { onError: () => toast.error(t('writing.saveFailed')) },
    );
  };

  const next = useCallback(() => {
    setCurrent(null);
    setIndex((i) => i + 1);
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (current && (e.key === 'Enter' || e.key === ' ')) {
        e.preventDefault();
        next();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [current, next]);

  const retryWeak = () => {
    const weak = results.filter((r) => r.score < WRITING_PASS_SCORE).map((r) => items![r.index]!);
    recorded.current = false;
    startedAt.current = new Date();
    count.current = 0;
    setItems(weak);
    setResults([]);
    setIndex(0);
    setCurrent(null);
    setRound((r) => r + 1);
  };

  if (error) return <ErrorState onRetry={() => void load()} />;
  if (!items) return <Skeleton className="mx-auto h-[28rem] max-w-3xl" />;
  if (items.length === 0) {
    return (
      <EmptyState
        icon={PenLine}
        title={t('writing.emptySession')}
        body={source === 'weak' ? t('writing.emptyWeak') : t('writing.emptySessionBody')}
        action={
          <Button asChild variant="outline">
            <Link to="/writing">{t('writing.back')}</Link>
          </Button>
        }
      />
    );
  }

  if (finished) {
    const avg = Math.round(results.reduce((a, r) => a + r.score, 0) / Math.max(1, results.length));
    const weakCount = results.filter((r) => r.score < WRITING_PASS_SCORE).length;
    return (
      <Card className="mx-auto max-w-2xl space-y-6 p-6 text-center md:p-8">
        <PartyPopper className="mx-auto size-10 text-primary" />
        <div className="space-y-1">
          <h1 className="text-xl font-semibold">{t('writing.doneTitle')}</h1>
          <p className="text-muted-foreground">{t('writing.doneBody', { count: results.length, avg })}</p>
        </div>
        <div className="flex flex-wrap justify-center gap-2">
          {results.map((r, i) => (
            <Link key={i} to={`/writing/${encodeURIComponent(r.char)}`} className="flex w-14 flex-col items-center rounded-lg border p-1.5 hover:bg-muted">
              <span lang="zh" className="text-2xl">
                {r.char}
              </span>
              <span className={cn('text-xs font-medium tabular-nums', scoreTone(r.score))}>{r.score}</span>
            </Link>
          ))}
        </div>
        <div className="flex flex-wrap justify-center gap-2">
          {weakCount > 0 && (
            <Button onClick={retryWeak}>
              <RotateCcw /> {t('writing.retryWeak', { count: weakCount })}
            </Button>
          )}
          <Button asChild variant="outline">
            <Link to="/writing">{t('writing.back')}</Link>
          </Button>
        </div>
      </Card>
    );
  }

  return (
    <div className="mx-auto max-w-4xl space-y-4">
      <div className="flex items-center gap-3">
        <Button asChild variant="ghost" size="icon-sm" aria-label={t('review.end')}>
          <Link to="/writing">
            <X />
          </Link>
        </Button>
        <div className="h-2 flex-1 overflow-hidden rounded-full bg-muted" role="progressbar" aria-valuemin={0} aria-valuemax={items.length} aria-valuenow={index}>
          <div className="h-full bg-primary transition-all" style={{ width: `${(index / items.length) * 100}%` }} />
        </div>
        <span className="text-sm tabular-nums text-muted-foreground">
          {index + 1} / {items.length}
        </span>
        <span className="hidden rounded-full bg-accent px-2 py-0.5 text-xs font-medium text-accent-foreground sm:inline">{t(`writing.mode.${mode}`)}</span>
      </div>

      <Card className="grid items-center gap-6 p-5 md:grid-cols-2 md:p-8">
        <WordContext char={item!.char} word={item!.word} mode={current ? 'trace' : mode} />
        <div className="flex flex-col items-center gap-4">
          <WritingPad key={`${round}-${index}-${item!.char}`} char={item!.char} mode={mode} onDone={onDone} size={260} />
          {current && (
            <div className="flex flex-col items-center gap-2">
              <p className={cn('text-lg font-semibold', scoreTone(current.score))}>
                {current.score >= WRITING_PASS_SCORE ? t('writing.passed') : t('writing.keepPractising')}
              </p>
              <Button onClick={next} autoFocus>
                {index + 1 < items.length ? t('writing.next') : t('writing.finish')} <ArrowRight />
              </Button>
              <p className="text-xs text-muted-foreground">{t('writing.nextKey')}</p>
            </div>
          )}
        </div>
      </Card>
    </div>
  );
}
