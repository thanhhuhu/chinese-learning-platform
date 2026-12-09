import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { useTranslation } from 'react-i18next';
import type { TFunction } from 'i18next';
import { Flag, Route } from 'lucide-react';
import { EXAM_LEVELS, TOCFL_BANDS, type ExamLevelSummary, type ExamSystem } from '@clp/shared';
import { Card } from '@/components/ui/card';
import { Badge, Skeleton } from '@/components/ui/misc';
import { EmptyState, ErrorState, PageHeader } from '@/components/common/states';
import { usePaths } from '@/features/content-api';
import { cn } from '@/lib/utils';

const SYSTEMS: ExamSystem[] = ['hsk2', 'hsk3', 'tocfl'];

export function ProgressBar({ total, inVocabulary, mastered, className }: { total: number; inVocabulary: number; mastered: number; className?: string }) {
  const pct = (n: number) => `${total ? (100 * n) / total : 0}%`;
  return (
    <div className={cn('relative h-2 overflow-hidden rounded-full bg-muted', className)} aria-hidden>
      <div className="absolute inset-y-0 left-0 bg-primary/35" style={{ width: pct(inVocabulary) }} />
      <div className="absolute inset-y-0 left-0 bg-success" style={{ width: pct(mastered) }} />
    </div>
  );
}

export function levelName(system: ExamSystem, level: number, t: TFunction) {
  if (system === 'tocfl') {
    const b = TOCFL_BANDS.find((x) => x.level === level);
    return b ? `${b.zh} · ${b.cefr}` : `TOCFL ${level}`;
  }
  if (system === 'hsk3' && level === 7) return t('paths.hsk3Advanced');
  return t('paths.level', { level });
}

function LevelCard({ s, target }: { s: ExamLevelSummary; target: boolean }) {
  const { t } = useTranslation();
  const pct = s.total ? Math.round((100 * s.inVocabulary) / s.total) : 0;
  return (
    <Link to={`/paths/${s.system}/${s.level}`} className="group">
      <Card className={cn('flex h-full flex-col gap-3 p-4 transition-colors group-hover:border-primary/50', target && 'border-primary ring-1 ring-primary/40')}>
        <div className="flex items-start justify-between gap-2">
          <div>
            <p className="text-xs font-medium tracking-wide text-muted-foreground uppercase">{s.system === 'tocfl' ? 'TOCFL' : s.system === 'hsk3' ? 'HSK 3.0' : 'HSK 2.0'}</p>
            <p lang={s.system === 'tocfl' ? 'zh-Hant' : undefined} className="text-lg font-semibold">
              {levelName(s.system, s.level, t)}
            </p>
          </div>
          {target && (
            <Badge>
              <Flag className="size-3" /> {t('paths.target')}
            </Badge>
          )}
        </div>
        <p className="text-sm text-muted-foreground">{t('paths.words', { count: s.total })}</p>
        <div className="mt-auto space-y-1.5">
          <ProgressBar total={s.total} inVocabulary={s.inVocabulary} mastered={s.mastered} />
          <div className="flex justify-between text-xs text-muted-foreground tabular-nums">
            <span>{t('paths.inVocab', { count: s.inVocabulary, pct })}</span>
            <span>{t('paths.masteredCount', { count: s.mastered })}</span>
          </div>
        </div>
      </Card>
    </Link>
  );
}

export function PathsPage() {
  const { t } = useTranslation();
  const paths = usePaths();
  const [system, setSystem] = useState<ExamSystem>('hsk2');
  const target = paths.data?.target;
  useEffect(() => {
    if (target?.exam === 'tocfl') setSystem('tocfl');
  }, [target?.exam]);

  const levels = (paths.data?.levels ?? []).filter((l) => l.system === system && EXAM_LEVELS[system].includes(l.level));
  const isTarget = (l: ExamLevelSummary) =>
    !!target && target.level === l.level && ((target.exam === 'hsk' && l.system === 'hsk2') || (target.exam === 'tocfl' && l.system === 'tocfl'));

  return (
    <div>
      <PageHeader title={t('paths.title')} description={t('paths.subtitle')} />
      <div className="mb-6 flex flex-wrap gap-1 border-b" role="tablist">
        {SYSTEMS.map((s) => (
          <button
            key={s}
            role="tab"
            aria-selected={system === s}
            onClick={() => setSystem(s)}
            className={cn(
              'border-b-2 px-4 py-2 text-sm font-medium transition-colors',
              system === s ? 'border-primary text-foreground' : 'border-transparent text-muted-foreground hover:text-foreground',
            )}
          >
            {t(`paths.system.${s}`)}
          </button>
        ))}
      </div>
      <p className="mb-4 text-sm text-muted-foreground">{t(`paths.systemHint.${system}`)}</p>

      {paths.isError ? (
        <ErrorState onRetry={() => void paths.refetch()} />
      ) : paths.isLoading ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {Array.from({ length: 6 }, (_, i) => (
            <Skeleton key={i} className="h-36" />
          ))}
        </div>
      ) : levels.length ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {levels.map((l) => (
            <LevelCard key={`${l.system}${l.level}`} s={l} target={isTarget(l)} />
          ))}
        </div>
      ) : (
        <EmptyState icon={Route} title={t('paths.notLoaded')} body={t(system === 'tocfl' ? 'paths.notLoadedTocfl' : 'paths.notLoadedBody')} />
      )}
      <div className="mt-6 flex items-center gap-4 text-xs text-muted-foreground">
        <span className="flex items-center gap-1.5">
          <span className="inline-block size-2.5 rounded-full bg-primary/35" /> {t('paths.legendVocab')}
        </span>
        <span className="flex items-center gap-1.5">
          <span className="inline-block size-2.5 rounded-full bg-success" /> {t('paths.legendMastered')}
        </span>
      </div>
      <p className="mt-2 text-xs text-muted-foreground">{t('paths.sourceNote')}</p>
    </div>
  );
}
