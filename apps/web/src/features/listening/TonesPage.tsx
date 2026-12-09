import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ArrowRight, AudioLines, Check, PartyPopper, Play, RotateCcw, Snail } from 'lucide-react';
import { builtInToneItems, tonesOf, type ToneDrillItem, type ToneNumber } from '@clp/shared';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Label, NativeSelect } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/misc';
import { EmptyState, ErrorState } from '@/components/common/states';
import { PinyinText } from '@/components/chinese/HanziText';
import { useCollections } from '@/features/vocabulary/api';
import { fetchPracticeWords, useSavePracticeAttempt } from '@/features/skills-api';
import { shuffleArray } from '@/lib/random';
import { TONE_CLASS, isHanzi } from '@/lib/chinese';
import { speak } from '@/lib/speech';
import { cn } from '@/lib/utils';
import { useUi } from '@/stores/ui';
import { ListeningHeader } from './ListeningPage';

const ROUND = 10;
const TONE_SAMPLE: Record<ToneNumber, string> = { 1: 'ā', 2: 'á', 3: 'ǎ', 4: 'à', 5: 'a' };

interface Item extends ToneDrillItem {
  vocabularyId?: string;
}

type Source = 'builtin' | 'vocabulary' | 'collection';

export function TonesPage() {
  const { t } = useTranslation();
  const script = useUi((s) => s.script);
  const lang = script === 'traditional' ? 'zh-TW' : 'zh-CN';
  const collections = useCollections();
  const save = useSavePracticeAttempt();
  const [source, setSource] = useState<Source>('builtin');
  const [collectionId, setCollectionId] = useState('');
  const [items, setItems] = useState<Item[] | null>(null);
  const [error, setError] = useState(false);
  const [index, setIndex] = useState(0);
  const [answer, setAnswer] = useState<(ToneNumber | null)[]>([]);
  const [checked, setChecked] = useState(false);
  const [results, setResults] = useState<{ item: Item; answer: ToneNumber[]; correct: boolean }[]>([]);
  const shownAt = useRef(Date.now());

  const load = useCallback(async () => {
    setError(false);
    setItems(null);
    setIndex(0);
    setResults([]);
    try {
      if (source === 'builtin') {
        setItems(shuffleArray(builtInToneItems()).slice(0, ROUND));
      } else {
        if (source === 'collection' && !collectionId) return setItems([]);
        const words = await fetchPracticeWords({ source, collectionId: collectionId || undefined, limit: 60 });
        const usable = words
          .map((w) => ({ simplified: w.simplified, traditional: w.traditional, pinyin: w.pinyin, tones: tonesOf(w.pinyin), vocabularyId: w.id }))
          .filter((w) => w.tones.length >= 1 && w.tones.length <= 4 && w.tones.length === [...w.simplified].filter(isHanzi).length);
        setItems(usable.slice(0, ROUND));
      }
    } catch {
      setError(true);
    }
  }, [source, collectionId]);

  useEffect(() => {
    void load();
  }, [load]);

  const item = items?.[index];
  const text = item ? (script === 'traditional' ? item.traditional : item.simplified) : '';
  const play = useCallback((rate = 0.9) => (item ? speak(text, { lang, rate }) : Promise.resolve()), [item, text, lang]);

  useEffect(() => {
    if (!item) return;
    setAnswer(item.tones.map(() => null));
    setChecked(false);
    shownAt.current = Date.now();
    void play();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [item]);

  const pick = (slot: number, tone: ToneNumber) => {
    if (checked) return;
    setAnswer((a) => a.map((v, i) => (i === slot ? tone : v)));
  };

  const check = useCallback(() => {
    if (!item || checked || answer.some((a) => a === null)) return;
    const given = answer as ToneNumber[];
    const correct = given.every((g, i) => g === item.tones[i]);
    setChecked(true);
    setResults((r) => [...r, { item, answer: given, correct }]);
    save.mutate({
      kind: 'tone',
      item: item.simplified,
      vocabularyId: item.vocabularyId ?? null,
      correct,
      expected: item.tones.join(' '),
      answer: given.join(' '),
      durationMs: Date.now() - shownAt.current,
    });
  }, [item, checked, answer, save]);

  const next = useCallback(() => setIndex((i) => i + 1), []);

  // Keyboard: 1-5 fill the next empty syllable, Enter checks / continues, R replays
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement)?.tagName === 'SELECT') return;
      if (/^[1-5]$/.test(e.key) && item && !checked) {
        const tone = Number(e.key) as ToneNumber;
        if (tone === 5 && source === 'builtin') return;
        const slot = answer.findIndex((a) => a === null);
        pick(slot === -1 ? answer.length - 1 : slot, tone);
      } else if (e.key === 'Enter') {
        e.preventDefault();
        if (checked) next();
        else check();
      } else if (e.key.toLowerCase() === 'r') {
        void play();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const tones: ToneNumber[] = source === 'builtin' ? [1, 2, 3, 4] : [1, 2, 3, 4, 5];
  const done = items !== null && items.length > 0 && index >= items.length;

  return (
    <div>
      <ListeningHeader description={t('tones.subtitle')} />
      <div className="mx-auto max-w-3xl space-y-4">
        <div className="flex flex-wrap items-end gap-3">
          <div className="space-y-1.5">
            <Label htmlFor="t-source">{t('tones.source')}</Label>
            <NativeSelect id="t-source" value={source} onChange={(e) => setSource(e.target.value as Source)}>
              <option value="builtin">{t('tones.builtin')}</option>
              <option value="vocabulary">{t('writing.source.vocabulary')}</option>
              <option value="collection">{t('writing.source.collection')}</option>
            </NativeSelect>
          </div>
          {source === 'collection' && (
            <div className="space-y-1.5">
              <Label htmlFor="t-coll">{t('writing.collection')}</Label>
              <NativeSelect id="t-coll" value={collectionId} onChange={(e) => setCollectionId(e.target.value)}>
                <option value="">{t('writing.pickCollection')}</option>
                {(collections.data ?? []).map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </NativeSelect>
            </div>
          )}
          <p className="ml-auto text-xs text-muted-foreground">{t('tones.keys')}</p>
        </div>

        {error ? (
          <ErrorState onRetry={() => void load()} />
        ) : items === null ? (
          <Skeleton className="h-80" />
        ) : items.length === 0 ? (
          <EmptyState icon={AudioLines} title={t('tones.empty')} body={t('tones.emptyBody')} />
        ) : done ? (
          <Card className="space-y-5 p-6 text-center">
            <PartyPopper className="mx-auto size-10 text-primary" />
            <p className="text-xl font-semibold">{t('tones.doneTitle', { correct: results.filter((r) => r.correct).length, total: results.length })}</p>
            <ul className="mx-auto max-w-md space-y-1 text-left text-sm">
              {results
                .filter((r) => !r.correct)
                .map((r, i) => (
                  <li key={i} className="flex items-center justify-between gap-3 rounded-md border px-3 py-1.5">
                    <span lang="zh" className="text-lg">
                      {script === 'traditional' ? r.item.traditional : r.item.simplified}
                    </span>
                    <PinyinText pinyin={r.item.pinyin} />
                    <span className="text-muted-foreground">{t('tones.youHeard', { tones: r.answer.join(' ') })}</span>
                  </li>
                ))}
            </ul>
            <Button onClick={() => void load()}>
              <RotateCcw /> {t('tones.again')}
            </Button>
          </Card>
        ) : item ? (
          <Card className="space-y-6 p-6 text-center md:p-8">
            <div className="flex items-center justify-between text-sm text-muted-foreground">
              <span>
                {index + 1} / {items.length}
              </span>
              <span>{t('tones.correctSoFar', { count: results.filter((r) => r.correct).length })}</span>
            </div>
            <div className="flex justify-center gap-3">
              <Button size="lg" variant="outline" className="size-20 rounded-full [&_svg]:size-8" onClick={() => void play()} aria-label={t('audio.play')}>
                <Play />
              </Button>
              <Button size="lg" variant="ghost" className="size-20 rounded-full [&_svg]:size-7" onClick={() => void play(0.6)} aria-label={t('audio.slow')}>
                <Snail />
              </Button>
            </div>
            {checked && (
              <div className="space-y-1">
                <p lang="zh" className="text-4xl">
                  {text}
                </p>
                <PinyinText pinyin={item.pinyin} className="text-xl" />
              </div>
            )}
            <div className="space-y-3">
              {item.tones.map((want, slot) => (
                <div key={slot} className="flex flex-wrap items-center justify-center gap-2">
                  {item.tones.length > 1 && <span className="w-16 text-left text-sm text-muted-foreground">{t('tones.syllable', { n: slot + 1 })}</span>}
                  {tones.map((tone) => {
                    const chosen = answer[slot] === tone;
                    const right = checked && tone === want;
                    const wrong = checked && chosen && tone !== want;
                    return (
                      <Button
                        key={tone}
                        variant="outline"
                        aria-pressed={chosen}
                        onClick={() => pick(slot, tone)}
                        className={cn(
                          'h-14 w-16 flex-col gap-0 text-base',
                          chosen && !checked && 'border-primary bg-accent',
                          right && 'border-success bg-success/15',
                          wrong && 'border-destructive bg-destructive/15',
                        )}
                      >
                        <span className={cn('text-xl', TONE_CLASS[tone])}>{TONE_SAMPLE[tone]}</span>
                        <span className="text-[10px] text-muted-foreground">{tone === 5 ? t('tones.neutral') : t('tones.tone', { n: tone })}</span>
                      </Button>
                    );
                  })}
                </div>
              ))}
            </div>
            {checked ? (
              <div className="space-y-2">
                <p className={cn('font-medium', results.at(-1)?.correct ? 'text-success' : 'text-destructive')}>
                  {results.at(-1)?.correct ? t('tones.right') : t('tones.wrong')}
                </p>
                <Button onClick={next} autoFocus>
                  {t('writing.next')} <ArrowRight />
                </Button>
              </div>
            ) : (
              <Button onClick={check} disabled={answer.some((a) => a === null)}>
                <Check /> {t('listening.check')}
              </Button>
            )}
          </Card>
        ) : null}
        <p className="text-xs text-muted-foreground">{t('tones.ttsNote')}</p>
      </div>
    </div>
  );
}
