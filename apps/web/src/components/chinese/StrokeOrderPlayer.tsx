import { useEffect, useRef, useState } from 'react';
import HanziWriter from 'hanzi-writer';
import { useTranslation } from 'react-i18next';
import { Play } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { charDataLoader } from '@/lib/hanziData';
import { HanziGrid } from './HanziGrid';

export function themeColor(name: string, fallback: string) {
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim() || fallback;
}

/**
 * Stroke order animation using Hanzi Writer (MIT). Character data comes from
 * hanzi-writer-data (Make Me a Hanzi, Arphic Public License), see lib/hanziData.
 */
export function StrokeOrderPlayer({ char, size = 120, autoplay = false }: { char: string; size?: number; autoplay?: boolean }) {
  const { t } = useTranslation();
  const ref = useRef<HTMLDivElement>(null);
  const writer = useRef<HanziWriter | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (!ref.current) return;
    ref.current.replaceChildren();
    setFailed(false);
    writer.current = HanziWriter.create(ref.current, char, {
      width: size,
      height: size,
      padding: Math.round(size * 0.06),
      showOutline: true,
      strokeAnimationSpeed: 1.2,
      delayBetweenStrokes: 180,
      strokeColor: themeColor('--foreground', '#1c1d21'),
      outlineColor: themeColor('--border', '#e7e4de'),
      radicalColor: themeColor('--primary', '#4f46e5'),
      charDataLoader,
      onLoadCharDataError: () => setFailed(true),
      onLoadCharDataSuccess: () => {
        if (autoplay) void writer.current?.animateCharacter();
      },
    });
    return () => {
      writer.current = null;
    };
  }, [char, size, autoplay]);

  if (failed) {
    // Stroke data could not be loaded (offline, or no data for this character): show the character on the grid.
    return (
      <div className="flex flex-col items-center gap-1">
        <HanziGrid size={size}>
          <span className="absolute inset-0 flex items-center justify-center" style={{ fontSize: size * 0.7 }} lang="zh-Hans">
            {char}
          </span>
        </HanziGrid>
        <p className="max-w-[10rem] text-center text-xs text-muted-foreground">{t('writing.noStrokeData')}</p>
      </div>
    );
  }

  return (
    <div className="flex flex-col items-center gap-1">
      <HanziGrid ref={ref} size={size} label={char} />
      <Button variant="ghost" size="icon-sm" onClick={() => void writer.current?.animateCharacter()} aria-label={t('writing.animate')} title={t('writing.animate')}>
        <Play />
      </Button>
    </div>
  );
}
