import { useTranslation } from 'react-i18next';
import { localeFor } from '@/lib/interval';
import { useUi } from '@/stores/ui';
import { cn } from '@/lib/utils';

const LEVELS = ['bg-muted', 'bg-primary/25', 'bg-primary/45', 'bg-primary/70', 'bg-primary'];

/** Calendar heatmap: one square per day, weeks as columns, Monday first. */
export function Heatmap({ days, goal }: { days: { date: string; xp: number }[]; goal: number }) {
  const { t } = useTranslation();
  const lang = useUi((s) => s.language);
  if (!days.length) return null;
  const first = new Date(`${days[0]!.date}T00:00:00`);
  const pad = (first.getDay() + 6) % 7; // Monday = 0
  const cells: ({ date: string; xp: number } | null)[] = [...Array(pad).fill(null), ...days];
  const weeks: (typeof cells)[] = [];
  for (let i = 0; i < cells.length; i += 7) weeks.push(cells.slice(i, i + 7));
  const level = (xp: number) => (xp <= 0 ? 0 : xp < goal / 2 ? 1 : xp < goal ? 2 : xp < goal * 2 ? 3 : 4);
  const fmt = (d: string) => new Date(`${d}T00:00:00`).toLocaleDateString(localeFor(lang), { day: 'numeric', month: 'short', year: 'numeric' });
  const monthLabel = (w: (typeof cells)) => {
    const d = w.find((c) => c && c.date.endsWith('-01'));
    return d ? new Date(`${d.date}T00:00:00`).toLocaleDateString(localeFor(lang), { month: 'short' }) : '';
  };
  return (
    <div className="space-y-2">
      <div className="overflow-x-auto pb-1">
        <div className="inline-flex flex-col gap-1">
          <div className="flex gap-[3px] text-[10px] text-muted-foreground">
            {weeks.map((w, i) => (
              <span key={i} className="w-[11px] overflow-visible whitespace-nowrap">{monthLabel(w)}</span>
            ))}
          </div>
          <div className="flex gap-[3px]" role="img" aria-label={t('achievements.heatmap')}>
            {weeks.map((w, i) => (
              <div key={i} className="flex flex-col gap-[3px]">
                {w.map((c, j) =>
                  c ? (
                    <span key={c.date} title={t('achievements.heatmapTip', { date: fmt(c.date), xp: c.xp })} className={cn('size-[11px] rounded-[2px]', LEVELS[level(c.xp)])} />
                  ) : (
                    <span key={`e${j}`} className="size-[11px]" />
                  ),
                )}
              </div>
            ))}
          </div>
        </div>
      </div>
      <div className="flex items-center justify-end gap-1 text-[11px] text-muted-foreground">
        {t('achievements.heatmapLegendLess')}
        {LEVELS.map((c) => (
          <span key={c} className={cn('size-[11px] rounded-[2px]', c)} />
        ))}
        {t('achievements.heatmapLegendMore')}
      </div>
    </div>
  );
}
