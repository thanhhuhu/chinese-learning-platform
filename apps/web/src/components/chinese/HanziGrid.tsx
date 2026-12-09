import { forwardRef } from 'react';
import { cn } from '@/lib/utils';

/**
 * Practice square with the 米字格 guide lines (centre cross and diagonals),
 * as in Chinese exercise books.
 */
export const HanziGrid = forwardRef<HTMLDivElement, { size: number; className?: string; children?: React.ReactNode; label?: string }>(
  ({ size, className, children, label }, ref) => (
    <div className={cn('relative rounded-md border-2 border-primary/30 bg-card', className)} style={{ width: size, height: size }} aria-label={label}>
      <svg className="pointer-events-none absolute inset-0 text-border" width="100%" height="100%" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden>
        <g stroke="currentColor" strokeWidth="0.6" strokeDasharray="2 2" fill="none" vectorEffect="non-scaling-stroke">
          <line x1="50" y1="0" x2="50" y2="100" />
          <line x1="0" y1="50" x2="100" y2="50" />
          <line x1="0" y1="0" x2="100" y2="100" />
          <line x1="100" y1="0" x2="0" y2="100" />
        </g>
      </svg>
      <div ref={ref} className="absolute inset-0" />
      {children}
    </div>
  ),
);
HanziGrid.displayName = 'HanziGrid';
