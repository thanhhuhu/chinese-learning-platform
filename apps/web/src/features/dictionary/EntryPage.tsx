import { Link, useParams } from 'react-router';
import { useTranslation } from 'react-i18next';
import { ArrowLeft } from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/misc';
import { ErrorState } from '@/components/common/states';
import { HanziText, Phonetics, PinyinText } from '@/components/chinese/HanziText';
import { AudioButton } from '@/components/chinese/AudioButton';
import { LevelBadge, SourceBadge } from '@/components/chinese/badges';
import { StrokeOrderPlayer } from '@/components/chinese/StrokeOrderPlayer';
import { isHanzi } from '@/lib/chinese';
import { useUi } from '@/stores/ui';
import { useDictionaryEntry } from './api';
import { AddToVocabularyButton } from './AddToVocabularyButton';

export function EntryPage() {
  const { t } = useTranslation();
  const { id } = useParams();
  const q = useDictionaryEntry(id ? Number(id) : undefined);
  const script = useUi((s) => s.script);
  const lang = useUi((s) => s.language);

  if (q.isError) return <ErrorState onRetry={() => void q.refetch()} />;
  if (!q.data) return <Skeleton className="h-64" />;

  const { entry, characters, examples, otherReadings } = q.data;
  const text = script === 'traditional' ? entry.traditional : entry.simplified;
  const vi = entry.senses.filter((s) => s.lang === 'vi');
  const en = entry.senses.filter((s) => s.lang === 'en');
  const chars = [...new Set([...text].filter(isHanzi))];

  return (
    <div className="space-y-6">
      <Button variant="ghost" size="sm" asChild>
        <Link to="/dictionary">
          <ArrowLeft />
          {t('common.back')}
        </Link>
      </Button>

      <Card className="p-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <div className="space-y-2">
            <HanziText simplified={entry.simplified} traditional={entry.traditional} pinyin={entry.pinyinNumbered} zhuyin={entry.zhuyin} className="text-5xl" />
            <div className="flex flex-wrap items-center gap-2">
              <Phonetics pinyin={entry.pinyinNumbered} zhuyin={entry.zhuyin} className="text-lg" />
              <AudioButton text={text} />
            </div>
            <div className="flex flex-wrap gap-2 text-sm text-muted-foreground">
              <span>
                {t('dictionary.simplified')}: <span lang="zh-Hans" className="text-foreground">{entry.simplified}</span>
              </span>
              <span>·</span>
              <span>
                {t('dictionary.traditional')}: <span lang="zh-Hant" className="text-foreground">{entry.traditional}</span>
              </span>
              {entry.levels.map((l) => (
                <LevelBadge key={l.system} system={l.system} level={l.level} />
              ))}
            </div>
          </div>
          <AddToVocabularyButton entry={entry} size="default" />
        </div>
      </Card>

      <div className="grid gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle>{t('dictionary.meanings')}</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <section>
              <h4 className="mb-1 text-xs font-medium uppercase tracking-wide text-muted-foreground">{t('dictionary.vietnamese')}</h4>
              {vi.length ? (
                <ol className="list-decimal space-y-1 pl-5 text-sm">
                  {vi.map((s, i) => (
                    <li key={i}>
                      {s.gloss} {!s.verified && <SourceBadge source="ai" />}
                    </li>
                  ))}
                </ol>
              ) : (
                <p className="text-sm text-muted-foreground">{t('dictionary.noVietnamese')}</p>
              )}
            </section>
            <section>
              <h4 className="mb-1 text-xs font-medium uppercase tracking-wide text-muted-foreground">{t('dictionary.english')}</h4>
              <ol className="list-decimal space-y-1 pl-5 text-sm">
                {en.map((s, i) => (
                  <li key={i}>{s.gloss}</li>
                ))}
              </ol>
            </section>
            <p className="text-xs text-muted-foreground">
              {t('dictionary.source', { source: entry.source === 'cc_cedict' ? 'CC-CEDICT (CC BY-SA 4.0)' : entry.source })} ·{' '}
              <Link to="/about/data-sources" className="underline">
                {t('settings.dataSources')}
              </Link>
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>{t('dictionary.strokeOrder')}</CardTitle>
          </CardHeader>
          <CardContent className="flex flex-wrap gap-3">
            {chars.map((c) => (
              <StrokeOrderPlayer key={c} char={c} size={96} />
            ))}
          </CardContent>
        </Card>
      </div>

      {characters.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle>{t('dictionary.characters')}</CardTitle>
          </CardHeader>
          <CardContent>
            <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {characters.map((c) => (
                <li key={c.char} className="flex gap-3 rounded-lg border p-3">
                  <span className="text-4xl" lang={script === 'traditional' ? 'zh-Hant' : 'zh-Hans'}>
                    {c.char}
                  </span>
                  <div className="space-y-0.5 text-sm">
                    {c.radicals && (
                      <p>
                        {t('dictionary.radical')}: <span lang="zh-Hans">{c.radicals.char}</span>{' '}
                        <span className="text-muted-foreground">({lang === 'vi' && c.radicals.meaning_vi ? c.radicals.meaning_vi : c.radicals.meaning_en})</span>
                      </p>
                    )}
                    {c.stroke_count && <p className="text-muted-foreground">{t('dictionary.strokes', { count: c.stroke_count })}</p>}
                    {c.decomposition && (
                      <p className="text-muted-foreground">
                        {t('dictionary.decomposition')}: <span lang="zh-Hans">{c.decomposition}</span>
                      </p>
                    )}
                    {c.definition_en && <p className="text-muted-foreground">{c.definition_en}</p>}
                  </div>
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      )}

      {examples.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle>{t('dictionary.examples')}</CardTitle>
          </CardHeader>
          <CardContent>
            <ul className="space-y-3">
              {examples.map((ex) => (
                <li key={ex.id} className="space-y-0.5">
                  <p lang={script === 'traditional' ? 'zh-Hant' : 'zh-Hans'} className="text-lg">
                    {script === 'traditional' && ex.text_traditional ? ex.text_traditional : ex.text_simplified}
                  </p>
                  {ex.pinyin && <PinyinText pinyin={ex.pinyin} className="text-sm" />}
                  <p className="text-sm text-muted-foreground">{lang === 'vi' && ex.translation_vi ? ex.translation_vi : ex.translation_en}</p>
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      )}

      {otherReadings.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle>{t('dictionary.otherReadings')}</CardTitle>
          </CardHeader>
          <CardContent>
            <ul className="space-y-2">
              {otherReadings.map((o) => (
                <li key={o.id}>
                  <Link to={`/dictionary/${o.id}`} className="flex gap-3 text-sm hover:underline">
                    <PinyinText pinyin={o.pinyinNumbered} />
                    <span className="truncate text-muted-foreground">{o.senses.find((s) => s.lang === 'en')?.gloss}</span>
                  </Link>
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
