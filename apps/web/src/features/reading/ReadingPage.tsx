import { useMemo, useState } from 'react';
import { Link } from 'react-router';
import { useTranslation } from 'react-i18next';
import { BookOpen, BookOpenCheck, CheckCircle2, Plus, Type } from 'lucide-react';
import type { ReadingMaterialSummary } from '@clp/shared';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Badge, Skeleton } from '@/components/ui/misc';
import { EmptyState, ErrorState, PageHeader, StatCard } from '@/components/common/states';
import { useReadingMaterials } from '@/features/content-api';
import { cn } from '@/lib/utils';
import { useUi } from '@/stores/ui';

function TextCard({ m }: { m: ReadingMaterialSummary }) {
  const { t } = useTranslation();
  const lang = useUi((s) => s.language);
  const subtitle = lang === 'en' ? m.titleEn : lang === 'vi' ? m.titleVi : null;
  return (
    <Link to={`/reading/${m.id}`} className="group">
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
          <span>{t('reading.chars', { count: m.charCount })}</span>
          {m.questionCount > 0 && <span>· {t('reading.questions', { count: m.questionCount })}</span>}
          <Badge variant={m.source === 'app' ? 'default' : 'outline'}>{t(`reading.source.${m.source}`)}</Badge>
          {m.timesRead > 0 && (
            <Badge variant={m.bestScore === null || m.bestScore >= 80 ? 'success' : 'warning'} className="ml-auto">
              <CheckCircle2 className="size-3" />
              {m.bestScore !== null ? t('reading.best', { score: m.bestScore }) : t('reading.read')}
            </Badge>
          )}
        </div>
      </Card>
    </Link>
  );
}

const LEVEL_FILTERS = ['all', '1', '2', '3', '4', 'mine'] as const;

export function ReadingPage() {
  const { t } = useTranslation();
  const materials = useReadingMaterials();
  const [filter, setFilter] = useState<(typeof LEVEL_FILTERS)[number]>('all');
  const items = useMemo(() => {
    const all = materials.data ?? [];
    if (filter === 'all') return all;
    if (filter === 'mine') return all.filter((m) => m.source === 'user');
    return all.filter((m) => m.hskLevel === Number(filter));
  }, [materials.data, filter]);
  const read = (materials.data ?? []).filter((m) => m.timesRead > 0);
  const scored = read.filter((m) => m.bestScore !== null);
  const chars = read.reduce((n, m) => n + m.charCount * m.timesRead, 0);

  return (
    <div>
      <PageHeader
        title={t('reading.title')}
        description={t('reading.subtitle')}
        actions={
          <Button asChild>
            <Link to="/reading/new">
              <Plus /> {t('reading.newText')}
            </Link>
          </Button>
        }
      />

      <div className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-3">
        {materials.isLoading ? (
          Array.from({ length: 3 }, (_, i) => <Skeleton key={i} className="h-24" />)
        ) : (
          <>
            <StatCard icon={BookOpenCheck} label={t('reading.statRead')} value={`${read.length} / ${materials.data?.length ?? 0}`} />
            <StatCard
              icon={CheckCircle2}
              tone="success"
              label={t('reading.statQuiz')}
              value={scored.length ? `${Math.round(scored.reduce((n, m) => n + (m.bestScore ?? 0), 0) / scored.length)}%` : '—'}
            />
            <StatCard icon={Type} tone="warning" label={t('reading.statChars')} value={chars.toLocaleString()} hint={t('reading.statCharsHint')} />
          </>
        )}
      </div>

      <div className="mb-4 flex flex-wrap gap-1" role="tablist" aria-label={t('reading.filter')}>
        {LEVEL_FILTERS.map((f) => (
          <button
            key={f}
            role="tab"
            aria-selected={filter === f}
            onClick={() => setFilter(f)}
            className={cn(
              'rounded-full border px-3 py-1 text-sm transition-colors',
              filter === f ? 'border-primary bg-primary text-primary-foreground' : 'hover:bg-muted',
            )}
          >
            {f === 'all' ? t('common.all') : f === 'mine' ? t('reading.mine') : `HSK ${f}`}
          </button>
        ))}
      </div>

      {materials.isError ? (
        <ErrorState onRetry={() => void materials.refetch()} />
      ) : materials.isLoading ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {Array.from({ length: 6 }, (_, i) => (
            <Skeleton key={i} className="h-36" />
          ))}
        </div>
      ) : items.length ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {items.map((m) => (
            <TextCard key={m.id} m={m} />
          ))}
        </div>
      ) : (
        <EmptyState
          icon={BookOpen}
          title={t('reading.empty')}
          body={t('reading.emptyBody')}
          action={
            <Button asChild variant="outline">
              <Link to="/reading/new">
                <Plus /> {t('reading.newText')}
              </Link>
            </Button>
          }
        />
      )}
      <p className="mt-6 text-xs text-muted-foreground">{t('reading.contentNote')}</p>
    </div>
  );
}
