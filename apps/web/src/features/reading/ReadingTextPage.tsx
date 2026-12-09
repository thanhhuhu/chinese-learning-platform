import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { useTranslation } from 'react-i18next';
import { ArrowLeft, CheckCircle2, Languages, Pause, Pencil, Play, RotateCcw, Trash2, Type, Volume2, XCircle } from 'lucide-react';
import { toast } from 'sonner';
import { zhuyinOf, type GlossaryItem, type ReadingResult, type ReadingSentence, type ReadingToken } from '@clp/shared';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge, Skeleton, Switch } from '@/components/ui/misc';
import { ErrorState } from '@/components/common/states';
import { ConfirmDialog } from '@/components/common/ConfirmDialog';
import { useCompleteReading, useDeleteReadingMaterial, useReadingMaterial } from '@/features/content-api';
import { useRecordStudy } from '@/features/skills-api';
import { speak, stopSpeaking } from '@/lib/speech';
import { cn } from '@/lib/utils';
import { useUi } from '@/stores/ui';
import { WordPanel, type SelectedWord } from './WordPanel';

const HAN = /\p{Script=Han}/u;

function Token({
  tok, script, ruby, phonetic, selected, glossary, onSelect,
}: {
  tok: ReadingToken;
  script: 'simplified' | 'traditional';
  ruby: boolean;
  phonetic: 'pinyin' | 'zhuyin' | 'both';
  selected: boolean;
  glossary: boolean;
  onSelect: () => void;
}) {
  const text = script === 'traditional' ? (tok.tt ?? tok.t) : tok.t;
  if (!HAN.test(tok.t)) return <span>{text}</span>;
  const reading = tok.p ? (phonetic === 'pinyin' ? tok.p : phonetic === 'zhuyin' ? zhuyinOf(tok.p) : `${tok.p} ${zhuyinOf(tok.p)}`) : '';
  return (
    <button
      type="button"
      onClick={onSelect}
      aria-pressed={selected}
      className={cn(
        'rounded-sm px-px align-baseline transition-colors hover:bg-accent focus-visible:outline-2 focus-visible:outline-ring',
        selected && 'bg-primary/15 text-primary',
        glossary && 'underline decoration-primary/50 decoration-dotted underline-offset-[6px]',
      )}
    >
      {ruby && reading ? (
        <ruby style={{ rubyAlign: 'center' }}>
          {text}
          <rt className="text-[0.45em] font-normal text-muted-foreground">{reading}</rt>
        </ruby>
      ) : (
        text
      )}
    </button>
  );
}

/** Keeps punctuation on the same line as the word before it (and opening quotes with the word after). */
function groupTokens(tokens: ReadingToken[]): { tok: ReadingToken; k: number }[][] {
  const groups: { tok: ReadingToken; k: number }[][] = [];
  let pendingOpen: { tok: ReadingToken; k: number }[] = [];
  tokens.forEach((tok, k) => {
    if (HAN.test(tok.t) || /[A-Za-z0-9]/.test(tok.t)) {
      groups.push([...pendingOpen, { tok, k }]);
      pendingOpen = [];
    } else if (/^[“‘「『（(《]+$/.test(tok.t.trim())) {
      pendingOpen.push({ tok, k });
    } else if (groups.length) {
      groups[groups.length - 1]!.push({ tok, k });
    } else {
      pendingOpen.push({ tok, k });
    }
  });
  if (pendingOpen.length) groups.push(pendingOpen);
  return groups;
}

export function ReadingTextPage() {
  const { t } = useTranslation();
  const { id } = useParams();
  const navigate = useNavigate();
  const script = useUi((s) => s.script);
  const phonetic = useUi((s) => s.phonetic);
  const uiLang = useUi((s) => s.language);
  const text = useReadingMaterial(id);
  const complete = useCompleteReading(id ?? '');
  const recordStudy = useRecordStudy();
  const del = useDeleteReadingMaterial();

  const [ruby, setRuby] = useState(true);
  const [translate, setTranslate] = useState(false);
  const [size, setSize] = useState(1);
  const [selected, setSelected] = useState<{ key: string; word: SelectedWord } | null>(null);
  const [playing, setPlaying] = useState<number | null>(null);
  const [answers, setAnswers] = useState<number[]>([]);
  const [result, setResult] = useState<ReadingResult | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const stopRef = useRef(false);
  const startedAt = useRef(new Date());
  const lang = script === 'traditional' ? 'zh-TW' : 'zh-CN';

  const m = text.data;
  useEffect(() => {
    setAnswers((m?.questions ?? []).map(() => -1));
    setResult(null);
    startedAt.current = new Date();
  }, [m?.id, m?.questions]);
  useEffect(() => () => stopSpeaking(), []);

  const glossary = useMemo(() => new Map((m?.glossary ?? []).map((g) => [g.simplified, g])), [m?.glossary]);
  const paragraphs = useMemo(() => {
    const out: { s: ReadingSentence; i: number }[][] = [];
    (m?.sentences ?? []).forEach((s, i) => (out[s.para] ??= []).push({ s, i }));
    return out.filter(Boolean);
  }, [m?.sentences]);

  if (text.isError) return <ErrorState onRetry={() => void text.refetch()} />;
  if (text.isLoading || !m) return <Skeleton className="h-96" />;

  const sentenceText = (s: ReadingSentence) => (script === 'traditional' ? s.traditional : s.simplified);
  const translation = (s: ReadingSentence) => (uiLang === 'en' ? (s.en ?? s.vi) : (s.vi ?? s.en));
  const subtitle = uiLang === 'en' ? m.titleEn : m.titleVi;

  const playFrom = async (start: number) => {
    stopRef.current = false;
    for (let i = start; i < m.sentences.length; i++) {
      if (stopRef.current) break;
      setPlaying(i);
      await speak(sentenceText(m.sentences[i]!), { lang, rate: 0.9 });
    }
    setPlaying(null);
  };
  const stop = () => {
    stopRef.current = true;
    stopSpeaking();
    setPlaying(null);
  };

  const finish = () => {
    complete.mutate(answers, {
      onSuccess: (r) => {
        setResult(r);
        const seconds = Math.round((Date.now() - startedAt.current.getTime()) / 1000);
        if (seconds > 5) {
          recordStudy.mutate({ kind: 'reading', startedAt: startedAt.current.toISOString(), durationSeconds: Math.min(seconds, 4 * 3600), itemsDone: 1 });
        }
        toast.success(r.score === null ? t('reading.markedRead') : t('reading.quizScore', { score: r.score }));
      },
      onError: (e) => toast.error(e.message),
    });
  };

  const selectedGlossary: GlossaryItem | null = selected ? (glossary.get(selected.word.simplified) ?? null) : null;

  return (
    <div className="pb-24 lg:pb-0">
      <Button variant="ghost" size="sm" asChild className="-ml-2 mb-2">
        <Link to="/reading">
          <ArrowLeft /> {t('reading.title')}
        </Link>
      </Button>
      <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h1 lang="zh" className="text-2xl font-semibold">
            {m.title}
          </h1>
          {subtitle && <p className="text-muted-foreground">{subtitle}</p>}
          <div className="mt-2 flex flex-wrap gap-2 text-xs text-muted-foreground">
            {m.hskLevel && <Badge variant="outline">HSK {m.hskLevel}</Badge>}
            <span>{t('reading.chars', { count: m.charCount })}</span>
            {m.timesRead > 0 && <span>· {t('reading.timesRead', { count: m.timesRead })}</span>}
          </div>
        </div>
        {m.source === 'user' && (
          <div className="flex gap-2">
            <Button variant="outline" size="sm" asChild>
              <Link to={`/reading/${m.id}/edit`}>
                <Pencil /> {t('common.edit')}
              </Link>
            </Button>
            <Button variant="outline" size="sm" onClick={() => setConfirmDelete(true)}>
              <Trash2 /> {t('common.delete')}
            </Button>
          </div>
        )}
      </div>

      {/* Toolbar */}
      <div className="sticky top-14 z-10 -mx-1 mb-4 flex flex-wrap items-center gap-x-4 gap-y-2 rounded-lg border bg-card/95 px-3 py-2 text-sm backdrop-blur">
        <label className="flex items-center gap-2">
          <Switch checked={ruby} onCheckedChange={setRuby} /> {t('reading.showPinyin')}
        </label>
        <label className="flex items-center gap-2">
          <Switch checked={translate} onCheckedChange={setTranslate} /> <Languages className="size-4" /> {t('reading.showTranslation')}
        </label>
        <div className="flex items-center gap-1" role="group" aria-label={t('reading.textSize')}>
          <Type className="size-4 text-muted-foreground" />
          {[0.9, 1, 1.2].map((s) => (
            <Button key={s} size="sm" variant={size === s ? 'secondary' : 'ghost'} onClick={() => setSize(s)} aria-pressed={size === s}>
              {s === 0.9 ? 'A−' : s === 1 ? 'A' : 'A+'}
            </Button>
          ))}
        </div>
        <div className="ml-auto">
          {playing === null ? (
            <Button size="sm" variant="outline" onClick={() => void playFrom(0)}>
              <Play /> {t('reading.readAloud')}
            </Button>
          ) : (
            <Button size="sm" variant="outline" onClick={stop}>
              <Pause /> {t('reading.stop')}
            </Button>
          )}
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_300px]">
        <div className="space-y-6">
          <Card>
            <CardContent className="space-y-5 p-5 md:p-8">
              <p className="text-xs text-muted-foreground">{t('reading.tapHint')}</p>
              {paragraphs.map((para, pi) => (
                <p
                  key={pi}
                  lang={script === 'traditional' ? 'zh-Hant' : 'zh-Hans'}
                  className={cn('leading-[2.6]', translate && 'space-y-3')}
                  style={{ fontSize: `${1.35 * size}rem` }}
                >
                  {para.map(({ s, i }) => (
                    <span key={i} className={cn(translate ? 'block' : 'inline', playing === i && 'rounded bg-warning/15')}>
                      {groupTokens(s.tokens).map((group, gi, groups) => (
                        <span key={gi} className="whitespace-nowrap">
                          {group.map(({ tok, k }) => {
                            const key = `${i}:${k}`;
                            return (
                              <Token
                                key={k}
                                tok={tok}
                                script={script}
                                ruby={ruby}
                                phonetic={phonetic}
                                glossary={glossary.has(tok.t)}
                                selected={selected?.key === key}
                                onSelect={() => setSelected({ key, word: { simplified: tok.t, traditional: tok.tt ?? tok.t, pinyin: tok.p } })}
                              />
                            );
                          })}
                          {gi === groups.length - 1 && (
                            <button
                              type="button"
                              onClick={() => (playing === i ? stop() : void speak(sentenceText(s), { lang, rate: 0.9 }))}
                              className="mx-1 inline-flex size-6 items-center justify-center rounded-full align-middle text-muted-foreground hover:bg-muted hover:text-foreground"
                              aria-label={t('reading.playSentence')}
                            >
                              <Volume2 className="size-3.5" />
                            </button>
                          )}
                        </span>
                      ))}
                      {translate && translation(s) && (
                        <span lang={uiLang} className="block text-sm leading-normal text-muted-foreground" style={{ fontSize: '0.875rem' }}>
                          {translation(s)}
                        </span>
                      )}
                    </span>
                  ))}
                </p>
              ))}
            </CardContent>
          </Card>

          {/* Quiz or "mark as read" */}
          <Card>
            <CardHeader>
              <CardTitle>{m.questions.length ? t('reading.quizTitle') : t('reading.doneTitle')}</CardTitle>
            </CardHeader>
            <CardContent className="space-y-5">
              {m.questions.map((q, qi) => (
                <fieldset key={qi} className="space-y-2">
                  <legend className="font-medium">
                    {qi + 1}. {uiLang === 'en' ? q.en : q.vi}
                  </legend>
                  <div className="grid gap-2 sm:grid-cols-3">
                    {q.options.map((o, oi) => {
                      const r = result?.results[qi];
                      const isAnswer = r && r.answer === oi;
                      const chosenWrong = r && answers[qi] === oi && !r.correct;
                      return (
                        <label
                          key={oi}
                          className={cn(
                            'flex cursor-pointer items-center gap-2 rounded-md border px-3 py-2 text-sm transition-colors',
                            answers[qi] === oi && !r && 'border-primary bg-primary/5',
                            isAnswer && 'border-success bg-success/10',
                            chosenWrong && 'border-destructive bg-destructive/10',
                            r && 'cursor-default',
                          )}
                        >
                          <input
                            type="radio"
                            name={`q${qi}`}
                            className="accent-[var(--color-primary)]"
                            checked={answers[qi] === oi}
                            disabled={!!result}
                            onChange={() => setAnswers((a) => a.map((x, k) => (k === qi ? oi : x)))}
                          />
                          {o}
                          {isAnswer && <CheckCircle2 className="ml-auto size-4 text-success" />}
                          {chosenWrong && <XCircle className="ml-auto size-4 text-destructive" />}
                        </label>
                      );
                    })}
                  </div>
                </fieldset>
              ))}
              {result ? (
                <div className="flex flex-wrap items-center gap-3">
                  {result.score !== null && (
                    <Badge variant={result.score >= 80 ? 'success' : 'warning'} className="text-sm">
                      {t('reading.quizScore', { score: result.score })}
                    </Badge>
                  )}
                  <Button variant="outline" size="sm" onClick={() => { setResult(null); setAnswers(m.questions.map(() => -1)); }}>
                    <RotateCcw /> {t('reading.again')}
                  </Button>
                  <Button size="sm" variant="ghost" onClick={() => navigate('/reading')}>
                    {t('reading.backToList')}
                  </Button>
                </div>
              ) : (
                <Button onClick={finish} disabled={complete.isPending || (m.questions.length > 0 && answers.some((a) => a < 0))}>
                  <CheckCircle2 /> {m.questions.length ? t('reading.submit') : t('reading.markRead')}
                </Button>
              )}
            </CardContent>
          </Card>
        </div>

        {/* Word panel: sticky on wide screens, a bottom sheet on phones */}
        <aside className="space-y-4">
          <div className="hidden lg:sticky lg:top-32 lg:block">
            <Card>
              <CardContent className="p-4">
                {selected ? (
                  <WordPanel key={selected.key} word={selected.word} glossary={selectedGlossary} onClose={() => setSelected(null)} />
                ) : (
                  <p className="text-sm text-muted-foreground">{t('reading.panelEmpty')}</p>
                )}
              </CardContent>
            </Card>
            {m.glossary.length > 0 && (
              <Card className="mt-4">
                <CardHeader>
                  <CardTitle>{t('reading.glossary')}</CardTitle>
                </CardHeader>
                <CardContent>
                  <ul className="space-y-2 text-sm">
                    {m.glossary.map((g) => (
                      <li key={g.simplified} className="flex gap-2">
                        <button
                          type="button"
                          lang="zh"
                          className="shrink-0 font-medium text-primary hover:underline"
                          onClick={() => setSelected({ key: `g:${g.simplified}`, word: { simplified: g.simplified, traditional: g.traditional, pinyin: g.pinyin } })}
                        >
                          {script === 'traditional' ? g.traditional : g.simplified}
                        </button>
                        <span className="text-muted-foreground">{g.pinyin}</span>
                        <span className="ml-auto text-right">{uiLang === 'en' ? g.en : g.vi}</span>
                      </li>
                    ))}
                  </ul>
                </CardContent>
              </Card>
            )}
          </div>
        </aside>
      </div>

      {selected && (
        <div className="fixed inset-x-0 bottom-16 z-30 border-t bg-card p-4 shadow-lg lg:hidden">
          <WordPanel key={selected.key} word={selected.word} glossary={selectedGlossary} onClose={() => setSelected(null)} />
        </div>
      )}

      <ConfirmDialog
        open={confirmDelete}
        onOpenChange={setConfirmDelete}
        title={t('reading.deleteTitle')}
        description={t('common.deleteConfirm')}
        pending={del.isPending}
        onConfirm={() =>
          del.mutate(m.id, {
            onSuccess: () => {
              toast.success(t('common.deleted'));
              navigate('/reading');
            },
          })
        }
      />
    </div>
  );
}
