import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { useTranslation } from 'react-i18next';
import { ArrowLeft, ArrowRight, CheckCircle2, Delete, RotateCcw, Trophy, Volume2, XCircle } from 'lucide-react';
import { toast } from 'sonner';
import type { ExerciseFeedback, ExerciseOption, ExerciseQuestion, ExerciseSession } from '@clp/shared';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Badge, Skeleton } from '@/components/ui/misc';
import { ErrorState } from '@/components/common/states';
import { PinyinText } from '@/components/chinese/HanziText';
import { useAnswerExercise, useExerciseSession, useStartExercise } from '@/features/content-api';
import { useRecordStudy } from '@/features/skills-api';
import { speak } from '@/lib/speech';
import { cn } from '@/lib/utils';
import { useUi } from '@/stores/ui';
import { sessionTitle } from './ExercisesPage';

type Answered = Pick<ExerciseFeedback, 'correct' | 'answerIndex' | 'reveal'> & { answer: string | null };

const TONE_GLYPH: Record<string, string> = { '1': 'ˉ', '2': 'ˊ', '3': 'ˇ', '4': 'ˋ', '5': '˙' };

function OptionLabel({ o, q }: { o: ExerciseOption; q: ExerciseQuestion }) {
  const script = useUi((s) => s.script);
  const { t } = useTranslation();
  if (q.type === 'tone') {
    return (
      <span className="flex items-center gap-2">
        {o.text.split(' ').map((n, i) => (
          <span key={i} className="inline-flex items-center gap-1 rounded bg-muted px-2 py-0.5 font-mono">
            <span className="text-lg leading-none">{TONE_GLYPH[n]}</span>
            <span className="text-xs text-muted-foreground">{t('exercises.tone', { n })}</span>
          </span>
        ))}
      </span>
    );
  }
  if (q.type === 'pinyin') return <PinyinText pinyin={o.text} className="text-lg" />;
  const han = /\p{Script=Han}/u.test(o.text);
  return (
    <span lang={han ? (script === 'traditional' ? 'zh-Hant' : 'zh-Hans') : undefined} className={cn(han && 'text-2xl')}>
      {han && script === 'traditional' && o.traditional ? o.traditional : o.text}
    </span>
  );
}

function Prompt({ q, onPlay }: { q: ExerciseQuestion; onPlay: () => void }) {
  const { t } = useTranslation();
  const script = useUi((s) => s.script);
  const p = q.prompt;
  const hanLang = script === 'traditional' ? 'zh-Hant' : 'zh-Hans';
  const tr = (s?: string, trad?: string) => (script === 'traditional' && trad ? trad : (s ?? ''));
  return (
    <div className="space-y-3 text-center">
      <p className="text-sm font-medium text-muted-foreground">{t(`exercises.ask.${q.type}`)}</p>
      {p.hanzi && (q.type === 'meaning' || q.type === 'pinyin' || q.type === 'tone') && (
        <p lang={hanLang} className="text-5xl font-medium">
          {tr(p.hanzi, p.traditional)}
        </p>
      )}
      {p.pinyinPlain && <p className="text-lg text-muted-foreground">{p.pinyinPlain}</p>}
      {p.meaning && <p className="text-2xl font-medium">{p.meaning}</p>}
      {p.before !== undefined && (
        <p lang={hanLang} className="text-3xl leading-relaxed">
          {tr(p.before, p.beforeTraditional)}
          <span className="mx-1 inline-block min-w-16 border-b-2 border-primary align-baseline">&nbsp;</span>
          {tr(p.after, p.afterTraditional)}
        </p>
      )}
      {p.translation && <p className="text-sm text-muted-foreground">{p.translation}</p>}
      {p.audio && (
        <Button variant="outline" size="lg" onClick={onPlay} aria-label={t('audio.play')}>
          <Volume2 /> {t('exercises.listenAgain')}
        </Button>
      )}
    </div>
  );
}

export function ExerciseSessionPage() {
  const { t } = useTranslation();
  const { id } = useParams();
  const navigate = useNavigate();
  const script = useUi((s) => s.script);
  const session = useExerciseSession(id);
  const answer = useAnswerExercise(id ?? '');
  const restart = useStartExercise();
  const recordStudy = useRecordStudy();
  const [answered, setAnswered] = useState<Map<number, Answered>>(new Map());
  const [current, setCurrent] = useState(0);
  const [typed, setTyped] = useState('');
  const [picked, setPicked] = useState<number[]>([]); // order: token indexes
  const shownAt = useRef(Date.now());
  const startedAt = useRef(new Date());
  const recorded = useRef(false);
  const lang = script === 'traditional' ? 'zh-TW' : 'zh-CN';

  const s: ExerciseSession | undefined = session.data;
  // Resume where the learner left off
  useEffect(() => {
    if (!s) return;
    const map = new Map<number, Answered>(s.answers.map((a) => [a.position, { correct: a.correct, answerIndex: a.answerIndex, reveal: a.reveal, answer: a.answer }]));
    setAnswered(map);
    const next = s.questions.findIndex((q) => !map.has(q.position));
    setCurrent(next < 0 ? s.questions.length : next);
  }, [s]);

  const q = s?.questions[current];
  const fb = q ? answered.get(q.position) : undefined;
  const total = s?.total ?? 0;
  const done = s ? current >= s.questions.length : false;
  const correctCount = useMemo(() => [...answered.values()].filter((a) => a.correct).length, [answered]);

  const play = () => {
    if (q?.prompt.audio) void speak(q.prompt.audio, { lang, rate: 0.85 });
  };
  // New question: reset inputs and play audio where the question is about listening
  useEffect(() => {
    setTyped('');
    setPicked([]);
    shownAt.current = Date.now();
    if (q && (q.type === 'listen' || q.type === 'tone') && !answered.has(q.position)) play();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q?.position]);

  useEffect(() => {
    if (!done || !s || recorded.current || answered.size === 0) return;
    recorded.current = true;
    const seconds = Math.round((Date.now() - startedAt.current.getTime()) / 1000);
    if (seconds > 5) recordStudy.mutate({ kind: s.source === 'grammar' ? 'grammar' : 'exercise', startedAt: startedAt.current.toISOString(), durationSeconds: Math.min(seconds, 4 * 3600), itemsDone: answered.size });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [done]);

  const submit = (value: string) => {
    if (!q || fb || answer.isPending) return;
    answer.mutate(
      { position: q.position, answer: value, durationMs: Math.min(Date.now() - shownAt.current, 600_000) },
      {
        onSuccess: (r) => setAnswered((m) => new Map(m).set(q.position, { correct: r.correct, answerIndex: r.answerIndex, reveal: r.reveal, answer: value })),
        onError: (e) => toast.error(e.message),
      },
    );
  };
  const next = () => setCurrent((c) => c + 1);

  // Keyboard: 1-4 pick an option, Enter goes on
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!q || (e.target as HTMLElement)?.tagName === 'INPUT') return;
      if (fb && e.key === 'Enter') {
        e.preventDefault();
        next();
      } else if (!fb && q.input === 'choice' && /^[1-9]$/.test(e.key)) {
        const i = Number(e.key) - 1;
        if (q.options && i < q.options.length) submit(String(i));
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  if (session.isError) return <ErrorState onRetry={() => void session.refetch()} />;
  if (session.isLoading || !s) return <Skeleton className="h-96" />;

  if (done) {
    const score = total ? Math.round((100 * correctCount) / total) : 0;
    const wrong = s.questions.filter((x) => answered.get(x.position) && !answered.get(x.position)!.correct);
    return (
      <div className="mx-auto max-w-2xl space-y-6">
        <Card>
          <CardContent className="flex flex-col items-center gap-3 p-8 text-center">
            <Trophy className={cn('size-12', score >= 80 ? 'text-success' : 'text-warning')} />
            <h1 className="text-2xl font-semibold">{t('exercises.doneTitle')}</h1>
            <p className="text-4xl font-semibold tabular-nums">{score}%</p>
            <p className="text-muted-foreground">{t('exercises.doneBody', { correct: correctCount, total })}</p>
            <div className="flex flex-wrap justify-center gap-2 pt-2">
              <Button
                onClick={() =>
                  restart.mutate(
                    { source: s.source, sourceRef: s.sourceRef ?? undefined, types: s.types, count: s.total },
                    { onSuccess: (n) => navigate(`/exercises/session/${n.id}`), onError: (e) => toast.error(e.message) },
                  )
                }
                disabled={restart.isPending}
              >
                <RotateCcw /> {t('exercises.again')}
              </Button>
              <Button variant="outline" asChild>
                <Link to="/exercises">{t('exercises.backToExercises')}</Link>
              </Button>
            </div>
          </CardContent>
        </Card>
        {wrong.length > 0 && (
          <Card>
            <CardContent className="p-4 md:p-6">
              <h2 className="mb-3 font-semibold">{t('exercises.review')}</h2>
              <ul className="divide-y">
                {wrong.map((x) => {
                  const a = answered.get(x.position)!;
                  return (
                    <li key={x.position} className="flex items-start justify-between gap-3 py-2 text-sm">
                      <span>
                        <span lang="zh" className="text-lg">
                          {a.reveal.sentence ?? (script === 'traditional' && a.reveal.traditional ? a.reveal.traditional : a.reveal.hanzi)}
                        </span>{' '}
                        {a.reveal.pinyin && <span className="text-muted-foreground">{a.reveal.pinyin}</span>}
                        {a.reveal.meaning && <span className="block text-muted-foreground">{a.reveal.meaning}</span>}
                      </span>
                      <Badge variant="outline">{t(`exercises.type.${x.type}`)}</Badge>
                    </li>
                  );
                })}
              </ul>
            </CardContent>
          </Card>
        )}
      </div>
    );
  }

  if (!q) return null;
  const tokens = q.prompt.tokens ?? [];

  return (
    <div className="mx-auto max-w-2xl">
      <div className="mb-4 flex items-center justify-between gap-3">
        <Button variant="ghost" size="sm" asChild className="-ml-2">
          <Link to="/exercises">
            <ArrowLeft /> {sessionTitle(s, t)}
          </Link>
        </Button>
        <span className="text-sm text-muted-foreground tabular-nums">
          {current + 1} / {total} · {t('exercises.correctSoFar', { count: correctCount })}
        </span>
      </div>
      <div className="mb-6 h-1.5 overflow-hidden rounded-full bg-muted" role="progressbar" aria-valuemin={0} aria-valuemax={total} aria-valuenow={answered.size}>
        <div className="h-full bg-primary transition-all" style={{ width: `${(100 * answered.size) / Math.max(1, total)}%` }} />
      </div>

      <Card>
        <CardContent className="space-y-6 p-6 md:p-8">
          <Prompt q={q} onPlay={play} />

          {q.input === 'choice' && q.options && (
            <div className={cn('grid gap-3', q.type === 'meaning' || q.type === 'tone' ? 'grid-cols-1' : 'grid-cols-2')}>
              {q.options.map((o, i) => {
                const isRight = fb && fb.answerIndex === i;
                const isWrongPick = fb && !fb.correct && fb.answer === String(i);
                return (
                  <button
                    key={i}
                    type="button"
                    disabled={!!fb || answer.isPending}
                    onClick={() => submit(String(i))}
                    className={cn(
                      'flex min-h-14 items-center gap-3 rounded-lg border px-4 py-3 text-left transition-colors',
                      !fb && 'hover:border-primary hover:bg-primary/5',
                      isRight && 'border-success bg-success/10',
                      isWrongPick && 'border-destructive bg-destructive/10',
                      fb && !isRight && !isWrongPick && 'opacity-60',
                    )}
                  >
                    <kbd className="hidden size-6 shrink-0 items-center justify-center rounded border text-xs text-muted-foreground sm:flex">{i + 1}</kbd>
                    <OptionLabel o={o} q={q} />
                    {isRight && <CheckCircle2 className="ml-auto size-5 text-success" />}
                    {isWrongPick && <XCircle className="ml-auto size-5 text-destructive" />}
                  </button>
                );
              })}
            </div>
          )}

          {q.input === 'text' && (
            <form
              className="flex gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                if (fb) next();
                else if (typed.trim()) submit(typed.trim());
              }}
            >
              <Input
                autoFocus
                lang="zh"
                value={typed}
                onChange={(e) => setTyped(e.target.value)}
                disabled={!!fb}
                placeholder={t('exercises.typePlaceholder')}
                className={cn('h-12 text-lg', fb && (fb.correct ? 'border-success' : 'border-destructive'))}
                aria-label={t('exercises.typePlaceholder')}
              />
              {!fb && (
                <Button type="submit" size="lg" disabled={!typed.trim() || answer.isPending}>
                  {t('exercises.check')}
                </Button>
              )}
            </form>
          )}

          {q.input === 'order' && (
            <div className="space-y-4">
              <div lang="zh" className={cn('flex min-h-14 flex-wrap items-center gap-2 rounded-lg border-2 border-dashed p-3', fb && (fb.correct ? 'border-success' : 'border-destructive'))}>
                {picked.map((ti, k) => (
                  <button key={k} type="button" disabled={!!fb} onClick={() => setPicked((p) => p.filter((_, j) => j !== k))} className="rounded-md bg-primary px-3 py-1.5 text-xl text-primary-foreground">
                    {tokens[ti]}
                  </button>
                ))}
                {!picked.length && <span className="text-sm text-muted-foreground">{t('exercises.orderHint')}</span>}
              </div>
              <div lang="zh" className="flex flex-wrap justify-center gap-2">
                {tokens.map((tok, ti) => (
                  <button
                    key={ti}
                    type="button"
                    disabled={picked.includes(ti) || !!fb}
                    onClick={() => setPicked((p) => [...p, ti])}
                    className="rounded-md border bg-card px-3 py-1.5 text-xl transition-colors hover:border-primary disabled:opacity-30"
                  >
                    {tok}
                  </button>
                ))}
              </div>
              {!fb && (
                <div className="flex justify-center gap-2">
                  <Button variant="outline" onClick={() => setPicked((p) => p.slice(0, -1))} disabled={!picked.length}>
                    <Delete /> {t('exercises.undo')}
                  </Button>
                  <Button onClick={() => submit(picked.map((i) => tokens[i]).join(''))} disabled={picked.length !== tokens.length || answer.isPending}>
                    {t('exercises.check')}
                  </Button>
                </div>
              )}
            </div>
          )}

          {fb && (
            <div role="status" className={cn('flex flex-col gap-3 rounded-lg p-4 sm:flex-row sm:items-center sm:justify-between', fb.correct ? 'bg-success/10' : 'bg-destructive/10')}>
              <div className="space-y-0.5">
                <p className={cn('flex items-center gap-2 font-semibold', fb.correct ? 'text-success' : 'text-destructive')}>
                  {fb.correct ? <CheckCircle2 className="size-5" /> : <XCircle className="size-5" />}
                  {fb.correct ? t('exercises.right') : t('exercises.wrong')}
                </p>
                <p className="text-sm">
                  <span lang="zh" className="text-lg">
                    {fb.reveal.sentence ?? (script === 'traditional' && fb.reveal.traditional ? fb.reveal.traditional : fb.reveal.hanzi)}
                  </span>{' '}
                  {fb.reveal.pinyin && !fb.reveal.sentence && <PinyinText pinyin={fb.reveal.pinyin} />}
                </p>
                {fb.reveal.meaning && <p className="text-sm text-muted-foreground">{fb.reveal.meaning}</p>}
              </div>
              <Button onClick={next} autoFocus>
                {current + 1 >= total ? t('exercises.finish') : t('exercises.next')} <ArrowRight />
              </Button>
            </div>
          )}
        </CardContent>
      </Card>
      <p className="mt-3 text-center text-xs text-muted-foreground">{t('exercises.keysHint')}</p>
    </div>
  );
}
