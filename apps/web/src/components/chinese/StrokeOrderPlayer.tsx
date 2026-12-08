import { useEffect, useRef, useState } from 'react';
import HanziWriter from 'hanzi-writer';
import { Play } from 'lucide-react';
import { Button } from '@/components/ui/button';

/**
 * Stroke order animation using Hanzi Writer (MIT). Character data comes from
 * hanzi-writer-data (Make Me a Hanzi, Arphic Public License), loaded from the
 * jsDelivr CDN on demand.
 */
export function StrokeOrderPlayer({ char, size = 120 }: { char: string; size?: number }) {
  const ref = useRef<HTMLDivElement>(null);
  const writer = useRef<HanziWriter | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (!ref.current) return;
    ref.current.innerHTML = '';
    setFailed(false);
    const styles = getComputedStyle(document.documentElement);
    writer.current = HanziWriter.create(ref.current, char, {
      width: size,
      height: size,
      padding: 6,
      showOutline: true,
      strokeAnimationSpeed: 1.2,
      delayBetweenStrokes: 180,
      strokeColor: styles.getPropertyValue('--foreground').trim() || '#1c1d21',
      outlineColor: styles.getPropertyValue('--border').trim() || '#e7e4de',
      radicalColor: styles.getPropertyValue('--primary').trim() || '#4f46e5',
      onLoadCharDataError: () => setFailed(true),
    });
    return () => {
      writer.current = null;
    };
  }, [char, size]);

  if (failed) {
    // Stroke data could not be loaded (offline or CDN blocked): show the character on the grid.
    return (
      <div className="flex items-center justify-center rounded-md border bg-card text-5xl" style={{ width: size, height: size }} lang="zh-Hans">
        {char}
      </div>
    );
  }

  return (
    <div className="flex flex-col items-center gap-1">
      <div
        ref={ref}
        className="rounded-md border bg-card"
        style={{
          width: size,
          height: size,
          backgroundImage:
            'linear-gradient(var(--border) 1px, transparent 1px), linear-gradient(90deg, var(--border) 1px, transparent 1px)',
          backgroundSize: `${size / 2}px ${size / 2}px`,
          backgroundPosition: `-1px -1px`,
        }}
        aria-label={char}
      />
      <Button variant="ghost" size="icon-sm" onClick={() => writer.current?.animateCharacter()} aria-label="Play">
        <Play />
      </Button>
    </div>
  );
}
