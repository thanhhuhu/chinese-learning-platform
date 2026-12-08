import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { Volume2 } from 'lucide-react';
import type { CardDirection, Flashcard, FlashcardWord } from '@clp/shared';
import { Button } from '@/components/ui/button';
import { HanziText, Phonetics, PinyinText } from '@/components/chinese/HanziText';
import { AudioButton, useSpeech } from '@/components/chinese/AudioButton';
import { SourceBadge } from '@/components/chinese/badges';
import { useUi } from '@/stores/ui';
import { cn } from '@/lib/utils';

export const WORD_DIRECTIONS: Exclude<CardDirection, 'custom'>[] = ['hanzi_vi', 'vi_hanzi', 'hanzi_pinyin', 'pinyin_hanzi', 'hanzi_en', 'audio_hanzi'];

export function useWordText(word: FlashcardWord | null) {
  const script = useUi((s) => s.script);
  if (!word) return '';
  return script === 'traditional' ? word.traditional : word.simplified;
}

function Meanings({ word, lang, className }: { word: FlashcardWord; lang: 'vi' | 'en'; className?: string }) {
  const defs = word.definitions.filter((d) => d.lang === lang);
  if (!defs.length) return null;
  return (
    <ul className={cn('space-y-1', className)}>
      {defs.map((d) => (
        <li key={d.id} className="flex flex-wrap items-center justify-center gap-2">
          <span>{d.text}</span>
          {d.source === 'ai' && <SourceBadge source="ai" />}
        </li>
      ))}
    </ul>
  );
}

function AudioPrompt({ word, autoPlay }: { word: FlashcardWord; autoPlay: boolean }) {
  const { t } = useTranslation();
  const text = useWordText(word);
  const { play, available } = useSpeech(text, null);
  useEffect(() => {
    if (autoPlay && available) play(1);
    // Play once when the card appears.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [word.id, autoPlay, available]);
  return (
    <div className="flex flex-col items-center gap-3">
      <Button size="lg" variant="outline" className="size-20 rounded-full [&_svg]:size-8" onClick={() => play(1)} disabled={!available} aria-label={t('audio.play')}>
        <Volume2 />
      </Button>
      <p className="text-sm text-muted-foreground">{available ? t('flashcards.listenPrompt') : t('audio.unsupported')}</p>
      {available && (
        <Button variant="ghost" size="sm" onClick={() => play(0.6)}>
          {t('audio.slow')}
        </Button>
      )}
    </div>
  );
}

/** The question side of a card. */
export function CardFront({ card, autoPlay = true }: { card: Flashcard; autoPlay?: boolean }) {
  const { t } = useTranslation();
  const w = card.word;
  if (card.direction === 'custom' || !w) {
    return <p className="whitespace-pre-wrap text-center text-2xl font-medium">{card.front ?? '—'}</p>;
  }
  switch (card.direction) {
    case 'hanzi_vi':
    case 'hanzi_pinyin':
    case 'hanzi_en':
      // No pinyin passed: no ruby and no tone colours, which would give the answer away.
      return <HanziText simplified={w.simplified} traditional={w.traditional} className="text-6xl md:text-7xl" />;
    case 'vi_hanzi':
      return <Meanings word={w} lang="vi" className="text-center text-2xl font-medium" />;
    case 'pinyin_hanzi':
      return <Phonetics pinyin={w.pinyin} zhuyin={w.zhuyin} className="justify-center text-3xl" />;
    case 'audio_hanzi':
      return <AudioPrompt word={w} autoPlay={autoPlay} />;
    default:
      return <p>{t('common.errorTitle')}</p>;
  }
}

/** The answer side: the whole word, so every direction teaches the full picture. */
export function CardBack({ card }: { card: Flashcard }) {
  const { t } = useTranslation();
  const w = card.word;
  const text = useWordText(w);
  if (card.direction === 'custom' || !w) {
    return <p className="whitespace-pre-wrap text-center text-lg">{card.back ?? '—'}</p>;
  }
  const hasVi = w.definitions.some((d) => d.lang === 'vi');
  const hasEn = w.definitions.some((d) => d.lang === 'en');
  return (
    <div className="flex flex-col items-center gap-3 text-center">
      {card.direction !== 'hanzi_vi' && card.direction !== 'hanzi_pinyin' && card.direction !== 'hanzi_en' && (
        <HanziText simplified={w.simplified} traditional={w.traditional} pinyin={w.pinyin} zhuyin={w.zhuyin} ruby className="text-5xl" />
      )}
      <div className="flex items-center gap-1">
        <Phonetics pinyin={w.pinyin} zhuyin={w.zhuyin} className="text-xl" />
        <AudioButton text={text} audioUrl={null} />
      </div>
      {hasVi && <Meanings word={w} lang="vi" className="text-lg" />}
      {hasEn && (
        <div className="text-sm text-muted-foreground">
          <span className="mr-1 text-xs font-medium uppercase">{t('dictionary.english')}:</span>
          <Meanings word={w} lang="en" className="inline" />
        </div>
      )}
      {!hasVi && !hasEn && <p className="text-sm text-muted-foreground">{t('flashcards.noMeaning')}</p>}
    </div>
  );
}

/** One-line label of a card for lists: the word, or the custom front. */
export function CardLabel({ card }: { card: Pick<Flashcard, 'direction' | 'front' | 'word'> }) {
  const w = card.word;
  if (!w) return <span className="truncate">{card.front ?? '—'}</span>;
  const vi = w.definitions.find((d) => d.lang === 'vi')?.text ?? w.definitions[0]?.text;
  return (
    <span className="flex min-w-0 items-baseline gap-2">
      <HanziText simplified={w.simplified} traditional={w.traditional} pinyin={w.pinyin} className="text-lg" />
      <PinyinText pinyin={w.pinyin} className="text-xs" />
      {vi && <span className="truncate text-xs text-muted-foreground">{vi}</span>}
    </span>
  );
}
