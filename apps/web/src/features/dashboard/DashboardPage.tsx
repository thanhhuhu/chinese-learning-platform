import { Link } from 'react-router';
import { useTranslation } from 'react-i18next';
import { motion } from 'framer-motion';
import { BookA, BookMarked, CalendarClock, Clock, Flame, FolderPlus, Layers, Plus, ScanText, Upload } from 'lucide-react';
import { DashboardProgress } from '@/features/achievements/DashboardProgress';
import type { LearningStatus } from '@clp/shared';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/misc';
import { EmptyState, ErrorState, PageHeader, StatCard } from '@/components/common/states';
import { HanziText, PinyinText } from '@/components/chinese/HanziText';
import { useDashboard } from '@/features/vocabulary/api';
import { useProfile, useSettings } from '@/features/settings/api';
import { formatDuration } from '@/lib/utils';
import { useUi } from '@/stores/ui';

const STATUS_ORDER: LearningStatus[] = ['new', 'learning', 'review', 'mastered', 'suspended'];
const STATUS_COLOR: Record<LearningStatus, string> = {
  new: 'bg-primary/40',
  learning: 'bg-warning',
  review: 'bg-primary',
  mastered: 'bg-success',
  suspended: 'bg-muted-foreground/40',
};

function WeeklyChart({ data }: { data: { date: string; seconds: number; wordsAdded: number }[] }) {
  const { t } = useTranslation();
  const lang = useUi((s) => s.language);
  const locale = lang === 'vi' ? 'vi-VN' : lang === 'zh' ? 'zh-CN' : 'en-US';
  const max = Math.max(1, ...data.map((d) => d.wordsAdded));
  return (
    <div className="flex h-40 items-end gap-2" role="img" aria-label={t('dashboard.weeklyActivity')}>
      {data.map((d) => {
        const h = (d.wordsAdded / max) * 100;
        const label = new Date(`${d.date}T00:00:00`).toLocaleDateString(locale, { weekday: 'short' });
        return (
          <div key={d.date} className="flex flex-1 flex-col items-center gap-1">
            <span className="text-xs tabular-nums text-muted-foreground">{d.wordsAdded || ''}</span>
            <div className="flex h-28 w-full items-end">
              <motion.div
                initial={{ height: 0 }}
                animate={{ height: `${Math.max(h, d.wordsAdded ? 6 : 2)}%` }}
                transition={{ duration: 0.4 }}
                className={d.wordsAdded ? 'w-full rounded-t-md bg-primary/80' : 'w-full rounded-t-md bg-muted'}
                title={`${d.date}: ${d.wordsAdded} ${t('dashboard.wordsAdded')}, ${formatDuration(d.seconds, lang)}`}
              />
            </div>
            <span className="text-xs text-muted-foreground">{label}</span>
          </div>
        );
      })}
    </div>
  );
}

export function DashboardPage() {
  const { t } = useTranslation();
  const lang = useUi((s) => s.language);
  const dash = useDashboard();
  const profile = useProfile();
  const settings = useSettings();
  const name = profile.data?.displayName;

  const goal =
    settings.data && settings.data.targetExam !== 'none' && settings.data.targetLevel
      ? t('dashboard.goal', { level: `${settings.data.targetExam.toUpperCase()} ${settings.data.targetLevel}` })
      : t('dashboard.noGoal');

  return (
    <div>
      <PageHeader
        title={name ? t('dashboard.greeting', { name }) : t('dashboard.greetingAnon')}
        description={`${t('dashboard.subtitle')} · ${goal}`}
        actions={
          <Button asChild>
            <Link to="/vocabulary/new">
              <Plus />
              {t('dashboard.addWord')}
            </Link>
          </Button>
        }
      />

      {dash.isError ? (
        <ErrorState onRetry={() => void dash.refetch()} />
      ) : (
        <div className="space-y-6">
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            {dash.isLoading || !dash.data ? (
              Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} className="h-[104px]" />)
            ) : (
              <>
                <StatCard icon={BookMarked} label={t('dashboard.totalWords')} value={dash.data.totalWords} hint={t('dashboard.addedThisWeek', { count: dash.data.addedThisWeek })} />
                <Link to="/flashcards/review" className="rounded-lg focus-visible:outline-2 focus-visible:outline-ring" aria-label={t('dashboard.reviewNow')}>
                  <StatCard icon={CalendarClock} label={t('dashboard.dueToday')} value={dash.data.dueToday} hint={t('dashboard.dueNote', { count: dash.data.reviewsToday })} tone={dash.data.dueToday ? 'primary' : 'muted'} />
                </Link>
                <StatCard icon={Flame} label={t('dashboard.streak')} value={t('dashboard.days', { count: dash.data.streakDays })} tone="warning" />
                <StatCard icon={Clock} label={t('dashboard.studyTime')} value={formatDuration(dash.data.studySecondsTotal, lang)} tone="success" />
              </>
            )}
          </div>

          <DashboardProgress />

          <div className="grid gap-6 lg:grid-cols-3">
            <Card className="lg:col-span-2">
              <CardHeader>
                <CardTitle>{t('dashboard.weeklyActivity')}</CardTitle>
              </CardHeader>
              <CardContent>{dash.data ? <WeeklyChart data={dash.data.weeklyActivity} /> : <Skeleton className="h-40" />}</CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle>{t('dashboard.quickActions')}</CardTitle>
              </CardHeader>
              <CardContent className="grid gap-2">
                <Button className="justify-start" asChild>
                  <Link to="/flashcards/review">
                    <Layers />
                    {t('dashboard.reviewNow')}
                    {!!dash.data?.dueToday && <span className="ml-auto rounded-full bg-primary-foreground/20 px-1.5 text-xs tabular-nums">{dash.data.dueToday}</span>}
                  </Link>
                </Button>
                <Button variant="outline" className="justify-start" asChild>
                  <Link to="/dictionary">
                    <BookA />
                    {t('dashboard.lookUp')}
                  </Link>
                </Button>
                <Button variant="outline" className="justify-start" asChild>
                  <Link to="/vocabulary/new">
                    <Plus />
                    {t('dashboard.addWord')}
                  </Link>
                </Button>
                <Button variant="outline" className="justify-start" asChild>
                  <Link to="/import-text">
                    <ScanText />
                    {t('nav.textImport')}
                  </Link>
                </Button>
                <Button variant="outline" className="justify-start" asChild>
                  <Link to="/vocabulary/import">
                    <Upload />
                    {t('dashboard.importWords')}
                  </Link>
                </Button>
                <Button variant="outline" className="justify-start" asChild>
                  <Link to="/collections?new=1">
                    <FolderPlus />
                    {t('dashboard.newCollection')}
                  </Link>
                </Button>
              </CardContent>
            </Card>
          </div>

          <div className="grid gap-6 lg:grid-cols-3">
            <Card className="lg:col-span-2">
              <CardHeader>
                <CardTitle>{t('dashboard.recent')}</CardTitle>
              </CardHeader>
              <CardContent>
                {!dash.data ? (
                  <Skeleton className="h-32" />
                ) : dash.data.recentWords.length === 0 ? (
                  <EmptyState
                    icon={BookMarked}
                    title={t('vocabulary.empty')}
                    body={t('dashboard.noRecent')}
                    action={
                      <Button asChild size="sm">
                        <Link to="/dictionary">{t('dashboard.lookUp')}</Link>
                      </Button>
                    }
                  />
                ) : (
                  <ul className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                    {dash.data.recentWords.map((w) => (
                      <li key={w.id}>
                        <Link to={`/vocabulary/${w.id}`} className="flex flex-col items-center gap-1 rounded-lg border p-3 transition-colors hover:bg-muted">
                          <HanziText simplified={w.simplified} traditional={w.traditional} pinyin={w.pinyin} className="text-2xl" />
                          <PinyinText pinyin={w.pinyin} className="text-xs" />
                        </Link>
                      </li>
                    ))}
                  </ul>
                )}
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle>{t('dashboard.statusBreakdown')}</CardTitle>
              </CardHeader>
              <CardContent className="space-y-3">
                {dash.data ? (
                  <>
                    <div className="flex h-3 overflow-hidden rounded-full bg-muted" aria-hidden>
                      {STATUS_ORDER.map((s) =>
                        dash.data!.totalWords ? (
                          <div key={s} className={STATUS_COLOR[s]} style={{ width: `${(dash.data!.byStatus[s] / dash.data!.totalWords) * 100}%` }} />
                        ) : null,
                      )}
                    </div>
                    <ul className="space-y-1.5 text-sm">
                      {STATUS_ORDER.map((s) => (
                        <li key={s} className="flex items-center gap-2">
                          <span className={`size-2.5 rounded-full ${STATUS_COLOR[s]}`} />
                          <Link to={`/vocabulary?status=${s}`} className="flex-1 hover:underline">
                            {t(`status.${s}`)}
                          </Link>
                          <span className="tabular-nums text-muted-foreground">{dash.data!.byStatus[s]}</span>
                        </li>
                      ))}
                    </ul>
                  </>
                ) : (
                  <Skeleton className="h-32" />
                )}
              </CardContent>
            </Card>
          </div>
        </div>
      )}
    </div>
  );
}
