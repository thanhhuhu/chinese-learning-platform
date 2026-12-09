import { useTranslation } from 'react-i18next';
import { Award, Flame, Lock, Star, Target, Trophy } from 'lucide-react';
import { XP_RULES, type AchievementStatus } from '@clp/shared';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/misc';
import { EmptyState, ErrorState, PageHeader } from '@/components/common/states';
import { cn } from '@/lib/utils';
import { localeFor } from '@/lib/interval';
import { useUi } from '@/stores/ui';
import { useSettings, useUpdateSettings } from '@/features/settings/api';
import { useGamification } from '@/features/assist/api';
import { Heatmap } from './Heatmap';
import { GoalRing, GROUP_ICON, LevelBar, useBadgeName, useBadgeToasts } from './widgets';

function BadgeTile({ a }: { a: AchievementStatus }) {
  const { t } = useTranslation();
  const lang = useUi((s) => s.language);
  const name = useBadgeName();
  const Icon = GROUP_ICON[a.group];
  const unlocked = !!a.unlockedAt;
  return (
    <div className={cn('flex items-center gap-3 rounded-lg border p-3', unlocked ? 'bg-card' : 'bg-muted/40')}>
      <div className={cn('flex size-10 shrink-0 items-center justify-center rounded-full', unlocked ? 'bg-warning/20 text-warning' : 'bg-muted text-muted-foreground')}>
        {unlocked ? <Icon className="size-5" /> : <Lock className="size-4" />}
      </div>
      <div className="min-w-0 flex-1 space-y-1">
        <p className={cn('text-sm font-medium', !unlocked && 'text-muted-foreground')}>{name(a)}</p>
        {unlocked ? (
          <p className="text-xs text-muted-foreground">{t('achievements.unlockedOn', { date: new Date(a.unlockedAt!).toLocaleDateString(localeFor(lang)) })}</p>
        ) : (
          <div className="h-1.5 overflow-hidden rounded-full bg-muted" aria-label={t('achievements.locked')}>
            <div className="h-full rounded-full bg-primary/50" style={{ width: `${a.progress * 100}%` }} />
          </div>
        )}
      </div>
    </div>
  );
}

export function AchievementsPage() {
  const { t } = useTranslation();
  const settings = useSettings();
  const update = useUpdateSettings();
  const summary = useGamification();
  useBadgeToasts(summary.data);

  if (summary.isLoading || settings.isLoading) return <Skeleton className="h-96" />;
  if (summary.isError || !summary.data) return <ErrorState onRetry={() => void summary.refetch()} />;
  const data = summary.data;

  if (!data.enabled) {
    return (
      <div>
        <PageHeader title={t('achievements.title')} description={t('achievements.subtitle')} />
        <EmptyState
          icon={Trophy}
          title={t('achievements.disabled')}
          body={t('achievements.disabledBody')}
          action={
            <Button disabled={update.isPending} onClick={() => update.mutate({ gamificationEnabled: true }, { onSuccess: () => void summary.refetch() })}>
              {t('achievements.enable')}
            </Button>
          }
        />
      </div>
    );
  }

  const groups = [...new Set(data.achievements.map((a) => a.group))];
  const unlocked = data.achievements.filter((a) => a.unlockedAt).length;
  const rules: [string, number, number?][] = [
    ['word', XP_RULES.word],
    ['review', XP_RULES.review, XP_RULES.reviewCorrect],
    ['writing', XP_RULES.writing, XP_RULES.writingPassed],
    ['practice', XP_RULES.practice, XP_RULES.practiceCorrect],
    ['exercise', XP_RULES.exercise, XP_RULES.exerciseCorrect],
    ['reading', XP_RULES.reading],
  ];

  return (
    <div className="space-y-4">
      <PageHeader title={t('achievements.title')} description={t('achievements.subtitle')} />
      <div className="grid gap-4 md:grid-cols-3">
        <Card className="p-5 md:col-span-2">
          <div className="flex items-center gap-4">
            <div className="flex size-14 shrink-0 items-center justify-center rounded-2xl bg-primary text-2xl font-bold text-primary-foreground">{data.level.level}</div>
            <div className="flex-1">
              <LevelBar data={data} />
            </div>
          </div>
          <div className="mt-5 grid grid-cols-2 gap-4 text-sm">
            <div>
              <p className="text-muted-foreground">{t('achievements.totalXp')}</p>
              <p className="text-2xl font-semibold tabular-nums">{data.totalXp.toLocaleString()}</p>
            </div>
            <div>
              <p className="flex items-center gap-1 text-muted-foreground">
                <Flame className="size-4 text-warning" />
                {t('achievements.streak')}
              </p>
              <p className="text-2xl font-semibold tabular-nums">{t('achievements.streakDays', { count: data.streak.current })}</p>
              <p className="text-xs text-muted-foreground">{t('achievements.longest', { count: data.streak.longest })}</p>
            </div>
          </div>
        </Card>
        <Card className="flex items-center gap-4 p-5">
          <div className="relative">
            <GoalRing value={data.todayXp} goal={data.dailyGoal} />
            <Target className={cn('absolute inset-0 m-auto size-7', data.todayXp >= data.dailyGoal ? 'text-success' : 'text-primary')} />
          </div>
          <div>
            <p className="text-sm text-muted-foreground">{t('achievements.today')}</p>
            <p className="text-xl font-semibold tabular-nums">{t('achievements.todayGoal', { xp: data.todayXp, goal: data.dailyGoal })}</p>
            {data.todayXp >= data.dailyGoal && <p className="text-sm text-success">{t('achievements.goalMet')}</p>}
          </div>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">{t('achievements.heatmap')}</CardTitle>
        </CardHeader>
        <CardContent>
          <Heatmap days={data.days} goal={data.dailyGoal} />
        </CardContent>
      </Card>

      <div className="grid gap-4 lg:grid-cols-[1fr_300px]">
        <Card>
          <CardHeader className="flex-row items-center justify-between space-y-0">
            <CardTitle className="flex items-center gap-2 text-base">
              <Award className="size-4" />
              {t('achievements.badges')}
            </CardTitle>
            <span className="text-sm text-muted-foreground">{t('achievements.unlockedCount', { count: unlocked, total: data.achievements.length })}</span>
          </CardHeader>
          <CardContent className="space-y-5">
            {groups.map((g) => (
              <section key={g} className="space-y-2">
                <h3 className="text-xs font-medium uppercase tracking-wide text-muted-foreground">{t(`achievements.groups.${g}`)}</h3>
                <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
                  {data.achievements.filter((a) => a.group === g).map((a) => (
                    <BadgeTile key={a.key} a={a} />
                  ))}
                </div>
              </section>
            ))}
          </CardContent>
        </Card>
        <Card className="h-fit">
          <CardHeader>
            <CardTitle className="text-base">{t('achievements.howXp')}</CardTitle>
          </CardHeader>
          <CardContent>
            <ul className="space-y-2 text-sm">
              {rules.map(([k, xp, bonus]) => (
                <li key={k} className="flex gap-2">
                  <Star className="mt-0.5 size-3.5 shrink-0 text-warning" />
                  {t(`achievements.rules.${k}`, { xp, bonus })}
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
