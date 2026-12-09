import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router';
import { useTranslation } from 'react-i18next';
import { ArrowRight, Check, Keyboard, PartyPopper, Play, RotateCcw, Snail } from 'lucide-react';
import { checkHanzi, checkPinyin, type PracticeWord } from '@clp/shared';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input, Label, NativeSelect } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/misc';
import { EmptyState, ErrorState } from '@/components/common/states';
import { HanziText, PinyinText } from '@/components/chinese/HanziText';
import { useCollections } from '@/features/vocabulary/api';
import { fetchPracticeWords, useSavePracticeAttempt } from '@/features/skills-api';
import { speak } from '@/lib/speech';
import { cn } from '@/lib/utils';
import { useUi } from '@/stores/ui';
import { ListeningHeader } from './ListeningPage';

const ROUND = 10;
type AnswerIn = 'hanzi' | 'pinyin';

export function DictationPage() {
  const { t } = useTranslation();
  const script = useUi((s) => s.script);
  const lang = script === 'traditional' ? 'zh-TW' : 'zh-CN';
  const collections = useCollections();
  const save = useSavePracticeAttempt();
  const [source, setSource] = useState<'vocabulary' | 'collection'>('vocabulary');
  const [collectionId, setCollectionId] = useState('');
  const [answerIn, setAnswerIn] = useState<AnswerIn>('hanzi');
  const [words, setWords] = useState<PracticeWord[] | null>(null);
  const [error, setError] = useState(false);
  const [index, setIndex] = useState(0);
  const [value, setValue] = useState('');
  const [result, setResult] = useState<{ correct: boolean; note?: string } | null>(null);
  const [score, setScore] = useState(0);
  const shownAt = useRef(Date.now());
  const input = useRef<HTMLInputElement>(null);

  const load = useCallback(async () => {
    setError(false);
    setWords(null);
    setIndex(0);
    setScore(0);
    try {
      if (source === 'collection' && !collectionId) return setWords([]);
      setWords(await fetchPracticeWords({ source, collectionId: collectionId || undefined, limit: ROUND }));
    } catch {
      setError(true);
    }
  }, [source, collectionId]);

  useEffect(() => {
    void load();
  }, [load]);

  const word = words?.[index];
  const text = word ? (script === 'traditional' ? word.traditional : word.simplified) : '';
  const play = useCallback((rate = 0.9) => (word ? speak(text, { lang, rate }) : Promise.resolve()), [word, text, lang]);

  useEffect(() => {
    if (!word) return;
    setValue('');
    setResult(null);
    shownAt.current = Date.now();
    void play();
    input.current?.focus();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [word]);

  const check = () => {
    if (!word || result || !value.trim()) return;
    let correct: boolean;
    let note: string | undefined;
    if (answerIn === 'hanzi') {
      correct = checkHanzi(value, word.simplified, word.traditional);
    } else {
      const r = checkPinyin(value, word.pinyin);
      correct = r.correct;
      if (!correct && r.syllablesCorrect) note = t('dictation.tonesWrong');
    }
    setResult({ correct, note });
    if (correct) setScore((s) => s + 1);
    save.mutate({
      kind: 'dictation',
      item: word.simplified,
      vocabularyId: word.id,
      correct,
      expected: answerIn === 'hanzi' ? word.simplified : word.pinyin,
      answer: value.trim().slice(0, 500),
      durationMs: Date.now() - shownAt.current,
    });
  };

  const done = words !== null && words.length > 0 && index >= words.length;

  return (
    <div>
      <ListeningHeader description={t('dictation.subtitle')} />
      <div className="mx-auto max-w-3xl space-y-4">
        <div className="flex flex-wrap items-end gap-3">
          <div className="space-y-1.5">
            <Label htmlFor="d-source">{t('tones.source')}</Label>
            <NativeSelect id="d-source" value={source} onChange={(e) => setSource(e.target.value as 'vocabulary' | 'collection')}>
              <option value="vocabulary">{t('writing.source.vocabulary')}</option>
              <option value="collection">{t('writing.source.collection')}</option>
            </NativeSelect>
          </div>
          {source === 'collection' && (
            <div className="space-y-1.5">
              <Label htmlFor="d-coll">{t('writing.collection')}</Label>
              <NativeSelect id="d-coll" value={collectionId} onChange={(e) => setCollectionId(e.target.value)}>
                <option value="">{t('writing.pickCollection')}</option>
                {(collections.data ?? []).map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </NativeSelect>
            </div>
          )}
          <div className="space-y-1.5">
            <Label htmlFor="d-answer">{t('dictation.answerIn')}</Label>
            <NativeSelect id="d-answer" value={answerIn} onChange={(e) => setAnswerIn(e.target.value as AnswerIn)}>
              <option value="hanzi">{t('dictation.hanzi')}</option>
              <option value="pinyin">{t('dictation.pinyin')}</option>
            </NativeSelect>
          </div>
        </div>

        {error ? (
          <ErrorState onRetry={() => void load()} />
        ) : words === null ? (
          <Skeleton className="h-72" />
        ) : words.length === 0 ? (
          <EmptyState
            icon={Keyboard}
            title={t('dictation.empty')}
            body={t('dictation.emptyBody')}
            action={
              <Button asChild variant="outline">
                <Link to="/dictionary">{t('nav.dictionary')}</Link>
              </Button>
            }
          />
        ) : done ? (
          <Card className="space-y-4 p-6 text-center">
            <PartyPopper className="mx-auto size-10 text-primary" />
            <p className="text-xl font-semibold">{t('tones.doneTitle', { correct: score, total: words.length })}</p>
            <Button onClick={() => void load()}>
              <RotateCcw /> {t('tones.again')}
            </Button>
          </Card>
        ) : word ? (
          <Card className="space-y-6 p-6 text-center md:p-8">
            <div className="flex items-center justify-between text-sm text-muted-foreground">
              <span>
                {index + 1} / {words.length}
              </span>
              <span>{t('tones.correctSoFar', { count: score })}</span>
            </div>
            <div className="flex justify-center gap-3">
              <Button size="lg" variant="outline" className="size-20 rounded-full [&_svg]:size-8" onClick={() => void play()} aria-label={t('audio.play')}>
                <Play />
              </Button>
              <Button size="lg" variant="ghost" className="size-20 rounded-full [&_svg]:size-7" onClick={() => void play(0.6)} aria-label={t('audio.slow')}>
                <Snail />
              </Button>
            </div>
            <form
              className="mx-auto flex max-w-md gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                if (result) setIndex((i) => i + 1);
                else check();
              }}
            >
              <Input
                ref={input}
                lang={answerIn === 'hanzi' ? 'zh' : undefined}
                value={value}
                onChange={(e) => setValue(e.target.value)}
                readOnly={!!result}
                placeholder={answerIn === 'hanzi' ? t('dictation.placeholderHanzi') : t('dictation.placeholderPinyin')}
                aria-label={t('dictation.answer')}
                className={cn('text-center text-lg', result && (result.correct ? 'border-success' : 'border-destructive'))}
                autoComplete="off"
              />
              {result ? (
                <Button type="submit" autoFocus>
                  {t('writing.next')} <ArrowRight />
                </Button>
              ) : (
                <Button type="submit" disabled={!value.trim()}>
                  <Check /> {t('listening.check')}
                </Button>
              )}
            </form>
            {result && (
              <div className="space-y-1">
                <p className={cn('font-medium', result.correct ? 'text-success' : 'text-destructive')}>{result.correct ? t('tones.right') : t('dictation.wrong')}</p>
                {result.note && <p className="text-sm text-muted-foreground">{result.note}</p>}
                <HanziText simplified={word.simplified} traditional={word.traditional} pinyin={word.pinyin} className="text-4xl" />
                <PinyinText pinyin={word.pinyin} className="block text-lg" />
                {(word.meaningVi ?? word.meaningEn) && <p className="text-muted-foreground">{word.meaningVi ?? word.meaningEn}</p>}
              </div>
            )}
            <p className="text-xs text-muted-foreground">{answerIn === 'pinyin' ? t('dictation.pinyinHint') : t('dictation.hanziHint')}</p>
          </Card>
        ) : null}
      </div>
    </div>
  );
}
