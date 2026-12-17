import { useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { useTranslation } from 'react-i18next';
import { CheckCircle2, Clock, Gauge, PenLine, Printer, Search, Target } from 'lucide-react';
import { WRITING_PASS_SCORE, type CharacterProgress, type WritingMode } from '@clp/shared';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input, Label, NativeSelect } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/misc';
import { EmptyState, ErrorState, PageHeader, StatCard } from '@/components/common/states';
import { useCollections } from '@/features/vocabulary/api';
import { useWritingOverview, type PracticeSource } from '@/features/skills-api';
import { isHanzi } from '@/lib/chinese';
import { cn } from '@/lib/utils';

export const WRITING_MODES: WritingMode[] = ['trace', 'guided', 'memory', 'dictation'];

export function scoreTone(score: number) {
  return score >= WRITING_PASS_SCORE ? 'text-success' : score >= 50 ? 'text-warning' : 'text-destructive';
}

export function CharTile({ p }: { p: CharacterProgress }) {
  const { t } = useTranslation();
  return (
    <Link
      to={`/writing/${encodeURIComponent(p.char)}`}
      className="flex flex-col items-center gap-1 rounded-lg border bg-card p-2 transition-colors hover:border-primary/50 hover:bg-muted"
      title={t('writing.tileTitle', { attempts: p.attempts, best: p.bestScore })}
    >
      <span lang="zh" className="text-3xl leading-tight">
        {p.char}
      </span>
      <span className={cn('text-xs font-medium tabular-nums', scoreTone(p.recentAverage))}>{p.recentAverage}</span>
    </Link>
  );
}

type Source = PracticeSource | 'custom';

export function WritingPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const overview = useWritingOverview();
  const collections = useCollections();
  const [mode, setMode] = useState<WritingMode>('guided');
  const [source, setSource] = useState<Source>('vocabulary');
  const [collectionId, setCollectionId] = useState('');
  const [limit, setLimit] = useState(10);
  const [custom, setCustom] = useState('');
  const [single, setSingle] = useState('');

  const customChars = [...new Set([...custom].filter(isHanzi))];
  const canStart = source === 'custom' ? customChars.length > 0 : source === 'collection' ? !!collectionId : true;

  const start = () => {
    const qs = new URLSearchParams({ mode });
    if (source === 'custom') qs.set('chars', customChars.join(''));
    else {
      qs.set('source', source);
      qs.set('limit', String(limit));
      if (source === 'collection') qs.set('collectionId', collectionId);
    }
    navigate(`/writing/session?${qs}`);
  };

  const singleChar = [...single].find(isHanzi);
  const o = overview.data;

  return (
    <div>
      <PageHeader title={t('writing.title')} description={t('writing.subtitle')} />

      <div className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
        {overview.isLoading ? (
          Array.from({ length: 4 }, (_, i) => <Skeleton key={i} className="h-24" />)
        ) : o ? (
          <>
            <StatCard icon={PenLine} label={t('writing.statChars')} value={o.totals.characters} hint={t('writing.statAttempts', { count: o.totals.attempts })} />
            <StatCard icon={CheckCircle2} tone="success" label={t('writing.statPassed')} value={o.totals.passed} hint={t('writing.statPassedHint', { score: WRITING_PASS_SCORE })} />
            <StatCard icon={Gauge} tone="warning" label={t('writing.statAverage')} value={o.totals.averageScore ?? '—'} hint={t('writing.statAverageHint')} />
            <StatCard icon={Clock} tone="muted" label={t('writing.statMinutes')} value={o.totals.minutes} />
          </>
        ) : null}
      </div>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <Card>
          <CardHeader>
            <CardTitle>{t('writing.startTitle')}</CardTitle>
            <CardDescription>{t('writing.startBody')}</CardDescription>
          </CardHeader>
          <CardContent className="space-y-5">
            <fieldset className="space-y-2">
              <legend className="text-sm font-medium">{t('writing.modeLabel')}</legend>
              <div className="grid gap-2 sm:grid-cols-2">
                {WRITING_MODES.map((m) => (
                  <label
                    key={m}
                    className={cn(
                      'flex cursor-pointer flex-col gap-0.5 rounded-lg border p-3 text-sm transition-colors',
                      mode === m ? 'border-primary bg-accent/60' : 'hover:bg-muted',
                    )}
                  >
                    <span className="flex items-center gap-2 font-medium">
                      <input type="radio" name="mode" value={m} checked={mode === m} onChange={() => setMode(m)} className="accent-[var(--primary)]" />
                      {t(`writing.mode.${m}`)}
                    </span>
                    <span className="text-xs text-muted-foreground">{t(`writing.modeHint.${m}`)}</span>
                  </label>
                ))}
              </div>
            </fieldset>

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="w-source">{t('writing.sourceLabel')}</Label>
                <NativeSelect id="w-source" value={source} onChange={(e) => setSource(e.target.value as Source)}>
                  <option value="vocabulary">{t('writing.source.vocabulary')}</option>
                  <option value="collection">{t('writing.source.collection')}</option>
                  <option value="weak">{t('writing.source.weak')}</option>
                  <option value="custom">{t('writing.source.custom')}</option>
                </NativeSelect>
              </div>
              {source === 'collection' && (
                <div className="space-y-1.5">
                  <Label htmlFor="w-coll">{t('writing.collection')}</Label>
                  <NativeSelect id="w-coll" value={collectionId} onChange={(e) => setCollectionId(e.target.value)}>
                    <option value="">{t('writing.pickCollection')}</option>
                    {(collections.data ?? []).map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </NativeSelect>
                </div>
              )}
              {source !== 'custom' && (
                <div className="space-y-1.5">
                  <Label htmlFor="w-limit">{t('writing.count')}</Label>
                  <NativeSelect id="w-limit" value={limit} onChange={(e) => setLimit(Number(e.target.value))}>
                    {[5, 10, 20, 30].map((n) => (
                      <option key={n} value={n}>
                        {t('writing.countOption', { count: n })}
                      </option>
                    ))}
                  </NativeSelect>
                </div>
              )}
              {source === 'custom' && (
                <div className="space-y-1.5 sm:col-span-2">
                  <Label htmlFor="w-custom">{t('writing.customLabel')}</Label>
                  <Input id="w-custom" lang="zh" value={custom} onChange={(e) => setCustom(e.target.value)} placeholder="学习汉字" />
                  <p className="text-xs text-muted-foreground">{t('writing.customHint', { count: customChars.length })}</p>
                </div>
              )}
            </div>

            <Button onClick={start} disabled={!canStart} size="lg">
              <PenLine /> {t('writing.start')}
            </Button>
          </CardContent>
        </Card>

        <div className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Printer className="size-4 text-primary" /> {t('sheets.cardTitle')}
              </CardTitle>
              <CardDescription>{t('sheets.cardBody')}</CardDescription>
            </CardHeader>
            <CardContent>
              <Button asChild variant="outline">
                <Link to="/writing/sheets">
                  <Printer /> {t('sheets.open')}
                </Link>
              </Button>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>{t('writing.oneChar')}</CardTitle>
              <CardDescription>{t('writing.oneCharBody')}</CardDescription>
            </CardHeader>
            <CardContent>
              <form
                className="flex gap-2"
                onSubmit={(e) => {
                  e.preventDefault();
                  if (singleChar) navigate(`/writing/${encodeURIComponent(singleChar)}`);
                }}
              >
                <Input lang="zh" value={single} onChange={(e) => setSingle(e.target.value)} placeholder="永" aria-label={t('writing.oneChar')} className="text-lg" />
                <Button type="submit" variant="outline" disabled={!singleChar}>
                  <Search /> {t('writing.open')}
                </Button>
              </form>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Target className="size-4 text-warning" /> {t('writing.weakTitle')}
              </CardTitle>
              <CardDescription>{t('writing.weakBody')}</CardDescription>
            </CardHeader>
            <CardContent>
              {overview.isError ? (
                <ErrorState onRetry={() => void overview.refetch()} />
              ) : overview.isLoading ? (
                <Skeleton className="h-24" />
              ) : o && o.weak.length ? (
                <div className="grid grid-cols-5 gap-2 sm:grid-cols-6">
                  {o.weak.map((p) => (
                    <CharTile key={p.char} p={p} />
                  ))}
                </div>
              ) : (
                <p className="text-sm text-muted-foreground">{o && o.totals.characters ? t('writing.noWeak') : t('writing.noPractice')}</p>
              )}
            </CardContent>
          </Card>
        </div>
      </div>

      <Card className="mt-6">
        <CardHeader>
          <CardTitle>{t('writing.recentTitle')}</CardTitle>
        </CardHeader>
        <CardContent>
          {o && o.recent.length ? (
            <div className="grid grid-cols-5 gap-2 sm:grid-cols-8 lg:grid-cols-12">
              {o.recent.map((p) => (
                <CharTile key={p.char} p={p} />
              ))}
            </div>
          ) : (
            !overview.isLoading && <EmptyState icon={PenLine} title={t('writing.noPractice')} body={t('writing.noPracticeBody')} />
          )}
        </CardContent>
      </Card>
    </div>
  );
}
