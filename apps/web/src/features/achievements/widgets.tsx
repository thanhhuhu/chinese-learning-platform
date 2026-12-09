import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { motion } from 'framer-motion';
import { BookMarked, BookOpen, Bot, Dumbbell, Flame, Layers, PenLine, SpellCheck, Star, type LucideIcon } from 'lucide-react';
import type { AchievementGroup, AchievementStatus, GamificationSummary } from '@clp/shared';
import { localeFor } from '@/lib/interval';
import { useUi } from '@/stores/ui';

export const GROUP_ICON: Record<AchievementGroup, LucideIcon> = {
  vocabulary: BookMarked, review: Layers, streak: Flame, writing: PenLine, reading: BookOpen, exercise: Dumbbell, grammar: SpellCheck, xp: Star, ai: Bot,
};

export function useBadgeName() {
  const { t } = useTranslation();
  const lang = useUi((s) => s.language);
  return (a: Pick<AchievementStatus, 'metric' | 'threshold'>) => t(`achievements.metric.${a.metric}`, { n: a.threshold.toLocaleString(localeFor(lang)) });
}

/** Toasts badges unlocked since the last summary. */
export function useBadgeToasts(data: GamificationSummary | undefined) {
  const { t } = useTranslation();
  const name = useBadgeName();
  useEffect(() => {
    if (!data?.enabled || !data.newlyUnlocked.length) return;
    for (const key of data.newlyUnlocked.slice(0, 3)) {
      const a = data.achievements.find((x) => x.key === key);
      if (a) toast.success(t('achievements.newBadge', { name: name(a) }), { icon: '🏅' });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data?.newlyUnlocked.join(',')]);
}

/** A ring that fills as today's XP approaches the goal. */
export function GoalRing({ value, goal, size = 96 }: { value: number; goal: number; size?: number }) {
  const r = size / 2 - 7;
  const c = 2 * Math.PI * r;
  const frac = Math.min(1, value / Math.max(1, goal));
  return (
    <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="-rotate-90" aria-hidden>
      <circle cx={size / 2} cy={size / 2} r={r} fill="none" strokeWidth={8} className="stroke-muted" />
      <motion.circle
        cx={size / 2}
        cy={size / 2}
        r={r}
        fill="none"
        strokeWidth={8}
        strokeLinecap="round"
        className={frac >= 1 ? 'stroke-success' : 'stroke-primary'}
        strokeDasharray={c}
        initial={{ strokeDashoffset: c }}
        animate={{ strokeDashoffset: c * (1 - frac) }}
        transition={{ duration: 0.6 }}
      />
    </svg>
  );
}

export function LevelBar({ data }: { data: GamificationSummary }) {
  const { t } = useTranslation();
  const pct = (data.level.current / data.level.needed) * 100;
  return (
    <div className="space-y-1.5">
      <div className="flex items-baseline justify-between gap-2">
        <span className="text-lg font-semibold">{t('achievements.level', { level: data.level.level })}</span>
        <span className="text-xs tabular-nums text-muted-foreground">
          {t('achievements.xpToNext', { current: data.level.current, needed: data.level.needed, next: data.level.level + 1 })}
        </span>
      </div>
      <div className="h-2.5 overflow-hidden rounded-full bg-muted" role="progressbar" aria-valuenow={data.level.current} aria-valuemax={data.level.needed}>
        <motion.div className="h-full rounded-full bg-primary" initial={{ width: 0 }} animate={{ width: `${pct}%` }} transition={{ duration: 0.6 }} />
      </div>
    </div>
  );
}

