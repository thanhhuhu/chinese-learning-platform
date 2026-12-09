import { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { useTranslation } from 'react-i18next';
import { Bookmark, CheckCircle2, Dumbbell, Search, SpellCheck } from 'lucide-react';
import { toast } from 'sonner';
import type { GrammarPointSummary } from '@clp/shared';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input, NativeSelect } from '@/components/ui/input';
import { Badge, Skeleton } from '@/components/ui/misc';
import { EmptyState, ErrorState, PageHeader } from '@/components/common/states';
import { useDebounce } from '@/hooks/useDebounce';
import { useGrammarList, useStartExercise, type GrammarFilters } from '@/features/content-api';
import { cn } from '@/lib/utils';
import { useUi } from '@/stores/ui';

export function grammarTitle(g: Pick<GrammarPointSummary, 'titleVi' | 'titleEn'>, lang: string) {
  return lang === 'en' ? g.titleEn : g.titleVi;
}

function GrammarCard({ g }: { g: GrammarPointSummary }) {
  const { t } = useTranslation();
  const lang = useUi((s) => s.language);
  return (
    <Link to={`/grammar/${g.slug}`} className="group">
      <Card className="flex h-full flex-col gap-2 p-4 transition-colors group-hover:border-primary/50">
        <div className="flex items-start justify-between gap-2">
          <p lang="zh" className="text-lg font-medium">
            {g.titleZh}
          </p>
          <div className="flex shrink-0 items-center gap-1">
            {g.bookmarked && <Bookmark className="size-4 fill-primary text-primary" aria-label={t('grammar.bookmarked')} />}
            {g.status === 'known' && <CheckCircle2 className="size-4 text-success" aria-label={t('grammar.status.known')} />}
            {g.status === 'learning' && <Badge variant="warning">{t('grammar.status.learning')}</Badge>}
          </div>
        </div>
        <p className="text-sm font-medium">{grammarTitle(g, lang)}</p>
        {g.structure && (
          <p lang="zh" className="rounded bg-muted px-2 py-1 font-mono text-xs">
            {g.structure}
          </p>
        )}
        <p className="line-clamp-2 text-sm text-muted-foreground">{lang === 'en' ? g.summaryEn : g.summaryVi}</p>
        <div className="mt-auto flex items-center gap-2 pt-1 text-xs text-muted-foreground">
          {g.kind === 'comparison' && <Badge variant="default">{t('grammar.comparison')}</Badge>}
          <span>{t('grammar.exercises', { count: g.exerciseCount })}</span>
        </div>
      </Card>
    </Link>
  );
}

export function GrammarPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [q, setQ] = useState('');
  const [level, setLevel] = useState('');
  const [kind, setKind] = useState<'' | 'point' | 'comparison'>('');
  const [status, setStatus] = useState<'' | NonNullable<GrammarFilters['status']>>('');
  const debounced = useDebounce(q, 250);
  const filters: GrammarFilters = { q: debounced || undefined, level: level ? Number(level) : undefined, kind: kind || undefined, status: status || undefined };
  const list = useGrammarList(filters);
  const start = useStartExercise();

  const byLevel = useMemo(() => {
    const groups = new Map<number, GrammarPointSummary[]>();
    for (const g of list.data ?? []) {
      const k = g.hskLevel ?? 0;
      if (!groups.has(k)) groups.set(k, []);
      groups.get(k)!.push(g);
    }
    return [...groups].sort((a, b) => a[0] - b[0]);
  }, [list.data]);

  const known = (list.data ?? []).filter((g) => g.status === 'known').length;

  const practiseLevel = (l: number) =>
    start.mutate(
      { source: 'grammar', sourceRef: `level:${l}`, count: 12 },
      { onSuccess: (s) => navigate(`/exercises/session/${s.id}`), onError: (e) => toast.error(e.message) },
    );

  return (
    <div>
      <PageHeader title={t('grammar.title')} description={t('grammar.subtitle')} />

      <div className="mb-4 flex flex-col gap-2 md:flex-row md:items-center">
        <div className="relative flex-1">
          <Search className="absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t('grammar.search')} className="pl-9" aria-label={t('grammar.search')} />
        </div>
        <NativeSelect value={level} onChange={(e) => setLevel(e.target.value)} aria-label={t('grammar.level')} className="md:w-36">
          <option value="">{t('grammar.allLevels')}</option>
          {[1, 2, 3].map((l) => (
            <option key={l} value={l}>
              HSK {l}
            </option>
          ))}
        </NativeSelect>
        <NativeSelect value={status} onChange={(e) => setStatus(e.target.value as typeof status)} aria-label={t('grammar.statusFilter')} className="md:w-44">
          <option value="">{t('grammar.anyStatus')}</option>
          <option value="none">{t('grammar.status.none')}</option>
          <option value="learning">{t('grammar.status.learning')}</option>
          <option value="known">{t('grammar.status.known')}</option>
          <option value="bookmarked">{t('grammar.bookmarked')}</option>
        </NativeSelect>
      </div>
      <div className="mb-6 flex flex-wrap items-center gap-1" role="tablist">
        {(['', 'point', 'comparison'] as const).map((k) => (
          <button
            key={k || 'all'}
            role="tab"
            aria-selected={kind === k}
            onClick={() => setKind(k)}
            className={cn('rounded-full border px-3 py-1 text-sm transition-colors', kind === k ? 'border-primary bg-primary text-primary-foreground' : 'hover:bg-muted')}
          >
            {k === '' ? t('common.all') : k === 'point' ? t('grammar.points') : t('grammar.comparisons')}
          </button>
        ))}
        {list.data && (
          <span className="ml-auto text-sm text-muted-foreground">{t('grammar.knownCount', { known, total: list.data.length })}</span>
        )}
      </div>

      {list.isError ? (
        <ErrorState onRetry={() => void list.refetch()} />
      ) : list.isLoading ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {Array.from({ length: 6 }, (_, i) => (
            <Skeleton key={i} className="h-40" />
          ))}
        </div>
      ) : byLevel.length ? (
        <div className="space-y-8">
          {byLevel.map(([l, items]) => (
            <section key={l} aria-labelledby={`lvl-${l}`}>
              <div className="mb-3 flex items-center justify-between gap-2">
                <h2 id={`lvl-${l}`} className="text-lg font-semibold">
                  {l ? `HSK ${l}` : t('grammar.otherLevel')}
                </h2>
                {l > 0 && (
                  <Button size="sm" variant="outline" onClick={() => practiseLevel(l)} disabled={start.isPending}>
                    <Dumbbell /> {t('grammar.practiseLevel', { level: l })}
                  </Button>
                )}
              </div>
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {items.map((g) => (
                  <GrammarCard key={g.slug} g={g} />
                ))}
              </div>
            </section>
          ))}
        </div>
      ) : (
        <EmptyState icon={SpellCheck} title={t('grammar.empty')} body={t('grammar.emptyBody')} />
      )}
      <p className="mt-6 text-xs text-muted-foreground">{t('grammar.contentNote')}</p>
    </div>
  );
}
