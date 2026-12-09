import { useCallback, useEffect, useRef, useState } from 'react';
import HanziWriter from 'hanzi-writer';
import { useTranslation } from 'react-i18next';
import { Eye, Lightbulb, Play, RotateCcw } from 'lucide-react';
import { writingScore, type WritingMode } from '@clp/shared';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/misc';
import { charDataLoader } from '@/lib/hanziData';
import { HanziGrid } from './HanziGrid';
import { themeColor } from './StrokeOrderPlayer';

export interface WritingResult {
  char: string;
  mistakesPerStroke: number[];
  score: number;
  durationMs: number;
}

/** How each mode behaves: outline shown, misses before the stroke is highlighted. */
export const MODE_OPTIONS: Record<WritingMode, { outline: boolean; hintAfter: number; canAnimate: boolean }> = {
  trace: { outline: true, hintAfter: 1, canAnimate: true },
  guided: { outline: false, hintAfter: 1, canAnimate: true },
  memory: { outline: false, hintAfter: 3, canAnimate: false },
  dictation: { outline: false, hintAfter: 3, canAnimate: false },
};

/** A hint shown on request counts like two misses on that stroke. */
const HINT_PENALTY = 2;

/**
 * Stroke-by-stroke writing quiz (Hanzi Writer). The learner draws each stroke
 * with mouse, finger or pen; wrong strokes are rejected and counted. Calls
 * onDone once with the misses per stroke and the score.
 */
export function WritingPad({ char, mode, size = 280, onDone }: { char: string; mode: WritingMode; size?: number; onDone?: (r: WritingResult) => void }) {
  const { t } = useTranslation();
  const ref = useRef<HTMLDivElement>(null);
  const writer = useRef<HanziWriter | null>(null);
  const mistakes = useRef<number[]>([]);
  const current = useRef(0);
  const startedAt = useRef(Date.now());
  const onDoneRef = useRef(onDone);
  onDoneRef.current = onDone;
  const [status, setStatus] = useState<'loading' | 'ready' | 'done' | 'failed'>('loading');
  const [strokes, setStrokes] = useState(0);
  const [done, setDone] = useState(0);
  const [missCount, setMissCount] = useState(0);
  const [result, setResult] = useState<WritingResult | null>(null);
  const [run, setRun] = useState(0);
  const opts = MODE_OPTIONS[mode];

  const startQuiz = useCallback(() => {
    const w = writer.current;
    if (!w) return;
    mistakes.current = new Array<number>(mistakes.current.length).fill(0);
    current.current = 0;
    startedAt.current = Date.now();
    setDone(0);
    setMissCount(0);
    setResult(null);
    setStatus('ready');
    if (opts.outline) void w.showOutline();
    else void w.hideOutline();
    void w.quiz({
      showHintAfterMisses: opts.hintAfter,
      markStrokeCorrectAfterMisses: 6,
      leniency: 1,
      highlightOnComplete: true,
      onMistake: (s) => {
        mistakes.current[s.strokeNum] = Math.max(mistakes.current[s.strokeNum] ?? 0, s.mistakesOnStroke);
        setMissCount((m) => m + 1);
      },
      onCorrectStroke: (s) => {
        mistakes.current[s.strokeNum] = Math.max(mistakes.current[s.strokeNum] ?? 0, s.mistakesOnStroke);
        current.current = s.strokeNum + 1;
        setDone(s.strokeNum + 1);
      },
      onComplete: () => {
        const r: WritingResult = {
          char,
          mistakesPerStroke: [...mistakes.current],
          score: writingScore(mistakes.current),
          durationMs: Date.now() - startedAt.current,
        };
        setResult(r);
        setStatus('done');
        void w.showOutline();
        onDoneRef.current?.(r);
      },
    });
  }, [char, opts.hintAfter, opts.outline]);

  useEffect(() => {
    if (!ref.current) return;
    ref.current.replaceChildren();
    setStatus('loading');
    const w = HanziWriter.create(ref.current, char, {
      width: size,
      height: size,
      padding: Math.round(size * 0.05),
      showCharacter: false,
      showOutline: opts.outline,
      strokeColor: themeColor('--foreground', '#1c1d21'),
      outlineColor: themeColor('--border', '#e7e4de'),
      highlightColor: themeColor('--warning', '#d97706'),
      drawingColor: themeColor('--primary', '#4f46e5'),
      highlightCompleteColor: themeColor('--success', '#16a34a'),
      drawingWidth: Math.max(4, Math.round(size / 40)),
      strokeAnimationSpeed: 1.3,
      delayBetweenStrokes: 150,
      charDataLoader,
      onLoadCharDataError: () => setStatus('failed'),
      onLoadCharDataSuccess: (data) => {
        mistakes.current = new Array<number>(data.strokes.length).fill(0);
        setStrokes(data.strokes.length);
      },
    });
    writer.current = w;
    void w.getCharacterData().then(
      () => {
        if (writer.current === w) startQuiz();
      },
      () => setStatus('failed'),
    );
    return () => {
      w.cancelQuiz();
      writer.current = null;
    };
    // run: restart from scratch
  }, [char, size, opts.outline, startQuiz, run]);

  const hint = () => {
    const w = writer.current;
    if (!w || status !== 'ready') return;
    const i = current.current;
    mistakes.current[i] = Math.max(mistakes.current[i] ?? 0, HINT_PENALTY);
    void w.highlightStroke(i);
  };

  const animate = async () => {
    const w = writer.current;
    if (!w) return;
    w.cancelQuiz();
    await w.hideCharacter();
    await w.animateCharacter();
    await w.hideCharacter({ duration: 300 });
    startQuiz();
  };

  if (status === 'failed') {
    return (
      <div className="flex flex-col items-center gap-2">
        <HanziGrid size={size}>
          {mode !== 'dictation' && mode !== 'memory' && (
            <span className="absolute inset-0 flex items-center justify-center text-muted-foreground/40" style={{ fontSize: size * 0.7 }} lang="zh">
              {char}
            </span>
          )}
        </HanziGrid>
        <p className="max-w-xs text-center text-sm text-muted-foreground">{t('writing.noStrokeData')}</p>
      </div>
    );
  }

  return (
    <div className="flex flex-col items-center gap-3">
      <div className="relative touch-none select-none">
        <HanziGrid ref={ref} size={size} label={t('writing.padLabel')} />
        {status === 'loading' && <Skeleton className="absolute inset-0" />}
      </div>
      <div className="flex w-full items-center justify-between gap-2 text-sm text-muted-foreground" style={{ maxWidth: size }}>
        <span aria-live="polite">
          {status === 'done' && result
            ? t('writing.scoreLine', { score: result.score })
            : t('writing.strokeProgress', { done, total: strokes || '…' })}
        </span>
        <span>{t('writing.misses', { count: missCount })}</span>
      </div>
      <div className="flex flex-wrap justify-center gap-2">
        {status === 'ready' && (
          <Button variant="outline" size="sm" onClick={hint}>
            <Lightbulb /> {t('writing.hint')}
          </Button>
        )}
        {opts.canAnimate && status !== 'loading' && (
          <Button variant="outline" size="sm" onClick={() => void animate()}>
            <Play /> {t('writing.animate')}
          </Button>
        )}
        {status === 'ready' && !opts.outline && (
          <Button
            variant="ghost"
            size="sm"
            onClick={() => {
              // Peeking at the outline costs the same as a hint on every stroke left
              for (let i = current.current; i < mistakes.current.length; i++) mistakes.current[i] = Math.max(mistakes.current[i] ?? 0, HINT_PENALTY);
              void writer.current?.showOutline();
            }}
          >
            <Eye /> {t('writing.peek')}
          </Button>
        )}
        <Button variant="ghost" size="sm" onClick={() => setRun((r) => r + 1)} disabled={status === 'loading'}>
          <RotateCcw /> {t('writing.restart')}
        </Button>
      </div>
    </div>
  );
}
