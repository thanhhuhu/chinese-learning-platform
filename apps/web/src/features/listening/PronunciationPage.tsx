import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ArrowLeft, ArrowRight, Mic, Shuffle } from 'lucide-react';
import { builtInToneItems } from '@clp/shared';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Label, NativeSelect } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/misc';
import { EmptyState, ErrorState } from '@/components/common/states';
import { PinyinText } from '@/components/chinese/HanziText';
import { RecordCompare } from '@/components/chinese/RecordCompare';
import { fetchPracticeWords, useSavePracticeAttempt } from '@/features/skills-api';
import { shuffleArray } from '@/lib/random';
import { useUi } from '@/stores/ui';
import { ListeningHeader } from './ListeningPage';

interface Item {
  simplified: string;
  traditional: string;
  pinyin: string;
  meaning: string | null;
  vocabularyId?: string;
}

export function PronunciationPage() {
  const { t } = useTranslation();
  const script = useUi((s) => s.script);
  const lang = script === 'traditional' ? 'zh-TW' : 'zh-CN';
  const save = useSavePracticeAttempt();
  const [source, setSource] = useState<'vocabulary' | 'builtin'>('vocabulary');
  const [items, setItems] = useState<Item[] | null>(null);
  const [error, setError] = useState(false);
  const [index, setIndex] = useState(0);

  const load = useCallback(async () => {
    setError(false);
    setItems(null);
    setIndex(0);
    try {
      if (source === 'builtin') {
        setItems(shuffleArray(builtInToneItems()).slice(0, 12).map((i) => ({ ...i, meaning: null })));
      } else {
        const words = await fetchPracticeWords({ source: 'vocabulary', limit: 20 });
        setItems(words.map((w) => ({ simplified: w.simplified, traditional: w.traditional, pinyin: w.pinyin, meaning: w.meaningVi ?? w.meaningEn, vocabularyId: w.id })));
      }
    } catch {
      setError(true);
    }
  }, [source]);

  useEffect(() => {
    void load();
  }, [load]);

  const item = items?.[index];
  const text = item ? (script === 'traditional' ? item.traditional : item.simplified) : '';

  return (
    <div>
      <ListeningHeader description={t('pronunciation.subtitle')} />
      <div className="mx-auto max-w-3xl space-y-4">
        <div className="flex flex-wrap items-end gap-3">
          <div className="space-y-1.5">
            <Label htmlFor="p-source">{t('tones.source')}</Label>
            <NativeSelect id="p-source" value={source} onChange={(e) => setSource(e.target.value as 'vocabulary' | 'builtin')}>
              <option value="vocabulary">{t('writing.source.vocabulary')}</option>
              <option value="builtin">{t('tones.builtin')}</option>
            </NativeSelect>
          </div>
          <Button variant="ghost" size="sm" onClick={() => void load()}>
            <Shuffle /> {t('pronunciation.shuffle')}
          </Button>
        </div>

        {error ? (
          <ErrorState onRetry={() => void load()} />
        ) : items === null ? (
          <Skeleton className="h-72" />
        ) : !item ? (
          <EmptyState icon={Mic} title={t('dictation.empty')} body={t('pronunciation.emptyBody')} />
        ) : (
          <Card className="space-y-6 p-6 md:p-8">
            <div className="flex items-center justify-between text-sm text-muted-foreground">
              <span>
                {index + 1} / {items.length}
              </span>
            </div>
            <div className="space-y-1 text-center">
              <p lang={lang} className="text-5xl">
                {text}
              </p>
              <PinyinText pinyin={item.pinyin} className="text-xl" />
              {item.meaning && <p className="text-muted-foreground">{item.meaning}</p>}
            </div>
            <div className="flex justify-center">
              <RecordCompare
                text={text}
                lang={lang}
                onRecorded={({ heard }) =>
                  save.mutate({ kind: 'pronunciation', item: item.simplified, vocabularyId: item.vocabularyId ?? null, answer: heard, durationMs: 0 })
                }
              />
            </div>
            <div className="flex justify-between">
              <Button variant="ghost" onClick={() => setIndex((i) => Math.max(0, i - 1))} disabled={index === 0}>
                <ArrowLeft /> {t('common.prev')}
              </Button>
              <Button variant="outline" onClick={() => setIndex((i) => Math.min(items.length - 1, i + 1))} disabled={index >= items.length - 1}>
                {t('common.next')} <ArrowRight />
              </Button>
            </div>
            <p className="text-center text-xs text-muted-foreground">{t('pronunciation.privacy')}</p>
          </Card>
        )}
      </div>
    </div>
  );
}
