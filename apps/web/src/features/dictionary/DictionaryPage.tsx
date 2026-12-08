import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { useTranslation } from 'react-i18next';
import { BookA, Search } from 'lucide-react';
import { Input } from '@/components/ui/input';
import { Card } from '@/components/ui/card';
import { cn } from '@/lib/utils';
import { useDebounce } from '@/hooks/useDebounce';
import { EmptyState, ErrorState, ListSkeleton, PageHeader } from '@/components/common/states';
import { HanziText, Phonetics } from '@/components/chinese/HanziText';
import { AudioButton } from '@/components/chinese/AudioButton';
import { LevelBadge } from '@/components/chinese/badges';
import { useUi } from '@/stores/ui';
import { useDictionarySearch, type SearchMode } from './api';
import { AddToVocabularyButton } from './AddToVocabularyButton';

const MODES: SearchMode[] = ['auto', 'hanzi', 'pinyin', 'zhuyin', 'english', 'vietnamese'];

export function DictionaryPage() {
  const { t } = useTranslation();
  const [params, setParams] = useSearchParams();
  const [q, setQ] = useState(params.get('q') ?? '');
  const [mode, setMode] = useState<SearchMode>((params.get('mode') as SearchMode) || 'auto');
  const dq = useDebounce(q.trim(), 250);
  const search = useDictionarySearch(dq, mode, 30);
  const script = useUi((s) => s.script);

  useEffect(() => {
    const next = new URLSearchParams();
    if (dq) next.set('q', dq);
    if (mode !== 'auto') next.set('mode', mode);
    setParams(next, { replace: true });
  }, [dq, mode, setParams]);

  return (
    <div>
      <PageHeader title={t('dictionary.title')} description={t('dictionary.subtitle')} />
      <div className="relative mb-3">
        <Search className="pointer-events-none absolute left-3 top-1/2 size-5 -translate-y-1/2 text-muted-foreground" />
        <Input
          autoFocus
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder={t('dictionary.placeholder')}
          className="h-12 pl-10 text-base"
          aria-label={t('dictionary.title')}
        />
      </div>
      <div className="mb-6 flex flex-wrap gap-1.5" role="radiogroup" aria-label="Mode">
        {MODES.map((m) => (
          <button
            key={m}
            type="button"
            role="radio"
            aria-checked={mode === m}
            onClick={() => setMode(m)}
            className={cn(
              'rounded-full border px-3 py-1 text-xs font-medium transition-colors',
              mode === m ? 'border-primary bg-primary text-primary-foreground' : 'bg-card text-muted-foreground hover:bg-muted',
            )}
          >
            {t(`dictionary.mode.${m}`)}
          </button>
        ))}
      </div>

      {!dq ? (
        <EmptyState icon={BookA} title={t('dictionary.empty')} body={t('dictionary.noDataHint')} />
      ) : search.isError ? (
        <ErrorState onRetry={() => void search.refetch()} />
      ) : search.isLoading ? (
        <ListSkeleton />
      ) : search.data && search.data.items.length === 0 ? (
        <EmptyState icon={Search} title={t('dictionary.noResults', { q: dq })} body={t('dictionary.noDataHint')} />
      ) : (
        <>
          {search.data && mode === 'auto' && (
            <p className="mb-2 text-xs text-muted-foreground">
              {t('dictionary.searchedAs', { mode: search.data.mode === 'latin' ? `${t('dictionary.mode.pinyin')} / ${t('dictionary.mode.english')} / ${t('dictionary.mode.vietnamese')}` : t(`dictionary.mode.${search.data.mode}`) })}
            </p>
          )}
          <ul className={cn('space-y-2 transition-opacity', search.isFetching && 'opacity-60')}>
            {search.data?.items.map((e) => {
              const vi = e.senses.filter((s) => s.lang === 'vi');
              const en = e.senses.filter((s) => s.lang === 'en');
              const other = script === 'traditional' ? e.simplified : e.traditional;
              const shownText = script === 'traditional' ? e.traditional : e.simplified;
              return (
                <li key={e.id}>
                  <Card className="flex items-start gap-4 p-4 transition-colors hover:bg-muted/40">
                    <Link to={`/dictionary/${e.id}`} className="flex min-w-0 flex-1 items-start gap-4">
                      <div className="min-w-16">
                        <HanziText simplified={e.simplified} traditional={e.traditional} pinyin={e.pinyinNumbered} className="text-3xl leading-tight" />
                        {other !== shownText && (
                          <div className="text-sm text-muted-foreground" lang={script === 'traditional' ? 'zh-Hans' : 'zh-Hant'}>
                            {other}
                          </div>
                        )}
                      </div>
                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <Phonetics pinyin={e.pinyinNumbered} zhuyin={e.zhuyin} className="text-sm" />
                          {e.levels.map((l) => (
                            <LevelBadge key={l.system} system={l.system} level={l.level} />
                          ))}
                        </div>
                        {vi.length > 0 && <p className="text-sm">{vi.map((s) => s.gloss).join('; ')}</p>}
                        <p className="line-clamp-2 text-sm text-muted-foreground">{en.map((s) => s.gloss).join('; ')}</p>
                      </div>
                    </Link>
                    <div className="flex shrink-0 flex-col items-end gap-1 sm:flex-row sm:items-center">
                      <AudioButton text={shownText} slow={false} />
                      <AddToVocabularyButton entry={e} />
                    </div>
                  </Card>
                </li>
              );
            })}
          </ul>
        </>
      )}
    </div>
  );
}
