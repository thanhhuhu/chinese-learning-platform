import { Link } from 'react-router';
import { useTranslation } from 'react-i18next';
import { Flame, Target, Trophy } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { cn } from '@/lib/utils';
import { useSettings } from '@/features/settings/api';
import { useGamification } from '@/features/assist/api';
import { GoalRing, LevelBar, useBadgeToasts } from './widgets';

/** Level, today's XP against the goal and the streak, for the dashboard. Hidden when points are turned off. */
export function DashboardProgress() {
  const { t } = useTranslation();
  const settings = useSettings();
  const enabled = settings.data?.gamificationEnabled ?? false;
  const q = useGamification(enabled);
  useBadgeToasts(q.data);
  if (!enabled || !q.data?.enabled) return null;
  const d = q.data;
  return (
    <Card className="flex flex-col gap-4 p-4 sm:flex-row sm:items-center md:p-5">
      <div className="flex items-center gap-4">
        <div className="relative">
          <GoalRing value={d.todayXp} goal={d.dailyGoal} size={72} />
          <Target className={cn('absolute inset-0 m-auto size-5', d.todayXp >= d.dailyGoal ? 'text-success' : 'text-primary')} />
        </div>
        <div>
          <p className="text-sm text-muted-foreground">{t('achievements.dashboardCard')}</p>
          <p className="text-lg font-semibold tabular-nums">{t('achievements.todayGoal', { xp: d.todayXp, goal: d.dailyGoal })}</p>
          <p className="flex items-center gap-1 text-xs text-muted-foreground">
            <Flame className="size-3.5 text-warning" />
            {t('achievements.streakDays', { count: d.streak.current })}
          </p>
        </div>
      </div>
      <div className="flex-1 sm:px-4">
        <LevelBar data={d} />
      </div>
      <Button variant="outline" size="sm" asChild>
        <Link to="/achievements">
          <Trophy />
          {t('achievements.viewAll')}
        </Link>
      </Button>
    </Card>
  );
}
