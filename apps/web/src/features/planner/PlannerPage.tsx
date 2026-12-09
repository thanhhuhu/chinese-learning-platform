import { useMemo, useState } from 'react';
import { Link } from 'react-router';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { Bell, CalendarDays, CheckCircle2, ChevronLeft, ChevronRight, Circle, Plus, Target, Trash2 } from 'lucide-react';
import {
  goalMetrics, goalPeriods, plannerTaskKinds, type ActivityDay, type GoalProgress, type LearningGoalInput, type PlannerTask, type PlannerTaskKind,
} from '@clp/shared';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input, Label, NativeSelect } from '@/components/ui/input';
import { Skeleton, Switch } from '@/components/ui/misc';
import { ErrorState, PageHeader } from '@/components/common/states';
import { cn } from '@/lib/utils';
import { localeFor } from '@/lib/interval';
import { useUi } from '@/stores/ui';
import { useSettings, useUpdateSettings } from '@/features/settings/api';
import { useCalendar, useDeleteGoal, useDeleteTask, useGoals, useSaveGoal, useSaveTask } from '@/features/assist/api';

const KIND_LINK: Record<PlannerTaskKind, string | null> = {
  review: '/flashcards/review', vocabulary: '/vocabulary', writing: '/writing', listening: '/listening', reading: '/reading', grammar: '/grammar', exercise: '/exercises', custom: null,
};

const pad = (n: number) => String(n).padStart(2, '0');
const isoDay = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const monthOf = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}`;

function GoalsCard() {
  const { t } = useTranslation();
  const goals = useGoals();
  const save = useSaveGoal();
  const remove = useDeleteGoal();
  const [draft, setDraft] = useState<LearningGoalInput>({ period: 'day', metric: 'study_minutes', target: 15 });

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base">
          <Target className="size-4" />
          {t('planner.goals')}
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        {goals.isLoading ? (
          <Skeleton className="h-20" />
        ) : goals.data?.length ? (
          <ul className="space-y-3">
            {goals.data.map((g: GoalProgress) => {
              const pct = Math.min(100, (g.current / g.target) * 100);
              return (
                <li key={g.id} className="space-y-1">
                  <div className="flex items-center justify-between gap-2 text-sm">
                    <span>
                      {t(`planner.metric.${g.metric}`)} · <span className="text-muted-foreground">{t(`planner.period.${g.period}`)}</span>
                    </span>
                    <span className="flex items-center gap-1">
                      <span className={cn('tabular-nums', pct >= 100 && 'font-medium text-success')}>
                        {g.current}/{g.target}
                      </span>
                      <Button variant="ghost" size="icon-sm" aria-label={t('common.delete')} onClick={() => remove.mutate(g.id)}>
                        <Trash2 />
                      </Button>
                    </span>
                  </div>
                  <div className="h-2 overflow-hidden rounded-full bg-muted">
                    <div className={cn('h-full rounded-full', pct >= 100 ? 'bg-success' : 'bg-primary')} style={{ width: `${pct}%` }} />
                  </div>
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="text-sm text-muted-foreground">{t('planner.noGoals')}</p>
        )}
        <form
          className="flex flex-wrap items-end gap-2 border-t pt-4"
          onSubmit={(e) => {
            e.preventDefault();
            save.mutate(draft, { onSuccess: () => toast.success(t('common.saved')) });
          }}
        >
          <NativeSelect aria-label={t('planner.metric.study_minutes')} value={draft.metric} onChange={(e) => setDraft({ ...draft, metric: e.target.value as LearningGoalInput['metric'] })} className="w-auto">
            {goalMetrics.map((m) => (
              <option key={m} value={m}>
                {t(`planner.metric.${m}`)}
              </option>
            ))}
          </NativeSelect>
          <NativeSelect aria-label={t('planner.period.day')} value={draft.period} onChange={(e) => setDraft({ ...draft, period: e.target.value as LearningGoalInput['period'] })} className="w-auto">
            {goalPeriods.map((p) => (
              <option key={p} value={p}>
                {t(`planner.period.${p}`)}
              </option>
            ))}
          </NativeSelect>
          <Input aria-label={t('planner.target')} type="number" min={1} max={100000} value={draft.target} onChange={(e) => setDraft({ ...draft, target: Math.max(1, Number(e.target.value) || 1) })} className="w-24" />
          <Button type="submit" variant="outline" disabled={save.isPending}>
            <Plus />
            {t('planner.addGoal')}
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}

function RemindersCard() {
  const { t } = useTranslation();
  const settings = useSettings();
  const update = useUpdateSettings();
  const [perm, setPerm] = useState<NotificationPermission | 'unsupported'>(typeof Notification === 'undefined' ? 'unsupported' : Notification.permission);
  const s = settings.data;
  if (!s) return <Skeleton className="h-40" />;
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base">
          <Bell className="size-4" />
          {t('planner.reminders')}
        </CardTitle>
        <CardDescription>{t('planner.reminderNote')}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        <label className="flex items-center justify-between gap-3 text-sm">
          {t('planner.reminderEnable')}
          <Switch checked={s.reminderEnabled} onCheckedChange={(v) => update.mutate({ reminderEnabled: v })} />
        </label>
        <div className="flex items-center justify-between gap-3">
          <Label htmlFor="reminder-time">{t('planner.reminderTime')}</Label>
          <Input
            id="reminder-time"
            type="time"
            className="w-32"
            defaultValue={s.reminderTime}
            disabled={!s.reminderEnabled}
            onBlur={(e) => e.target.value && e.target.value !== s.reminderTime && update.mutate({ reminderTime: e.target.value })}
          />
        </div>
        {perm === 'granted' ? (
          <p className="text-sm text-success">{t('planner.notificationsOn')}</p>
        ) : perm === 'denied' ? (
          <p className="text-sm text-muted-foreground">{t('planner.notificationsBlocked')}</p>
        ) : perm === 'default' ? (
          <Button variant="outline" size="sm" onClick={() => void Notification.requestPermission().then(setPerm)}>
            {t('planner.allowNotifications')}
          </Button>
        ) : null}
      </CardContent>
    </Card>
  );
}

function DayPanel({ date, activity, tasks }: { date: string; activity?: ActivityDay & { xp: number }; tasks: PlannerTask[] }) {
  const { t } = useTranslation();
  const lang = useUi((s) => s.language);
  const save = useSaveTask();
  const remove = useDeleteTask();
  const [title, setTitle] = useState('');
  const [kind, setKind] = useState<PlannerTaskKind>('review');
  const [minutes, setMinutes] = useState('');
  const parts = activity
    ? (['words', 'reviews', 'writing', 'practice', 'exercises', 'readings'] as const).filter((k) => activity[k] > 0).map((k) => t(`planner.activityParts.${k}`, { n: activity[k] }))
    : [];
  return (
    <Card className="h-fit">
      <CardHeader>
        <CardTitle className="text-base">
          {t('planner.dayTitle', { date: new Date(`${date}T00:00:00`).toLocaleDateString(localeFor(lang), { weekday: 'long', day: 'numeric', month: 'long' }) })}
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        <section className="space-y-1">
          <h3 className="text-xs font-medium uppercase tracking-wide text-muted-foreground">{t('planner.activity')}</h3>
          {activity && (activity.xp > 0 || activity.studySeconds > 0) ? (
            <>
              <p className="text-sm font-medium">{t('planner.activitySummary', { xp: activity.xp, minutes: Math.round(activity.studySeconds / 60) })}</p>
              {parts.length > 0 && <p className="text-sm text-muted-foreground">{parts.join(' · ')}</p>}
            </>
          ) : (
            <p className="text-sm text-muted-foreground">{t('planner.noActivity')}</p>
          )}
        </section>
        <section className="space-y-2">
          <h3 className="text-xs font-medium uppercase tracking-wide text-muted-foreground">{t('planner.tasks')}</h3>
          {tasks.length ? (
            <ul className="space-y-1">
              {tasks.map((task) => (
                <li key={task.id} className="group flex items-start gap-2 text-sm">
                  <button aria-label={task.title} onClick={() => save.mutate({ id: task.id, done: !task.doneAt })} className="text-muted-foreground hover:text-primary">
                    {task.doneAt ? <CheckCircle2 className="size-5 text-success" /> : <Circle className="size-5" />}
                  </button>
                  <span className="min-w-0 flex-1">
                    <span className={cn('block', task.doneAt && 'text-muted-foreground line-through')}>{task.title}</span>
                    <span className="block text-xs text-muted-foreground">
                      {t(`planner.kinds.${task.kind}`)}
                      {task.targetMinutes ? ` · ${task.targetMinutes}′` : ''}
                    </span>
                  </span>
                  {KIND_LINK[task.kind] && !task.doneAt && (
                    <Button asChild variant="ghost" size="sm" className="h-7">
                      <Link to={KIND_LINK[task.kind]!}>{t('planner.open')}</Link>
                    </Button>
                  )}
                  <Button variant="ghost" size="icon-sm" className="opacity-0 group-hover:opacity-100 focus:opacity-100" aria-label={t('common.delete')} onClick={() => remove.mutate(task.id)}>
                    <Trash2 />
                  </Button>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-muted-foreground">{t('planner.noTasks')}</p>
          )}
          <form
            className="space-y-2 border-t pt-3"
            onSubmit={(e) => {
              e.preventDefault();
              if (!title.trim()) return;
              save.mutate(
                { dueDate: date, title: title.trim(), kind, targetMinutes: minutes ? Number(minutes) : null },
                { onSuccess: () => { setTitle(''); setMinutes(''); } },
              );
            }}
          >
            <Input aria-label={t('planner.taskTitle')} value={title} onChange={(e) => setTitle(e.target.value)} placeholder={t('planner.taskTitlePlaceholder')} maxLength={200} />
            <div className="flex flex-wrap gap-2">
              <NativeSelect aria-label={t('planner.taskKind')} value={kind} onChange={(e) => setKind(e.target.value as PlannerTaskKind)} className="min-w-32 flex-1">
                {plannerTaskKinds.map((k) => (
                  <option key={k} value={k}>
                    {t(`planner.kinds.${k}`)}
                  </option>
                ))}
              </NativeSelect>
              <Input aria-label={t('planner.minutes')} placeholder={t('planner.minutes')} type="number" min={1} max={600} value={minutes} onChange={(e) => setMinutes(e.target.value)} className="w-24" />
              <Button type="submit" disabled={!title.trim() || save.isPending} className="w-full">
                <Plus />
                {t('planner.addTask')}
              </Button>
            </div>
          </form>
        </section>
      </CardContent>
    </Card>
  );
}

function Calendar({ month, setMonth, selected, onSelect, days, tasks }: {
  month: Date; setMonth: (d: Date) => void; selected: string; onSelect: (d: string) => void;
  days: Map<string, ActivityDay & { xp: number }>; tasks: PlannerTask[];
}) {
  const { t } = useTranslation();
  const lang = useUi((s) => s.language);
  const today = isoDay(new Date());
  const first = new Date(month.getFullYear(), month.getMonth(), 1);
  const lead = (first.getDay() + 6) % 7;
  const count = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate();
  const cells = [...Array(lead).fill(null), ...Array.from({ length: count }, (_, i) => isoDay(new Date(month.getFullYear(), month.getMonth(), i + 1)))];
  const weekdayNames = Array.from({ length: 7 }, (_, i) => new Date(2024, 0, 1 + i).toLocaleDateString(localeFor(lang), { weekday: 'short' }));
  const maxXp = Math.max(1, ...[...days.values()].map((d) => d.xp));
  return (
    <Card>
      <CardHeader className="flex-row items-center justify-between space-y-0">
        <CardTitle className="flex items-center gap-2 text-base capitalize">
          <CalendarDays className="size-4" />
          {month.toLocaleDateString(localeFor(lang), { month: 'long', year: 'numeric' })}
        </CardTitle>
        <div className="flex gap-1">
          <Button variant="ghost" size="icon-sm" aria-label={t('planner.prevMonth')} onClick={() => setMonth(new Date(month.getFullYear(), month.getMonth() - 1, 1))}>
            <ChevronLeft />
          </Button>
          <Button variant="outline" size="sm" onClick={() => { setMonth(new Date()); onSelect(today); }}>
            {t('planner.today')}
          </Button>
          <Button variant="ghost" size="icon-sm" aria-label={t('planner.nextMonth')} onClick={() => setMonth(new Date(month.getFullYear(), month.getMonth() + 1, 1))}>
            <ChevronRight />
          </Button>
        </div>
      </CardHeader>
      <CardContent>
        <div className="grid grid-cols-7 gap-1 text-center text-xs text-muted-foreground">
          {weekdayNames.map((w) => (
            <span key={w} className="py-1">{w}</span>
          ))}
        </div>
        <div className="grid grid-cols-7 gap-1">
          {cells.map((d, i) => {
            if (!d) return <span key={`e${i}`} />;
            const a = days.get(d);
            const dayTasks = tasks.filter((x) => x.dueDate === d);
            const open = dayTasks.filter((x) => !x.doneAt).length;
            const intensity = a ? a.xp / maxXp : 0;
            return (
              <button
                key={d}
                onClick={() => onSelect(d)}
                aria-pressed={selected === d}
                aria-label={d}
                className={cn(
                  'relative flex aspect-square flex-col items-center justify-start rounded-md border p-1 text-sm transition-colors hover:border-primary',
                  selected === d ? 'border-primary ring-2 ring-primary/30' : 'border-transparent',
                  d === today && 'font-semibold text-primary',
                )}
                style={a && a.xp > 0 ? { backgroundColor: `color-mix(in oklab, var(--primary) ${Math.round(12 + intensity * 45)}%, transparent)` } : undefined}
              >
                <span>{Number(d.slice(8))}</span>
                {a && a.xp > 0 && <span className="text-[10px] tabular-nums text-foreground/70">{a.xp}</span>}
                {dayTasks.length > 0 && (
                  <span className={cn('absolute bottom-1 size-1.5 rounded-full', open ? 'bg-warning' : 'bg-success')} />
                )}
              </button>
            );
          })}
        </div>
      </CardContent>
    </Card>
  );
}

export function PlannerPage() {
  const { t } = useTranslation();
  const [month, setMonth] = useState(() => new Date());
  const [selected, setSelected] = useState(() => isoDay(new Date()));
  const cal = useCalendar(monthOf(month));
  const days = useMemo(() => new Map((cal.data?.days ?? []).map((d) => [d.date, d])), [cal.data]);
  const tasks = cal.data?.tasks ?? [];

  return (
    <div className="space-y-4">
      <PageHeader title={t('planner.title')} description={t('planner.subtitle')} />
      <div className="grid gap-4 lg:grid-cols-[1fr_360px]">
        <div className="space-y-4">
          {cal.isError ? (
            <ErrorState onRetry={() => void cal.refetch()} />
          ) : cal.isLoading ? (
            <Skeleton className="h-96" />
          ) : (
            <Calendar month={month} setMonth={setMonth} selected={selected} onSelect={setSelected} days={days} tasks={tasks} />
          )}
          <GoalsCard />
        </div>
        <div className="space-y-4">
          {selected.startsWith(monthOf(month)) && <DayPanel date={selected} activity={days.get(selected)} tasks={tasks.filter((x) => x.dueDate === selected)} />}
          <RemindersCard />
        </div>
      </div>
    </div>
  );
}
