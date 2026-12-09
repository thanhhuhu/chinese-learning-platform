import { useState } from 'react';
import { Link } from 'react-router';
import { useTranslation } from 'react-i18next';
import { ArrowLeft, Lightbulb } from 'lucide-react';
import type { AnalyticsOverview } from '@clp/shared';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { NativeSelect } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/misc';
import { ErrorState, PageHeader } from '@/components/common/states';
import { formatDuration } from '@/lib/utils';
import { localeFor } from '@/lib/interval';
import { useUi } from '@/stores/ui';
import { useAnalytics, useGamification } from '@/features/assist/api';
import { Heatmap } from '@/features/achievements/Heatmap';

const pct = (c: number, t: number) => (t ? Math.round((c / t) * 100) : 0);

function Insights({ data }: { data: AnalyticsOverview }) {
  const { t } = useTranslation();
  const label = (key: string, params: Record<string, string | number>) => {
    const p = { ...params };
    if (key === 'weakExercise') p.type = t(`exercises.type.${params.type}`, { defaultValue: String(params.type) });
    if (key === 'unbalanced') p.kind = t(`analytics.kinds.${params.kind}`, { defaultValue: String(params.kind) }).toLowerCase();
    return t(`analytics.insight.${key}`, p);
  };
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base">
          <Lightbulb className="size-4 text-warning" />
          {t('analytics.insights')}
        </CardTitle>
      </CardHeader>
      <CardContent>
        {data.insights.length ? (
          <ul className="space-y-2 text-sm">
            {data.insights.map((i) => (
              <li key={i.key} className="rounded-md bg-muted/50 px-3 py-2">
                {label(i.key, i.params)}
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-muted-foreground">{t('analytics.noInsights')}</p>
        )}
      </CardContent>
    </Card>
  );
}

function ByHour({ data }: { data: AnalyticsOverview['reviewsByHour'] }) {
  const { t } = useTranslation();
  const max = Math.max(1, ...data.map((h) => h.total));
  // Spread the colour over the range actually seen, so a 70% hour and a 90% hour look different
  const accs = data.filter((h) => h.total).map((h) => h.correct / h.total);
  const lo = Math.min(...accs);
  const span = Math.max(...accs) - lo || 1;
  return (
    <div>
      <div className="flex h-40 items-end gap-[3px]" role="img" aria-label={t('analytics.byHour')}>
        {data.map((h) => {
          const strength = h.total ? (h.correct / h.total - lo) / span : 0;
          return (
            <div
              key={h.hour}
              className="flex h-full flex-1 flex-col justify-end"
              title={t('analytics.reviewsAt', { hour: h.hour, total: h.total, pct: pct(h.correct, h.total) })}
            >
              <div
                className={h.total ? 'rounded-t-[3px]' : 'h-[2px] rounded bg-muted'}
                style={h.total ? { height: `${(h.total / max) * 100}%`, backgroundColor: `color-mix(in oklab, var(--primary) ${Math.round(30 + strength * 70)}%, transparent)` } : undefined}
              />
            </div>
          );
        })}
      </div>
      <div className="mt-1 flex justify-between text-[10px] text-muted-foreground">
        {[0, 6, 12, 18, 23].map((h) => (
          <span key={h}>{h}h</span>
        ))}
      </div>
    </div>
  );
}

function HBars({ rows }: { rows: { label: string; value: number; display: string; sub?: number }[] }) {
  const max = Math.max(1, ...rows.map((r) => r.value));
  return (
    <ul className="space-y-2">
      {rows.map((r) => (
        <li key={r.label} className="grid grid-cols-[110px_1fr_auto] items-center gap-2 text-sm">
          <span className="truncate">{r.label}</span>
          <div className="relative h-2.5 overflow-hidden rounded-full bg-muted">
            <div className="absolute inset-y-0 left-0 rounded-full bg-primary/40" style={{ width: `${(r.value / max) * 100}%` }} />
            {r.sub !== undefined && <div className="absolute inset-y-0 left-0 rounded-full bg-success" style={{ width: `${(r.sub / max) * 100}%` }} />}
          </div>
          <span className="tabular-nums text-xs text-muted-foreground">{r.display}</span>
        </li>
      ))}
    </ul>
  );
}

export function AnalyticsPage() {
  const { t } = useTranslation();
  const lang = useUi((s) => s.language);
  const [days, setDays] = useState(90);
  const q = useAnalytics(days);
  const gami = useGamification();
  const d = q.data;

  const weekday = (n: number) => new Date(2024, 0, n).toLocaleDateString(localeFor(lang), { weekday: 'short' }); // 2024-01-01 was a Monday

  return (
    <div className="space-y-4">
      <Button variant="ghost" size="sm" asChild className="-ml-2">
        <Link to="/statistics">
          <ArrowLeft /> {t('nav.statistics')}
        </Link>
      </Button>
      <PageHeader
        title={t('analytics.title')}
        description={t('analytics.subtitle')}
        actions={
          <NativeSelect aria-label={t('analytics.range')} value={days} onChange={(e) => setDays(Number(e.target.value))} className="w-auto">
            {[30, 90, 365].map((n) => (
              <option key={n} value={n}>
                {t('analytics.days', { count: n })}
              </option>
            ))}
          </NativeSelect>
        }
      />
      {q.isError ? (
        <ErrorState onRetry={() => void q.refetch()} />
      ) : !d ? (
        <Skeleton className="h-96" />
      ) : (
        <>
          <Insights data={d} />
          {gami.data && (
            <Card>
              <CardHeader>
                <CardTitle className="text-base">{t('achievements.heatmap')}</CardTitle>
              </CardHeader>
              <CardContent>
                <Heatmap days={gami.data.days} goal={gami.data.dailyGoal} />
              </CardContent>
            </Card>
          )}
          <div className="grid gap-4 lg:grid-cols-2">
            <Card>
              <CardHeader>
                <CardTitle className="text-base">{t('analytics.byHour')}</CardTitle>
                <CardDescription>{t('analytics.byHourHint')}</CardDescription>
              </CardHeader>
              <CardContent>{d.reviewsByHour.some((h) => h.total) ? <ByHour data={d.reviewsByHour} /> : <p className="text-sm text-muted-foreground">{t('analytics.empty')}</p>}</CardContent>
            </Card>
            <Card>
              <CardHeader>
                <CardTitle className="text-base">{t('analytics.byWeekday')}</CardTitle>
              </CardHeader>
              <CardContent>
                <HBars rows={d.studyByWeekday.map((w) => ({ label: weekday(w.weekday), value: w.seconds, display: formatDuration(w.seconds, lang) }))} />
              </CardContent>
            </Card>
            <Card>
              <CardHeader>
                <CardTitle className="text-base">{t('analytics.byKind')}</CardTitle>
              </CardHeader>
              <CardContent>
                {Object.keys(d.studyByKind).length ? (
                  <HBars
                    rows={Object.entries(d.studyByKind)
                      .sort((a, b) => b[1] - a[1])
                      .map(([k, s]) => ({ label: t(`analytics.kinds.${k}`, { defaultValue: k }), value: s, display: formatDuration(s, lang) }))}
                  />
                ) : (
                  <p className="text-sm text-muted-foreground">{t('analytics.empty')}</p>
                )}
              </CardContent>
            </Card>
            <Card>
              <CardHeader>
                <CardTitle className="text-base">{t('analytics.byExercise')}</CardTitle>
              </CardHeader>
              <CardContent>
                {d.exercisesByType.length ? (
                  <HBars
                    rows={d.exercisesByType.map((e) => ({
                      label: t(`exercises.type.${e.type}`, { defaultValue: e.type }),
                      value: e.total,
                      sub: e.correct,
                      display: t('analytics.correct', { pct: pct(e.correct, e.total) }),
                    }))}
                  />
                ) : (
                  <p className="text-sm text-muted-foreground">{t('analytics.empty')}</p>
                )}
              </CardContent>
            </Card>
            <Card>
              <CardHeader>
                <CardTitle className="text-base">{t('analytics.byLevel')}</CardTitle>
                <CardDescription>
                  <span className="mr-3 inline-flex items-center gap-1"><span className="size-2 rounded-full bg-success" />{t('analytics.mastered')}</span>
                  <span className="inline-flex items-center gap-1"><span className="size-2 rounded-full bg-primary/40" />{t('analytics.total')}</span>
                </CardDescription>
              </CardHeader>
              <CardContent>
                {d.vocabularyByLevel.length ? (
                  <HBars
                    rows={d.vocabularyByLevel.map((l) => ({ label: l.level ? `HSK ${l.level}` : t('analytics.noLevel'), value: l.total, sub: l.mastered, display: `${l.mastered}/${l.total}` }))}
                  />
                ) : (
                  <p className="text-sm text-muted-foreground">{t('analytics.empty')}</p>
                )}
              </CardContent>
            </Card>
            <Card>
              <CardHeader>
                <CardTitle className="text-base">{t('analytics.retention')}</CardTitle>
              </CardHeader>
              <CardContent>
                {d.retentionByMonth.length ? (
                  <HBars rows={d.retentionByMonth.map((m) => ({ label: m.month, value: pct(m.correct, m.total), display: t('analytics.retentionRow', { pct: pct(m.correct, m.total), total: m.total }) }))} />
                ) : (
                  <p className="text-sm text-muted-foreground">{t('analytics.empty')}</p>
                )}
              </CardContent>
            </Card>
          </div>
        </>
      )}
    </div>
  );
}
