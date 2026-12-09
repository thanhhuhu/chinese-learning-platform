import { Fragment } from 'react';
import { cn } from '@/lib/utils';

/**
 * A small, safe Markdown renderer for AI replies: paragraphs, headings,
 * bullet and numbered lists, **bold**, *italic* and `code`. Text is never
 * inserted as HTML.
 */
function inline(text: string, keyBase: string): React.ReactNode[] {
  const out: React.ReactNode[] = [];
  const re = /(\*\*[^*]+\*\*|`[^`]+`|\*[^*\s][^*]*\*)/g;
  let last = 0;
  let m: RegExpExecArray | null;
  let i = 0;
  while ((m = re.exec(text))) {
    if (m.index > last) out.push(text.slice(last, m.index));
    const tok = m[0];
    const key = `${keyBase}-${i++}`;
    if (tok.startsWith('**')) out.push(<strong key={key}>{tok.slice(2, -2)}</strong>);
    else if (tok.startsWith('`')) out.push(<code key={key} className="rounded bg-muted px-1 py-0.5 text-[0.9em]">{tok.slice(1, -1)}</code>);
    else out.push(<em key={key}>{tok.slice(1, -1)}</em>);
    last = m.index + tok.length;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}

type Block = { kind: 'p'; text: string } | { kind: 'h'; text: string } | { kind: 'ul' | 'ol'; items: string[] };

export function parseBlocks(src: string): Block[] {
  const blocks: Block[] = [];
  let para: string[] = [];
  const flush = () => {
    if (para.length) blocks.push({ kind: 'p', text: para.join('\n') });
    para = [];
  };
  for (const raw of src.replace(/\r/g, '').split('\n')) {
    const line = raw.trimEnd();
    const ul = /^\s*[-*•]\s+(.*)$/.exec(line);
    const ol = /^\s*\d+[.)]\s+(.*)$/.exec(line);
    const h = /^#{1,6}\s+(.*)$/.exec(line);
    if (!line.trim()) {
      flush();
    } else if (h) {
      flush();
      blocks.push({ kind: 'h', text: h[1]! });
    } else if (ul || ol) {
      flush();
      const kind = ul ? 'ul' : 'ol';
      const last = blocks.at(-1);
      const item = (ul ?? ol)![1]!;
      if (last && last.kind === kind) last.items.push(item);
      else blocks.push({ kind, items: [item] });
    } else {
      const last = blocks.at(-1);
      // A continuation line of a list item
      if (!para.length && last && (last.kind === 'ul' || last.kind === 'ol') && /^\s{2,}/.test(raw)) last.items[last.items.length - 1] += `\n${line.trim()}`;
      else para.push(line);
    }
  }
  flush();
  return blocks;
}

export function Markdown({ text, className }: { text: string; className?: string }) {
  const blocks = parseBlocks(text);
  const lines = (s: string, k: string) =>
    s.split('\n').map((l, i, arr) => (
      <Fragment key={`${k}-l${i}`}>
        {inline(l, `${k}-l${i}`)}
        {i < arr.length - 1 && <br />}
      </Fragment>
    ));
  return (
    <div className={cn('space-y-2 leading-relaxed', className)}>
      {blocks.map((b, i) => {
        const k = `b${i}`;
        if (b.kind === 'h') return <p key={k} className="font-semibold">{inline(b.text, k)}</p>;
        if (b.kind === 'p') return <p key={k}>{lines(b.text, k)}</p>;
        const List = b.kind === 'ul' ? 'ul' : 'ol';
        const items = b.items;
        return (
          <List key={k} className={cn('space-y-1 pl-5', b.kind === 'ul' ? 'list-disc' : 'list-decimal')}>
            {items.map((it, j) => (
              <li key={`${k}-${j}`}>{lines(it, `${k}-${j}`)}</li>
            ))}
          </List>
        );
      })}
    </div>
  );
}
