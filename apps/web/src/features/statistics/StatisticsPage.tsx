import { useState } from 'react';
import { Link } from 'react-router';
import { useTranslation } from 'react-i18next';
import { BarChart3, CalendarClock, Clock, Flame, Lightbulb, Repeat, Target } from 'lucide-react';
import type { ReviewRating, ReviewStats } from '@clp/shared';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { NativeSelect } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/misc';
import { EmptyState, ErrorState, PageHeader, Pagination, StatCard } from '@/components/common/states';
import { useDecks, useReviewHistory, useReviewStats } from '@/features/flashcards/api';
import { CardLabel } from '@/features/flashcards/CardFace';
import { RatingBadge } from '@/features/flashcards/DeckDetailPage';
import { formatWhen, localeFor } from '@/lib/interval';
import { formatDuration } from '@/lib/utils';
import { useUi } from '@/stores/ui';

const RATINGS: ReviewRating[] = ['again', 'hard', 'good', 'easy'];
// Same colours as the answer buttons, so a rating looks the same everywhere.
const RATING_FILL: Record<ReviewRating, string> = { again: 'bg-destructive', hard: 'bg-warning', good: 'bg-success', easy: 'bg-primary' };

function Legend() {
  const { t } = useTranslation();
  return (
    <ul className="flex flex-wrap gap-3 text-xs text-muted-foreground">
      {RATINGS.map((r) => (
        <li key={r} className="flex items-center gap-1.5">
          <span className={`size-2.5 rounded-sm ${RATING_FILL[r]}`} aria-hidden />
          {t(`review.${r}`)}
        </li>
      ))}
    </ul>
  );
}

function shortDate(date: string, lang: string) {
  return new Date(`${date}T00:00:00`).toLocaleDateString(localeFor(lang), { day: 'numeric', month: 'numeric' });
}

/** Reviews per day, stacked by answer. Hover a column for the numbers. */
function DailyChart({ daily }: { daily: ReviewStats['daily'] }) {
  const { t } = useTranslation();
  const lang = useUi((s) => s.language);
  const max = Math.max(1, ...daily.map((d) => d.again + d.hard + d.good + d.easy));
  const labelEvery = Math.ceil(daily.length / 8);
  return (
    <div className="flex h-48 items-end gap-[2px]" role="img" aria-label={t('stats.dailyReviews')}>
      {daily.map((d, i) => {
        const total = d.again + d.hard + d.good + d.easy;
        const tip = `${shortDate(d.date, lang)}: ${total} · ${RATINGS.map((r) => `${t(`review.${r}`)} ${d[r]}`).join(', ')}`;
        return (
          <div key={d.date} className="group flex h-full flex-1 flex-col items-center justify-end gap-1" title={tip}>
            <div className="flex w-full flex-1 flex-col justify-end">
              {total > 0 ? (
                <div className="flex w-full flex-col-reverse gap-[2px] overflow-hidden rounded-t-[4px] group-hover:opacity-80" style={{ height: `${(total / max) * 100}%` }}>
                  {RATINGS.map((r) => (d[r] ? <div key={r} className={RATING_FILL[r]} style={{ flexGrow: d[r] }} /> : null))}
                </div>
              ) : (
                <div className="h-[2px] w-full rounded bg-muted" />
              )}
            </div>
            <span className="h-4 text-[10px] text-muted-foreground">{(daily.length - 1 - i) % labelEvery === 0 ? shortDate(d.date, lang) : ''}</span>
          </div>
        );
      })}
    </div>
  );
}

function ForecastChart({ forecast }: { forecast: ReviewStats['forecast'] }) {
  const { t } = useTranslation();
  const lang = useUi((s) => s.language);
  const max = Math.max(1, ...forecast.map((d) => d.count));
  return (
    <div className="flex h-40 items-end gap-1" role="img" aria-label={t('stats.forecast')}>
      {forecast.map((d, i) => (
        <div key={d.date} className="flex h-full flex-1 flex-col items-center justify-end gap-1" title={`${shortDate(d.date, lang)}: ${d.count}`}>
          <span className="text-[10px] tabular-nums text-muted-foreground">{d.count || ''}</span>
          <div className="flex w-full flex-1 items-end">
            <div className={d.count ? 'w-full rounded-t-[4px] bg-primary/80' : 'h-[2px] w-full rounded bg-muted'} style={d.count ? { height: `${(d.count / max) * 100}%` } : undefined} />
          </div>
          <span className="h-4 text-[10px] text-muted-foreground">{i % 2 === 0 ? shortDate(d.date, lang) : ''}</span>
        </div>
      ))}
    </div>
  );
}

function CardStates({ cards }: { cards: ReviewStats['cards'] }) {
  const { t } = useTranslation();
  const rows: [string, number, string][] = [
    [t('flashcards.state.new'), cards.new, 'bg-primary/40'],
    [t('flashcards.state.learning'), cards.learning, 'bg-warning'],
    [t('flashcards.state.relearning'), cards.relearning, 'bg-destructive'],
    [t('flashcards.state.review'), cards.review - cards.mature, 'bg-success/60'],
    [t('stats.mature'), cards.mature, 'bg-success'],
    [t('flashcards.filter.suspended'), cards.suspended, 'bg-muted-foreground/40'],
  ];
  return (
    <div className="space-y-3">
      <div className="flex h-3 gap-[2px] overflow-hidden rounded-full bg-muted" aria-hidden>
        {cards.total > 0 && rows.map(([label, n, cls]) => (n ? <div key={label} className={cls} style={{ width: `${(n / cards.total) * 100}%` }} /> : null))}
      </div>
      <ul className="space-y-1.5 text-sm">
        {rows.map(([label, n, cls]) => (
          <li key={label} className="flex items-center gap-2">
            <span className={`size-2.5 rounded-full ${cls}`} />
            <span className="flex-1">{label}</span>
            <span className="tabular-nums text-muted-foreground">{n}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

function History({ deckId }: { deckId?: string }) {
  const { t } = useTranslation();
  const lang = useUi((s) => s.language);
  const [page, setPage] = useState(1);
  const history = useReviewHistory({ deckId, page, pageSize: 20 });
  if (history.isLoading) return <Skeleton className="h-40" />;
  if (!history.data?.items.length) return <p className="text-sm text-muted-foreground">{t('stats.noDataBody')}</p>;
  return (
    <>
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="border-b text-left text-xs text-muted-foreground">
            <tr>
              <th className="py-2 pr-3 font-medium">{t('stats.col.time')}</th>
              <th className="py-2 pr-3 font-medium">{t('stats.col.card')}</th>
              <th className="py-2 pr-3 font-medium">{t('stats.col.answer')}</th>
              <th className="hidden py-2 pr-3 font-medium md:table-cell">{t('stats.col.before')}</th>
              <th className="py-2 pr-3 text-right font-medium">{t('stats.col.interval')}</th>
              <th className="hidden py-2 text-right font-medium sm:table-cell">{t('stats.col.duration')}</th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {history.data.items.map((l) => (
              <tr key={l.id}>
                <td className="whitespace-nowrap py-2 pr-3 text-xs tabular-nums text-muted-foreground">{formatWhen(l.reviewedAt, lang)}</td>
                <td className="max-w-56 py-2 pr-3">{l.card ? <CardLabel card={l.card} /> : '—'}</td>
                <td className="py-2 pr-3">
                  <RatingBadge rating={l.rating} />
                </td>
                <td className="hidden py-2 pr-3 text-xs md:table-cell">{t(`flashcards.state.${l.stateBefore}`)}</td>
                <td className="whitespace-nowrap py-2 pr-3 text-right text-xs tabular-nums">{l.scheduledDays ? t('interval.days', { count: l.scheduledDays }) : t('interval.sameDay')}</td>
                <td className="hidden py-2 text-right text-xs tabular-nums sm:table-cell">{(l.durationMs / 1000).toFixed(1)} s</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <Pagination page={page} pageSize={20} total={history.data.total} onPage={setPage} />
    </>
  );
}

export function StatisticsPage() {
  const { t } = useTranslation();
  const lang = useUi((s) => s.language);
  const [days, setDays] = useState(30);
  const [deckId, setDeckId] = useState('');
  const decks = useDecks();
  const stats = useReviewStats(days, deckId || undefined);
  const s = stats.data;

  return (
    <div>
      <PageHeader
        title={t('stats.title')}
        description={t('stats.subtitle')}
        actions={
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" asChild>
              <Link to="/statistics/insights">
                <Lightbulb />
                {t('analytics.open')}
              </Link>
            </Button>
            <NativeSelect aria-label={t('stats.deck')} value={deckId} onChange={(e) => setDeckId(e.target.value)} className="w-auto">
              <option value="">{t('review.allDecks')}</option>
              {decks.data?.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))}
            </NativeSelect>
            <NativeSelect aria-label={t('stats.period')} value={days} onChange={(e) => setDays(Number(e.target.value))} className="w-auto">
              {[7, 30, 90, 365].map((d) => (
                <option key={d} value={d}>
                  {t('stats.days', { count: d })}
                </option>
              ))}
            </NativeSelect>
          </div>
        }
      />

      {stats.isError ? (
        <ErrorState onRetry={() => void stats.refetch()} />
      ) : !s ? (
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <Skeleton key={i} className="h-[104px]" />
          ))}
        </div>
      ) : s.cards.total === 0 && s.totals.reviews === 0 ? (
        <EmptyState
          icon={BarChart3}
          title={t('stats.noData')}
          body={t('stats.noDataBody')}
          action={
            <Button size="sm" asChild>
              <Link to="/flashcards">{t('nav.flashcards')}</Link>
            </Button>
          }
        />
      ) : (
        <div className="space-y-6">
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <StatCard icon={Repeat} label={t('stats.reviewsToday')} value={s.today.reviews} hint={s.today.again ? `${s.today.again} ${t('review.again').toLowerCase()}` : undefined} />
            <StatCard icon={CalendarClock} label={t('stats.dueToday')} value={s.today.due} tone={s.today.due ? 'primary' : 'muted'} />
            <StatCard
              icon={Target}
              label={t('stats.retention')}
              value={s.retention === null ? '—' : `${Math.round(s.retention * 1000) / 10}%`}
              hint={t('stats.retentionHint')}
              tone="success"
            />
            <StatCard icon={Flame} label={t('stats.streak')} value={t('dashboard.days', { count: s.streakDays })} tone="warning" />
          </div>

          <div className="grid gap-6 lg:grid-cols-3">
            <Card className="lg:col-span-2">
              <CardHeader className="flex-row flex-wrap items-center justify-between gap-2">
                <div>
                  <CardTitle>{t('stats.dailyReviews')}</CardTitle>
                  <CardDescription>
                    {t('stats.totalReviews')}: {s.totals.reviews} · {t('stats.correct')} {s.totals.correct} · {t('stats.incorrect')} {s.totals.incorrect}
                  </CardDescription>
                </div>
                <Legend />
              </CardHeader>
              <CardContent>
                <DailyChart daily={s.daily} />
              </CardContent>
            </Card>
            <Card>
              <CardHeader>
                <CardTitle>{t('stats.cards')}</CardTitle>
                <CardDescription>{t('flashcards.cards', { count: s.cards.total })}</CardDescription>
              </CardHeader>
              <CardContent>
                <CardStates cards={s.cards} />
              </CardContent>
            </Card>
          </div>

          <div className="grid gap-6 lg:grid-cols-3">
            <Card className="lg:col-span-2">
              <CardHeader>
                <CardTitle>{t('stats.forecast')}</CardTitle>
                <CardDescription>{t('stats.forecastHint')}</CardDescription>
              </CardHeader>
              <CardContent>
                <ForecastChart forecast={s.forecast} />
              </CardContent>
            </Card>
            <Card>
              <CardHeader>
                <CardTitle>{t('stats.hardest')}</CardTitle>
                <CardDescription className="flex items-center gap-1">
                  <Clock className="size-3.5" />
                  {t('stats.studyTime')}: {formatDuration(Math.round(s.totals.durationMs / 1000), lang)}
                </CardDescription>
              </CardHeader>
              <CardContent>
                {!s.hardest.length ? (
                  <p className="text-sm text-muted-foreground">{t('stats.noHardest')}</p>
                ) : (
                  <ul className="space-y-1.5 text-sm">
                    {s.hardest.map((h) => (
                      <li key={h.cardId} className="flex items-center gap-2">
                        <span lang="zh" className="flex-1 truncate">
                          {h.label}
                        </span>
                        <span className="text-xs text-muted-foreground">{t(`flashcards.direction.${h.direction}`)}</span>
                        <span className="w-10 text-right tabular-nums text-destructive">×{h.lapses}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </CardContent>
            </Card>
          </div>

          <Card>
            <CardHeader>
              <CardTitle>{t('stats.history')}</CardTitle>
            </CardHeader>
            <CardContent>
              <History deckId={deckId || undefined} />
            </CardContent>
          </Card>
        </div>
      )}
    </div>
  );
}
