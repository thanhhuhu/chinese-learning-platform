import { Link, NavLink } from 'react-router';
import { useTranslation } from 'react-i18next';
import { AudioLines, Ear, Headphones, Keyboard, Mic, Plus } from 'lucide-react';
import type { ListeningMaterialSummary } from '@clp/shared';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Badge, Skeleton } from '@/components/ui/misc';
import { EmptyState, ErrorState, PageHeader, StatCard } from '@/components/common/states';
import { useChineseVoiceAvailable } from '@/components/chinese/AudioButton';
import { useListeningMaterials, usePracticeStats } from '@/features/skills-api';
import { cn } from '@/lib/utils';
import { useUi } from '@/stores/ui';

const TABS = [
  { to: '/listening', key: 'lessons', icon: Headphones, end: true },
  { to: '/listening/tones', key: 'tones', icon: AudioLines },
  { to: '/listening/dictation', key: 'dictation', icon: Keyboard },
  { to: '/listening/pronunciation', key: 'pronunciation', icon: Mic },
] as const;

/** Section header with the four listening and speaking tools. */
export function ListeningHeader({ description, actions }: { description?: string; actions?: React.ReactNode }) {
  const { t } = useTranslation();
  const voice = useChineseVoiceAvailable();
  return (
    <>
      <PageHeader title={t('listening.title')} description={description ?? t('listening.subtitle')} actions={actions} />
      <nav className="-mt-2 mb-6 flex gap-1 overflow-x-auto border-b" aria-label={t('listening.title')}>
        {TABS.map((tab) => (
          <NavLink
            key={tab.key}
            to={tab.to}
            end={'end' in tab}
            className={({ isActive }) =>
              cn(
                'flex shrink-0 items-center gap-2 border-b-2 px-3 py-2 text-sm font-medium transition-colors',
                isActive ? 'border-primary text-foreground' : 'border-transparent text-muted-foreground hover:text-foreground',
              )
            }
          >
            <tab.icon className="size-4" /> {t(`listening.tab.${tab.key}`)}
          </NavLink>
        ))}
      </nav>
      {!voice && (
        <p role="status" className="mb-4 rounded-md border border-warning/40 bg-warning/10 px-3 py-2 text-sm">
          {t('listening.noVoice')}
        </p>
      )}
    </>
  );
}

function LessonCard({ m }: { m: ListeningMaterialSummary }) {
  const { t } = useTranslation();
  const lang = useUi((s) => s.language);
  const subtitle = lang === 'vi' ? m.titleVi : null;
  return (
    <Link to={`/listening/${m.id}`} className="group">
      <Card className="flex h-full flex-col gap-3 p-4 transition-colors group-hover:border-primary/50">
        <div className="flex items-start justify-between gap-2">
          <div>
            <p lang="zh" className="text-lg font-medium">
              {m.title}
            </p>
            {subtitle && <p className="text-sm text-muted-foreground">{subtitle}</p>}
          </div>
          {m.hskLevel && <Badge variant="outline">HSK {m.hskLevel}</Badge>}
        </div>
        {m.description && <p className="line-clamp-2 text-sm text-muted-foreground">{m.description}</p>}
        <div className="mt-auto flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
          <span>{t('listening.lines', { count: m.lineCount })}</span>
          <Badge variant={m.source === 'app' ? 'default' : 'outline'}>{t(`listening.source.${m.source}`)}</Badge>
          {m.bestScore !== null && (
            <Badge variant={m.bestScore >= 80 ? 'success' : 'warning'} className="ml-auto">
              {t('listening.best', { score: m.bestScore })}
            </Badge>
          )}
        </div>
      </Card>
    </Link>
  );
}

export function ListeningPage() {
  const { t } = useTranslation();
  const materials = useListeningMaterials();
  const stats = usePracticeStats(30);
  const s = stats.data?.byKind;
  const pct = (k: 'tone' | 'dictation') => (s && s[k].attempts ? `${Math.round((100 * s[k].correct) / s[k].attempts)}%` : '—');

  return (
    <div>
      <ListeningHeader
        actions={
          <Button asChild>
            <Link to="/listening/new">
              <Plus /> {t('listening.newLesson')}
            </Link>
          </Button>
        }
      />

      <div className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
        {stats.isLoading ? (
          Array.from({ length: 4 }, (_, i) => <Skeleton key={i} className="h-24" />)
        ) : (
          <>
            <StatCard icon={Headphones} label={t('listening.statLessons')} value={s?.listening.attempts ?? 0} hint={t('listening.statLessonsHint', { score: s?.listening.averageScore ?? '—' })} />
            <StatCard icon={AudioLines} tone="success" label={t('listening.statTones')} value={pct('tone')} hint={t('listening.statAttempts', { count: s?.tone.attempts ?? 0 })} />
            <StatCard icon={Keyboard} tone="warning" label={t('listening.statDictation')} value={pct('dictation')} hint={t('listening.statAttempts', { count: s?.dictation.attempts ?? 0 })} />
            <StatCard icon={Mic} tone="muted" label={t('listening.statPronunciation')} value={s?.pronunciation.attempts ?? 0} hint={t('listening.last30')} />
          </>
        )}
      </div>

      {materials.isError ? (
        <ErrorState onRetry={() => void materials.refetch()} />
      ) : materials.isLoading ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {Array.from({ length: 6 }, (_, i) => (
            <Skeleton key={i} className="h-36" />
          ))}
        </div>
      ) : materials.data && materials.data.length ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {materials.data.map((m) => (
            <LessonCard key={m.id} m={m} />
          ))}
        </div>
      ) : (
        <EmptyState icon={Ear} title={t('listening.empty')} body={t('listening.emptyBody')} />
      )}
      <p className="mt-6 text-xs text-muted-foreground">{t('listening.contentNote')}</p>
    </div>
  );
}
