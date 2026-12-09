import { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router';
import { useTranslation } from 'react-i18next';
import { Dumbbell, History, ListChecks, Play, Target, TrendingDown } from 'lucide-react';
import { toast } from 'sonner';
import { WORD_EXERCISE_TYPES, type ExerciseSessionSummary, type ExerciseSource, type ExerciseType } from '@clp/shared';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Label, NativeSelect } from '@/components/ui/input';
import { Badge, Skeleton } from '@/components/ui/misc';
import { EmptyState, PageHeader, StatCard } from '@/components/common/states';
import { useExerciseOverview, useExerciseSessions, useStartExercise } from '@/features/content-api';
import { useDecks } from '@/features/flashcards/api';
import { useCollections } from '@/features/vocabulary/api';
import { ApiRequestError } from '@/lib/api';
import { formatWhen } from '@/lib/interval';
import { cn } from '@/lib/utils';
import { useUi } from '@/stores/ui';

const SOURCES: ExerciseSource[] = ['vocabulary', 'deck', 'collection', 'weak', 'grammar'];
const COUNTS = [8, 12, 20, 30];
const DEFAULT_TYPES: ExerciseType[] = ['meaning', 'reverse', 'pinyin', 'fill', 'listen'];

/** Session title for display: data names stay as they are; built-in sources are translated. */
export function sessionTitle(s: Pick<ExerciseSessionSummary, 'source' | 'title'>, t: (k: string) => string) {
  if (s.source === 'vocabulary' || s.source === 'weak') return t(`exercises.source.${s.source}`);
  if (s.source === 'grammar') return `${t('exercises.source.grammar')} · ${s.title}`;
  return s.title;
}

export function ExercisesPage() {
  const { t } = useTranslation();
  const lang = useUi((s) => s.language);
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const overview = useExerciseOverview();
  const sessions = useExerciseSessions(10);
  const decks = useDecks();
  const collections = useCollections();
  const start = useStartExercise();

  const initialSource = (SOURCES.includes(params.get('source') as ExerciseSource) ? params.get('source') : 'vocabulary') as ExerciseSource;
  const [source, setSource] = useState<ExerciseSource>(initialSource);
  const [ref, setRef] = useState(params.get('ref') ?? '');
  const [grammarLevel, setGrammarLevel] = useState('1');
  const [types, setTypes] = useState<ExerciseType[]>(DEFAULT_TYPES);
  const [count, setCount] = useState(12);
  const o = overview.data;

  const toggle = (type: ExerciseType) => setTypes((ts) => (ts.includes(type) ? ts.filter((x) => x !== type) : [...ts, type]));
  const needsRef = source === 'deck' || source === 'collection';
  const canStart = (!needsRef || !!ref) && (source === 'grammar' || types.length > 0);

  const go = () => {
    const sourceRef = source === 'grammar' ? `level:${grammarLevel}` : needsRef ? ref : undefined;
    start.mutate(
      { source, sourceRef, types: source === 'grammar' ? ['order', 'fill'] : types, count },
      {
        onSuccess: (s) => navigate(`/exercises/session/${s.id}`),
        onError: (e) =>
          toast.error(e instanceof ApiRequestError && e.code === 'not_enough_content' ? t('exercises.notEnough') : e.message),
      },
    );
  };

  return (
    <div>
      <PageHeader title={t('exercises.title')} description={t('exercises.subtitle')} />

      <div className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
        {overview.isLoading ? (
          Array.from({ length: 4 }, (_, i) => <Skeleton key={i} className="h-24" />)
        ) : (
          <>
            <StatCard icon={ListChecks} label={t('exercises.statSessions')} value={o?.sessions ?? 0} />
            <StatCard icon={Dumbbell} tone="warning" label={t('exercises.statQuestions')} value={o?.questions ?? 0} hint={t('exercises.last30')} />
            <StatCard icon={Target} tone="success" label={t('exercises.statAccuracy')} value={o?.accuracy !== null && o?.accuracy !== undefined ? `${o.accuracy}%` : '—'} hint={t('exercises.last30')} />
            <StatCard icon={History} tone="muted" label={t('exercises.stat7')} value={o?.last7Days ?? 0} />
          </>
        )}
      </div>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_340px]">
        <Card>
          <CardHeader>
            <CardTitle>{t('exercises.newSession')}</CardTitle>
            <CardDescription>{t('exercises.newSessionHint')}</CardDescription>
          </CardHeader>
          <CardContent className="space-y-5">
            <fieldset className="space-y-2">
              <legend className="text-sm font-medium">{t('exercises.from')}</legend>
              <div className="flex flex-wrap gap-2">
                {SOURCES.map((s) => (
                  <button
                    key={s}
                    type="button"
                    aria-pressed={source === s}
                    onClick={() => {
                      setSource(s);
                      setRef('');
                    }}
                    className={cn('rounded-full border px-3 py-1.5 text-sm transition-colors', source === s ? 'border-primary bg-primary text-primary-foreground' : 'hover:bg-muted')}
                  >
                    {t(`exercises.source.${s}`)}
                  </button>
                ))}
              </div>
              {source === 'deck' && (
                <NativeSelect value={ref} onChange={(e) => setRef(e.target.value)} aria-label={t('exercises.pickDeck')}>
                  <option value="">{t('exercises.pickDeck')}</option>
                  {(decks.data ?? []).map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.name}
                    </option>
                  ))}
                </NativeSelect>
              )}
              {source === 'collection' && (
                <NativeSelect value={ref} onChange={(e) => setRef(e.target.value)} aria-label={t('exercises.pickCollection')}>
                  <option value="">{t('exercises.pickCollection')}</option>
                  {(collections.data ?? []).map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </NativeSelect>
              )}
              {source === 'grammar' && (
                <NativeSelect value={grammarLevel} onChange={(e) => setGrammarLevel(e.target.value)} aria-label={t('grammar.level')}>
                  {[1, 2, 3].map((l) => (
                    <option key={l} value={l}>
                      HSK {l}
                    </option>
                  ))}
                </NativeSelect>
              )}
              {source === 'weak' && <p className="text-sm text-muted-foreground">{t('exercises.weakHint')}</p>}
            </fieldset>

            {source !== 'grammar' ? (
              <fieldset className="space-y-2">
                <legend className="text-sm font-medium">{t('exercises.types')}</legend>
                <div className="grid gap-2 sm:grid-cols-2">
                  {WORD_EXERCISE_TYPES.map((type) => (
                    <label key={type} className={cn('flex cursor-pointer items-start gap-2 rounded-md border p-2.5 text-sm', types.includes(type) && 'border-primary bg-primary/5')}>
                      <input type="checkbox" className="mt-0.5 accent-[var(--color-primary)]" checked={types.includes(type)} onChange={() => toggle(type)} />
                      <span>
                        <span className="font-medium">{t(`exercises.type.${type}`)}</span>
                        <span className="block text-xs text-muted-foreground">{t(`exercises.typeHint.${type}`)}</span>
                      </span>
                    </label>
                  ))}
                </div>
              </fieldset>
            ) : (
              <p className="text-sm text-muted-foreground">{t('exercises.grammarTypes')}</p>
            )}

            <div className="flex flex-wrap items-end gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="count">{t('exercises.count')}</Label>
                <NativeSelect id="count" value={count} onChange={(e) => setCount(Number(e.target.value))} className="w-28">
                  {COUNTS.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </NativeSelect>
              </div>
              <Button size="lg" onClick={go} disabled={!canStart || start.isPending} className="ml-auto">
                <Play /> {t('exercises.start')}
              </Button>
            </div>
            <p className="text-xs text-muted-foreground">{t('exercises.honestNote')}</p>
          </CardContent>
        </Card>

        <div className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <TrendingDown className="size-4" /> {t('exercises.weakWords')}
              </CardTitle>
            </CardHeader>
            <CardContent>
              {o?.weakWords.length ? (
                <ul className="space-y-2 text-sm">
                  {o.weakWords.map((w) => (
                    <li key={w.vocabularyId} className="flex items-center justify-between gap-2">
                      <Link to={`/vocabulary/${w.vocabularyId}`} className="hover:underline">
                        <span lang="zh" className="text-base">
                          {w.simplified}
                        </span>{' '}
                        <span className="text-muted-foreground">{w.pinyin}</span>
                      </Link>
                      <Badge variant="warning">{t('exercises.wrongOf', { wrong: w.wrong, total: w.total })}</Badge>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-sm text-muted-foreground">{t('exercises.noWeak')}</p>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>{t('exercises.recent')}</CardTitle>
            </CardHeader>
            <CardContent>
              {sessions.isLoading ? (
                <Skeleton className="h-24" />
              ) : sessions.data?.length ? (
                <ul className="divide-y text-sm">
                  {sessions.data.map((s) => (
                    <li key={s.id}>
                      <Link to={`/exercises/session/${s.id}`} className="flex items-center justify-between gap-2 py-2 hover:text-primary">
                        <span className="min-w-0">
                          <span className="block truncate font-medium">{sessionTitle(s, t)}</span>
                          <span className="text-xs text-muted-foreground">{formatWhen(s.createdAt, lang)}</span>
                        </span>
                        {s.finishedAt ? (
                          <Badge variant={(s.score ?? 0) >= 80 ? 'success' : 'warning'}>{s.score}%</Badge>
                        ) : (
                          <Badge variant="outline">
                            {s.answered}/{s.total}
                          </Badge>
                        )}
                      </Link>
                    </li>
                  ))}
                </ul>
              ) : (
                <EmptyState icon={Dumbbell} title={t('exercises.noSessions')} className="py-6" />
              )}
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
