import type { CharacterJson } from '@/lib/hanziData';
import {
  blockHeight, CELL, COLUMNS, FRAME_X, FRAME_Y, GAP, GRID_COLORS, GRID_WIDTH, PAD, PAGE, PINYIN_H,
  pinyinPerChar, strokeStepLayout, wordChars, wordsPerPage, type SheetSettings, type SheetWord,
} from './layout';

/** Stroke data per character: undefined while loading, null when not available. */
export type StrokeData = Record<string, CharacterJson | null | undefined>;

const INK = '#1a1a1a';
const CURRENT = '#f06a6a';
const TRACE = '#c4c4c4';
const HANZI_FONT = "'KaiTi', 'STKaiti', 'Kaiti TC', 'BiauKai', 'DFKai-SB', 'Noto Serif CJK SC', serif";
const LATIN_FONT = "'Arial', 'Helvetica', sans-serif";

/** One character drawn from its stroke outlines (or from a font if there is no stroke data). */
function Glyph({ char, data, x, y, size, color = INK, upto, current }: {
  char: string;
  data: CharacterJson | null | undefined;
  x: number;
  y: number;
  size: number;
  color?: string;
  /** Draw only the first `upto` strokes. */
  upto?: number;
  /** Index of a stroke drawn in the highlight colour. */
  current?: number;
}) {
  if (!data) {
    return (
      <text x={x + size / 2} y={y + size * 0.86} fontSize={size * 0.94} textAnchor="middle" fontFamily={HANZI_FONT} fill={color}>
        {char}
      </text>
    );
  }
  const strokes = data.strokes.slice(0, upto ?? data.strokes.length);
  // Stroke data lives in a 1024 box with y pointing up and the baseline at 900.
  return (
    <g transform={`translate(${x} ${y}) scale(${size / 1024}) translate(0 900) scale(1 -1)`}>
      {strokes.map((d, i) => (
        <path key={i} d={d} fill={i === current ? CURRENT : color} />
      ))}
    </g>
  );
}

function Guides({ x, y, size, mi, color }: { x: number; y: number; size: number; mi: boolean; color: string }) {
  const h = size / 2;
  return (
    <g stroke={color} strokeWidth={0.18} strokeDasharray="0.9 0.7" fill="none">
      <line x1={x + h} y1={y} x2={x + h} y2={y + size} />
      <line x1={x} y1={y + h} x2={x + size} y2={y + h} />
      {mi && (
        <>
          <line x1={x} y1={y} x2={x + size} y2={y + size} />
          <line x1={x + size} y1={y} x2={x} y2={y + size} />
        </>
      )}
    </g>
  );
}

/** Splits a meaning into at most `lines` lines of roughly `width` characters. */
function wrap(text: string, width: number, lines: number): string[] {
  const out: string[] = [];
  let line = '';
  for (const word of text.trim().split(/\s+/)) {
    if (!word) continue;
    if ((line + ' ' + word).trim().length > width && line) {
      out.push(line);
      line = word;
    } else line = (line + ' ' + word).trim();
  }
  if (line) out.push(line);
  if (out.length > lines) {
    out.length = lines;
    out[lines - 1] = out[lines - 1]!.slice(0, width - 1) + '…';
  }
  return out;
}

const MEANING_WIDTH = 38;

function WordBlock({ word, settings, data, x, y }: { word: SheetWord; settings: SheetSettings; data: StrokeData; x: number; y: number }) {
  const chars = wordChars(word, settings.script);
  const n = chars.length;
  if (!n) return null;
  const colors = GRID_COLORS[settings.color];
  const mi = settings.gridStyle === 'mi';
  const height = blockHeight(settings.practiceRows);
  const top = PINYIN_H + CELL;
  const syllables = pinyinPerChar(word.pinyin, n);
  const meaning = settings.showMeaning && word.meaning.trim() ? wrap(word.meaning, 26, 3) : [];
  const counts = chars.map((c) => data[c]?.strokes.length ?? 0);
  const steps = strokeStepLayout(n, counts, meaning.length ? MEANING_WIDTH : 0);
  const areaX = n * CELL;
  const labelSize = Math.min(3.3, steps.lineHeight * 0.62);

  return (
    <g transform={`translate(${x} ${y})`}>
      {/* Pinyin strip and model characters */}
      {chars.map((c, i) => (
        <g key={i}>
          <line x1={i * CELL} y1={PINYIN_H / 3} x2={(i + 1) * CELL} y2={PINYIN_H / 3} stroke={colors.guide} strokeWidth={0.18} strokeDasharray="0.9 0.7" />
          <line x1={i * CELL} y1={(PINYIN_H * 2) / 3} x2={(i + 1) * CELL} y2={(PINYIN_H * 2) / 3} stroke={colors.guide} strokeWidth={0.18} strokeDasharray="0.9 0.7" />
          {syllables && (
            <text x={i * CELL + CELL / 2} y={PINYIN_H * 0.72} fontSize={4.1} textAnchor="middle" fontFamily={LATIN_FONT} fill={INK}>
              {syllables[i]}
            </text>
          )}
          <Guides x={i * CELL} y={PINYIN_H} size={CELL} mi={mi} color={colors.guide} />
          <Glyph char={c} data={data[c]} x={i * CELL + CELL * 0.05} y={PINYIN_H + CELL * 0.05} size={CELL * 0.9} />
        </g>
      ))}
      {!syllables && word.pinyin && (
        <text x={areaX / 2} y={PINYIN_H * 0.72} fontSize={4.1} textAnchor="middle" fontFamily={LATIN_FONT} fill={INK}>
          {word.pinyin}
        </text>
      )}

      {/* Stroke order */}
      {settings.showStrokeOrder &&
        chars.map((c, i) => {
          const d = data[c];
          const cy = (i + 0.5) * steps.lineHeight;
          return (
            <g key={i}>
              {d && (
                <text x={areaX + 2.6} y={cy + labelSize * 0.36} fontSize={labelSize} fontFamily={HANZI_FONT} fill={INK}>
                  {d.strokes.length}画
                </text>
              )}
              {d
                ? d.strokes.map((_, k) => (
                    <Glyph
                      key={k}
                      char={c}
                      data={d}
                      x={areaX + steps.labelWidth + 2 + k * steps.pitch}
                      y={cy - steps.size / 2}
                      size={steps.size}
                      upto={k + 1}
                      current={k}
                    />
                  ))
                : null}
            </g>
          );
        })}
      {meaning.map((line, i) => (
        <text
          key={i}
          x={GRID_WIDTH - 2}
          y={top / 2 + (i - (meaning.length - 1) / 2) * 4 + 1.1}
          fontSize={3.1}
          textAnchor="end"
          fontFamily={LATIN_FONT}
          fill="#555"
        >
          {line}
        </text>
      ))}

      {/* Practice rows */}
      {Array.from({ length: settings.practiceRows }, (_, r) =>
        Array.from({ length: COLUMNS }, (_, col) => {
          const cx = col * CELL;
          const cy = top + r * CELL;
          const traced =
            r === 0 && settings.trace === 'model' && col < n ? chars[col] : r === 0 && settings.trace === 'row' ? chars[col % n] : undefined;
          return (
            <g key={`${r}-${col}`}>
              <Guides x={cx} y={cy} size={CELL} mi={mi} color={colors.guide} />
              {traced && <Glyph char={traced} data={data[traced]} x={cx + CELL * 0.05} y={cy + CELL * 0.05} size={CELL * 0.9} color={TRACE} />}
            </g>
          );
        }),
      )}

      {/* Solid lines last so they sit on top of the guides */}
      <g stroke={colors.line} fill="none">
        <rect x={0} y={0} width={GRID_WIDTH} height={height} strokeWidth={0.35} />
        {chars.map((_, i) => (
          <line key={`pv${i}`} x1={(i + 1) * CELL} y1={0} x2={(i + 1) * CELL} y2={top} strokeWidth={0.28} />
        ))}
        <line x1={0} y1={PINYIN_H} x2={areaX} y2={PINYIN_H} strokeWidth={0.28} />
        {Array.from({ length: settings.practiceRows }, (_, r) => (
          <line key={`h${r}`} x1={0} y1={top + r * CELL} x2={GRID_WIDTH} y2={top + r * CELL} strokeWidth={0.28} />
        ))}
        {Array.from({ length: COLUMNS - 1 }, (_, col) => (
          <line key={`v${col}`} x1={(col + 1) * CELL} y1={top} x2={(col + 1) * CELL} y2={height} strokeWidth={0.28} />
        ))}
      </g>
    </g>
  );
}

/** One A4 page of the sheet, drawn in millimetres. */
export function SheetPage({ words, settings, data, page, pages, className }: {
  words: SheetWord[];
  settings: SheetSettings;
  data: StrokeData;
  page: number;
  pages: number;
  className?: string;
}) {
  const colors = GRID_COLORS[settings.color];
  const perPage = wordsPerPage(settings.practiceRows);
  const bh = blockHeight(settings.practiceRows);
  const frameH = perPage * bh + (perPage - 1) * GAP + 2 * PAD;
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox={`0 0 ${PAGE.width} ${PAGE.height}`}
      className={className}
      role="img"
      aria-label={`${settings.title || 'Practice sheet'} ${page}/${pages}`}
    >
      <rect width={PAGE.width} height={PAGE.height} fill="#fff" />
      {settings.title && (
        <text x={FRAME_X} y={FRAME_Y - 3} fontSize={4} fontFamily={`${LATIN_FONT}, ${HANZI_FONT}`} fill="#444">
          {settings.title}
        </text>
      )}
      <rect x={FRAME_X} y={FRAME_Y} width={GRID_WIDTH + 2 * PAD} height={frameH} fill="none" stroke={colors.line} strokeWidth={0.6} />
      {words.map((w, i) => (
        <WordBlock key={w.id} word={w} settings={settings} data={data} x={FRAME_X + PAD} y={FRAME_Y + PAD + i * (bh + GAP)} />
      ))}
      {pages > 1 && (
        <text x={FRAME_X + GRID_WIDTH + 2 * PAD} y={Math.min(PAGE.height - 8, FRAME_Y + frameH + 6)} fontSize={3} textAnchor="end" fontFamily={LATIN_FONT} fill="#888">
          {page}/{pages}
        </text>
      )}
    </svg>
  );
}
