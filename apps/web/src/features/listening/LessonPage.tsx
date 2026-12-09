import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { useTranslation } from 'react-i18next';
import { ArrowLeft, Check, Mic, Pause, Pencil, Play, RotateCcw, Trash2, Volume2 } from 'lucide-react';
import { toast } from 'sonner';
import { diffHanzi, transcriptScore, type ListeningLine } from '@clp/shared';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Badge, Skeleton } from '@/components/ui/misc';
import { ErrorState } from '@/components/common/states';
import { ConfirmDialog } from '@/components/common/ConfirmDialog';
import { PinyinText } from '@/components/chinese/HanziText';
import { RecordCompare } from '@/components/chinese/RecordCompare';
import { useDeleteListeningMaterial, useListeningMaterial, useRecordStudy, useSavePracticeAttempt } from '@/features/skills-api';
import { speak, stopSpeaking } from '@/lib/speech';
import { supabase } from '@/lib/supabase';
import { cn } from '@/lib/utils';
import { useUi } from '@/stores/ui';

type Show = 'none' | 'hanzi' | 'pinyin' | 'all';
const SPEEDS = [0.6, 0.8, 1] as const;

function lineText(l: ListeningLine, script: 'simplified' | 'traditional') {
  return script === 'traditional' && l.traditional ? l.traditional : l.simplified;
}

/** Signed URL for the learner's own recording of the lesson (private bucket). */
function useSignedAudio(path: string | null | undefined) {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    setUrl(null);
    if (!path) return;
    let live = true;
    void supabase.storage
      .from('user-media')
      .createSignedUrl(path, 3600)
      .then(({ data }) => {
        if (live) setUrl(data?.signedUrl ?? null);
      });
    return () => {
      live = false;
    };
  }, [path]);
  return url;
}

export function LessonPage() {
  const { t } = useTranslation();
  const { id } = useParams();
  const navigate = useNavigate();
  const script = useUi((s) => s.script);
  const uiLang = useUi((s) => s.language);
  const lesson = useListeningMaterial(id);
  const saveAttempt = useSavePracticeAttempt();
  const recordStudy = useRecordStudy();
  const del = useDeleteListeningMaterial();
  const audioUrl = useSignedAudio(lesson.data?.audioPath);

  const [tab, setTab] = useState<'listen' | 'dictation' | 'shadow'>('listen');
  const [show, setShow] = useState<Show>('all');
  const [rate, setRate] = useState<number>(0.8);
  const [playing, setPlaying] = useState<number | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const stopRef = useRef(false);
  const startedAt = useRef(new Date());
  const lang = script === 'traditional' ? 'zh-TW' : 'zh-CN';

  // Dictation state
  const [answers, setAnswers] = useState<string[]>([]);
  const [checked, setChecked] = useState<boolean[]>([]);
  const [saved, setSaved] = useState(false);

  const lines = lesson.data?.lines ?? [];
  useEffect(() => {
    setAnswers(lines.map(() => ''));
    setChecked(lines.map(() => false));
    setSaved(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lesson.data?.id, tab]);

  useEffect(
    () => () => {
      stopRef.current = true;
      stopSpeaking();
      const seconds = Math.round((Date.now() - startedAt.current.getTime()) / 1000);
      if (seconds >= 30) recordStudy.mutate({ kind: 'listening', startedAt: startedAt.current.toISOString(), durationSeconds: Math.min(seconds, 4 * 3600), itemsDone: 1 });
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );

  const playLine = useCallback(
    async (i: number) => {
      stopRef.current = false;
      setPlaying(i);
      await speak(lineText(lines[i]!, script), { lang, rate });
      setPlaying((p) => (p === i ? null : p));
    },
    [lines, script, lang, rate],
  );

  const playAll = async () => {
    stopRef.current = false;
    for (let i = 0; i < lines.length; i++) {
      if (stopRef.current) break;
      setPlaying(i);
      await speak(lineText(lines[i]!, script), { lang, rate });
      if (stopRef.current) break;
      await new Promise((r) => setTimeout(r, 350));
    }
    setPlaying(null);
  };
  const stop = () => {
    stopRef.current = true;
    stopSpeaking();
    setPlaying(null);
  };

  if (lesson.isError) return <ErrorState onRetry={() => void lesson.refetch()} />;
  if (lesson.isLoading || !lesson.data) return <Skeleton className="h-96" />;
  const m = lesson.data;

  const scores = lines.map((l, i) => (checked[i] ? transcriptScore(answers[i] ?? '', l.simplified, l.traditional) : null));
  const allChecked = checked.length > 0 && checked.every(Boolean);
  const total = allChecked ? Math.round(scores.reduce<number>((a, s) => a + (s ?? 0), 0) / lines.length) : null;

  const checkLine = (i: number) => {
    setChecked((c) => c.map((v, k) => (k === i ? true : v)));
  };
  const finishDictation = () => {
    if (total === null || saved) return;
    setSaved(true);
    saveAttempt.mutate(
      { kind: 'listening', item: m.title, materialId: m.id, score: total, durationMs: Date.now() - startedAt.current.getTime() },
      { onSuccess: () => toast.success(t('listening.savedScore', { score: total })), onError: () => setSaved(false) },
    );
  };

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1">
          <Button asChild variant="ghost" size="sm" className="-ml-3">
            <Link to="/listening">
              <ArrowLeft /> {t('listening.title')}
            </Link>
          </Button>
          <h1 lang="zh" className="text-2xl font-semibold">
            {m.title}
          </h1>
          {uiLang === 'vi' && m.titleVi && <p className="text-muted-foreground">{m.titleVi}</p>}
          <div className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
            {m.hskLevel && <Badge variant="outline">HSK {m.hskLevel}</Badge>}
            <Badge variant={m.source === 'app' ? 'default' : 'outline'}>{t(`listening.source.${m.source}`)}</Badge>
            {m.bestScore !== null && <span>{t('listening.best', { score: m.bestScore })}</span>}
          </div>
          {m.description && <p className="max-w-2xl text-sm text-muted-foreground">{m.description}</p>}
        </div>
        {m.source === 'user' && (
          <div className="flex gap-2">
            <Button asChild variant="outline" size="sm">
              <Link to={`/listening/${m.id}/edit`}>
                <Pencil /> {t('common.edit')}
              </Link>
            </Button>
            <Button variant="ghost" size="sm" onClick={() => setConfirmDelete(true)} aria-label={t('common.delete')}>
              <Trash2 />
            </Button>
          </div>
        )}
      </div>

      {audioUrl && (
        <Card className="p-4">
          <p className="mb-2 text-sm font-medium">{t('listening.yourAudio')}</p>
          <audio controls src={audioUrl} className="w-full" />
        </Card>
      )}

      <div className="flex flex-wrap items-center gap-2" role="tablist">
        {(['listen', 'dictation', 'shadow'] as const).map((k) => (
          <Button key={k} role="tab" aria-selected={tab === k} variant={tab === k ? 'default' : 'outline'} size="sm" onClick={() => { stop(); setTab(k); }}>
            {t(`listening.mode.${k}`)}
          </Button>
        ))}
        <div className="ml-auto flex items-center gap-1 text-sm">
          <span className="text-muted-foreground">{t('listening.speed')}</span>
          {SPEEDS.map((s) => (
            <Button key={s} size="sm" variant={rate === s ? 'secondary' : 'ghost'} onClick={() => setRate(s)} aria-pressed={rate === s}>
              {s}×
            </Button>
          ))}
        </div>
      </div>

      {tab === 'listen' && (
        <Card className="space-y-4 p-4 md:p-6">
          <div className="flex flex-wrap items-center gap-2">
            {playing === null ? (
              <Button onClick={() => void playAll()}>
                <Play /> {t('listening.playAll')}
              </Button>
            ) : (
              <Button variant="secondary" onClick={stop}>
                <Pause /> {t('listening.stop')}
              </Button>
            )}
            <div className="ml-auto flex flex-wrap gap-1 text-sm">
              <span className="self-center text-muted-foreground">{t('listening.transcript')}</span>
              {(['none', 'hanzi', 'pinyin', 'all'] as const).map((s) => (
                <Button key={s} size="sm" variant={show === s ? 'secondary' : 'ghost'} onClick={() => setShow(s)} aria-pressed={show === s}>
                  {t(`listening.show.${s}`)}
                </Button>
              ))}
            </div>
          </div>
          <ol className="space-y-2">
            {lines.map((l, i) => (
              <li
                key={i}
                className={cn('flex gap-3 rounded-lg border p-3 transition-colors', playing === i ? 'border-primary bg-accent/50' : 'border-transparent hover:bg-muted/50')}
              >
                <Button variant="ghost" size="icon-sm" onClick={() => void playLine(i)} aria-label={t('listening.playLine', { n: i + 1 })}>
                  <Volume2 />
                </Button>
                <div className="min-w-0 flex-1 space-y-0.5">
                  {show === 'none' ? (
                    <p className="text-sm text-muted-foreground">{t('listening.lineHidden', { n: i + 1 })}</p>
                  ) : (
                    <>
                      <p lang={lang} className="text-xl leading-relaxed">
                        {l.speaker && <span className="mr-2 text-sm font-medium text-muted-foreground">{l.speaker}:</span>}
                        {lineText(l, script)}
                      </p>
                      {(show === 'pinyin' || show === 'all') && l.pinyin && <PinyinText pinyin={l.pinyin} className="text-sm" />}
                      {show === 'all' && (uiLang === 'en' ? l.en : l.vi) && <p className="text-sm text-muted-foreground">{uiLang === 'en' ? l.en : l.vi}</p>}
                    </>
                  )}
                </div>
              </li>
            ))}
          </ol>
        </Card>
      )}

      {tab === 'dictation' && (
        <Card className="space-y-4 p-4 md:p-6">
          <p className="text-sm text-muted-foreground">{t('listening.dictationHelp')}</p>
          <ol className="space-y-4">
            {lines.map((l, i) => {
              const diff = checked[i] ? diffHanzi(answers[i] ?? '', lineText(l, script)) : null;
              return (
                <li key={i} className="space-y-2">
                  <div className="flex items-center gap-2">
                    <Button variant="outline" size="icon-sm" onClick={() => void playLine(i)} aria-label={t('listening.playLine', { n: i + 1 })}>
                      <Volume2 />
                    </Button>
                    <Input
                      lang="zh"
                      value={answers[i] ?? ''}
                      disabled={checked[i]}
                      onChange={(e) => setAnswers((a) => a.map((v, k) => (k === i ? e.target.value : v)))}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' && !checked[i]) checkLine(i);
                      }}
                      placeholder={t('listening.typeWhatYouHear', { n: i + 1 })}
                      aria-label={t('listening.typeWhatYouHear', { n: i + 1 })}
                    />
                    {!checked[i] && (
                      <Button size="sm" variant="secondary" onClick={() => checkLine(i)}>
                        <Check /> {t('listening.check')}
                      </Button>
                    )}
                    {scores[i] !== null && <span className={cn('w-12 text-right text-sm font-medium tabular-nums', scores[i]! >= 80 ? 'text-success' : 'text-warning')}>{scores[i]}%</span>}
                  </div>
                  {diff && (
                    <div className="ml-10 space-y-0.5">
                      <p lang={lang} className="text-lg">
                        {diff.map((d, k) => (
                          <span key={k} className={cn(!d.ok && 'rounded bg-destructive/15 text-destructive')}>
                            {d.char}
                          </span>
                        ))}
                      </p>
                      {l.pinyin && <PinyinText pinyin={l.pinyin} className="text-sm" />}
                      {(uiLang === 'en' ? l.en : l.vi) && <p className="text-sm text-muted-foreground">{uiLang === 'en' ? l.en : l.vi}</p>}
                    </div>
                  )}
                </li>
              );
            })}
          </ol>
          <div className="flex flex-wrap items-center gap-3 border-t pt-4">
            {total !== null ? (
              <>
                <p className="text-lg font-semibold">{t('listening.totalScore', { score: total })}</p>
                {!saved && <Button onClick={finishDictation}>{t('listening.saveScore')}</Button>}
                <Button variant="outline" onClick={() => { setAnswers(lines.map(() => '')); setChecked(lines.map(() => false)); setSaved(false); }}>
                  <RotateCcw /> {t('listening.tryAgain')}
                </Button>
              </>
            ) : (
              <p className="text-sm text-muted-foreground">{t('listening.checkedCount', { done: checked.filter(Boolean).length, total: lines.length })}</p>
            )}
          </div>
        </Card>
      )}

      {tab === 'shadow' && (
        <Card className="space-y-4 p-4 md:p-6">
          <p className="flex items-center gap-2 text-sm text-muted-foreground">
            <Mic className="size-4" /> {t('listening.shadowHelp')}
          </p>
          <ol className="space-y-5">
            {lines.map((l, i) => (
              <li key={i} className="space-y-2 border-b pb-4 last:border-0">
                <p lang={lang} className="text-xl">
                  {lineText(l, script)}
                </p>
                {l.pinyin && <PinyinText pinyin={l.pinyin} className="text-sm" />}
                <RecordCompare
                  text={lineText(l, script)}
                  lang={lang}
                  rate={rate}
                  compact
                  onRecorded={({ heard }) =>
                    saveAttempt.mutate({ kind: 'pronunciation', item: l.simplified, materialId: m.id, answer: heard, durationMs: 0 })
                  }
                />
              </li>
            ))}
          </ol>
        </Card>
      )}

      <ConfirmDialog
        open={confirmDelete}
        onOpenChange={setConfirmDelete}
        title={t('listening.deleteTitle')}
        description={t('listening.deleteBody')}
        confirmLabel={t('common.delete')}
        pending={del.isPending}
        onConfirm={() =>
          del.mutate(m.id, {
            onSuccess: () => {
              toast.success(t('common.deleted'));
              navigate('/listening');
            },
          })
        }
      />
    </div>
  );
}
