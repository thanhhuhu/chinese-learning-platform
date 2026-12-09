import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { useTranslation } from 'react-i18next';
import { ArrowLeft, BookOpen, Dumbbell, Layers, PenLine, Plus, SpellCheck } from 'lucide-react';
import { toast } from 'sonner';
import type { ExamSystem } from '@clp/shared';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge, Skeleton } from '@/components/ui/misc';
import { ErrorState } from '@/components/common/states';
import { HanziText, Phonetics } from '@/components/chinese/HanziText';
import { StatusBadge } from '@/components/chinese/badges';
import { AudioButton } from '@/components/chinese/AudioButton';
import { useAddPathWords, usePathLevel, useStartExercise } from '@/features/content-api';
import { ApiRequestError } from '@/lib/api';
import { cn } from '@/lib/utils';
import { useUi } from '@/stores/ui';
import { levelName, ProgressBar } from './PathsPage';

export function PathLevelPage() {
  const { t } = useTranslation();
  const { system, level } = useParams();
  const navigate = useNavigate();
  const lang = useUi((s) => s.language);
  const [unit, setUnit] = useState<number | undefined>(undefined);
  const data = usePathLevel(system, level, unit);
  const add = useAddPathWords(system ?? '', level ?? '');
  const start = useStartExercise();

  if (data.isError) return <ErrorState message={data.error instanceof ApiRequestError && data.error.status === 404 ? t('paths.noSuchLevel') : undefined} onRetry={() => void data.refetch()} />;
  if (data.isLoading || !data.data) return <Skeleton className="h-96" />;
  const d = data.data;
  const sys = d.system as ExamSystem;
  const current = d.units.find((u) => u.index === d.unit);
  const inVocab = d.units.reduce((n, u) => n + u.inVocabulary, 0);
  const mastered = d.units.reduce((n, u) => n + u.mastered, 0);
  const hasMeanings = d.words.some((w) => w.meaningEn);

  const addUnit = (createDeck: boolean) =>
    add.mutate(
      { unit: d.unit, createDeck },
      {
        onSuccess: (r) => {
          toast.success(t('paths.added', { added: r.added, existing: r.existing }));
          if (r.deck) toast.success(t('paths.deckReady', { count: r.deck.created }), { action: { label: t('paths.openDeck'), onClick: () => navigate(`/flashcards/decks/${r.deck!.id}`) } });
        },
        onError: (e) => toast.error(e.message),
      },
    );
  const practise = () =>
    start.mutate(
      { source: 'path', sourceRef: `${sys}:${d.level}:${d.unit}`, types: hasMeanings ? ['meaning', 'reverse', 'pinyin', 'tone', 'listen'] : ['pinyin', 'tone', 'listen'], count: 12 },
      {
        onSuccess: (s) => navigate(`/exercises/session/${s.id}`),
        onError: (e) => toast.error(e instanceof ApiRequestError && e.code === 'not_enough_content' ? t('exercises.notEnough') : e.message),
      },
    );
  const writeUnit = () => {
    const chars = [...new Set(d.words.flatMap((w) => [...w.simplified].filter((c) => /\p{Script=Han}/u.test(c))))].join('');
    navigate(`/writing/session?chars=${encodeURIComponent(chars.slice(0, 40))}&mode=guided`);
  };

  return (
    <div>
      <Button variant="ghost" size="sm" asChild className="-ml-2 mb-2">
        <Link to="/paths">
          <ArrowLeft /> {t('paths.title')}
        </Link>
      </Button>
      <div className="mb-6 flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
        <div>
          <p className="text-sm font-medium text-muted-foreground">{t(`paths.system.${sys}`)}</p>
          <h1 lang={sys === 'tocfl' ? 'zh-Hant' : undefined} className="text-2xl font-semibold">
            {levelName(sys, d.level, t)}
          </h1>
          <p className="text-sm text-muted-foreground">
            {t('paths.words', { count: d.total })} · {t('paths.units', { count: d.units.length, size: d.unitSize })}
          </p>
        </div>
        <div className="w-full max-w-sm space-y-1.5">
          <ProgressBar total={d.total} inVocabulary={inVocab} mastered={mastered} className="h-2.5" />
          <div className="flex justify-between text-xs text-muted-foreground tabular-nums">
            <span>{t('paths.inVocab', { count: inVocab, pct: d.total ? Math.round((100 * inVocab) / d.total) : 0 })}</span>
            <span>{t('paths.masteredCount', { count: mastered })}</span>
          </div>
        </div>
      </div>

      {/* Units */}
      <nav aria-label={t('paths.unitsLabel')} className="mb-6 flex gap-2 overflow-x-auto pb-2">
        {d.units.map((u) => {
          const complete = u.inVocabulary === u.total;
          return (
            <button
              key={u.index}
              type="button"
              onClick={() => setUnit(u.index)}
              aria-current={u.index === d.unit}
              className={cn(
                'flex w-20 shrink-0 flex-col items-center gap-1 rounded-lg border px-2 py-2 text-xs transition-colors',
                u.index === d.unit ? 'border-primary bg-primary/5' : 'hover:bg-muted',
              )}
            >
              <span className="font-semibold">{t('paths.unit', { n: u.index })}</span>
              <ProgressBar total={u.total} inVocabulary={u.inVocabulary} mastered={u.mastered} className="h-1.5 w-full" />
              <span className={cn('tabular-nums', complete ? 'text-success' : 'text-muted-foreground')}>
                {u.inVocabulary}/{u.total}
              </span>
            </button>
          );
        })}
      </nav>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_320px]">
        <Card>
          <CardHeader className="flex-row flex-wrap items-center justify-between gap-3">
            <CardTitle>
              {t('paths.unit', { n: d.unit })}{' '}
              {current && (
                <span className="text-sm font-normal text-muted-foreground">
                  · {t('paths.inVocab', { count: current.inVocabulary, pct: Math.round((100 * current.inVocabulary) / current.total) })}
                </span>
              )}
            </CardTitle>
            <div className="flex flex-wrap gap-2">
              <Button size="sm" onClick={() => addUnit(false)} disabled={add.isPending || current?.inVocabulary === current?.total}>
                <Plus /> {t('paths.addUnit')}
              </Button>
              <Button size="sm" variant="outline" onClick={() => addUnit(true)} disabled={add.isPending}>
                <Layers /> {t('paths.addWithDeck')}
              </Button>
              <Button size="sm" variant="outline" onClick={practise} disabled={start.isPending}>
                <Dumbbell /> {t('paths.practise')}
              </Button>
              <Button size="sm" variant="ghost" onClick={writeUnit}>
                <PenLine /> {t('paths.write')}
              </Button>
            </div>
          </CardHeader>
          <CardContent>
            <ul className="divide-y">
              {d.words.map((w) => (
                <li key={w.id} className="flex items-center gap-3 py-2.5">
                  <span className="w-8 shrink-0 text-right text-xs text-muted-foreground tabular-nums">{w.position + 1}</span>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-baseline gap-x-3">
                      {w.vocabularyId ? (
                        <Link to={`/vocabulary/${w.vocabularyId}`} className="text-xl hover:text-primary">
                          <HanziText simplified={w.simplified} traditional={w.traditional} pinyin={w.pinyin} />
                        </Link>
                      ) : (
                        <HanziText simplified={w.simplified} traditional={w.traditional} pinyin={w.pinyin} className="text-xl" />
                      )}
                      <Phonetics pinyin={w.pinyin} zhuyin={w.zhuyin} className="text-sm" />
                      {w.partOfSpeech && <span className="text-xs text-muted-foreground">{w.partOfSpeech}</span>}
                    </div>
                    {w.meaningEn && (
                      <p lang="en" className="truncate text-sm text-muted-foreground" title={w.meaningEn}>
                        {w.meaningEn}
                      </p>
                    )}
                  </div>
                  <AudioButton text={w.simplified} slow={false} />
                  {w.status ? <StatusBadge status={w.status} /> : <Badge variant="outline">{t('paths.notAdded')}</Badge>}
                </li>
              ))}
            </ul>
            {!hasMeanings && <p className="mt-3 text-xs text-muted-foreground">{t('paths.noMeanings')}</p>}
            {hasMeanings && lang === 'vi' && <p className="mt-3 text-xs text-muted-foreground">{t('paths.englishMeanings')}</p>}
          </CardContent>
        </Card>

        <div className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <SpellCheck className="size-4" /> {t('paths.grammar')}
              </CardTitle>
            </CardHeader>
            <CardContent>
              {d.grammar.length ? (
                <ul className="space-y-2 text-sm">
                  {d.grammar.map((g) => (
                    <li key={g.slug} className="flex items-center justify-between gap-2">
                      <Link to={`/grammar/${g.slug}`} className="hover:text-primary">
                        <span lang="zh" className="font-medium">
                          {g.titleZh}
                        </span>{' '}
                        <span className="text-muted-foreground">{lang === 'en' ? g.titleEn : g.titleVi}</span>
                      </Link>
                      {g.status === 'known' && <Badge variant="success">✓</Badge>}
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-sm text-muted-foreground">{t('paths.noGrammar')}</p>
              )}
              {sys === 'tocfl' && <p className="mt-3 text-xs text-muted-foreground">{t('paths.tocflGrammarNote')}</p>}
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <BookOpen className="size-4" /> {t('paths.reading')}
              </CardTitle>
            </CardHeader>
            <CardContent>
              {d.reading.length ? (
                <ul className="space-y-2 text-sm">
                  {d.reading.map((r) => (
                    <li key={r.id} className="flex items-center justify-between gap-2">
                      <Link to={`/reading/${r.id}`} className="hover:text-primary">
                        <span lang="zh" className="font-medium">
                          {r.title}
                        </span>{' '}
                        <span className="text-muted-foreground">{lang === 'en' ? r.titleEn : r.titleVi}</span>
                      </Link>
                      {r.timesRead > 0 && <Badge variant="success">✓</Badge>}
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-sm text-muted-foreground">{t('paths.noReading')}</p>
              )}
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
