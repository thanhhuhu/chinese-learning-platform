import { useUi } from '@/stores/ui';
import { cn } from '@/lib/utils';
import { isHanzi, splitPinyin, TONE_CLASS } from '@/lib/chinese';
import { pinyinToZhuyin } from '@clp/shared';

interface HanziTextProps {
  simplified: string;
  traditional: string;
  /** Pinyin with tone marks or numbers. */
  pinyin?: string;
  zhuyin?: string | null;
  /** Show phonetics above each character when they line up. */
  ruby?: boolean;
  className?: string;
  /** Override the user's default script. */
  script?: 'simplified' | 'traditional';
}

/**
 * Renders a word in the user's preferred script with the right lang attribute
 * (so Simplified and Traditional use their own glyph forms), optional ruby
 * phonetics and optional tone colors.
 */
export function HanziText({ simplified, traditional, pinyin, zhuyin, ruby, className, script }: HanziTextProps) {
  const pref = useUi((s) => s.script);
  const phonetic = useUi((s) => s.phonetic);
  const toneColors = useUi((s) => s.toneColors);
  const useScript = script ?? pref;
  const text = useScript === 'traditional' ? traditional : simplified;
  const lang = useScript === 'traditional' ? 'zh-Hant' : 'zh-Hans';

  const chars = [...text];
  const hanziCount = chars.filter(isHanzi).length;
  const syllables = pinyin ? splitPinyin(pinyin) : [];
  const zhuyinParts = (zhuyin ?? (pinyin && /\d/.test(pinyin) ? pinyinToZhuyin(pinyin) : '')).split(/\s+/).filter(Boolean);

  if (!ruby || !pinyin || syllables.length !== hanziCount) {
    return (
      <span lang={lang} className={className}>
        {toneColors && syllables.length === hanziCount
          ? (() => {
              let i = 0;
              return chars.map((c, k) => (
                <span key={k} className={isHanzi(c) ? TONE_CLASS[syllables[i++]?.tone ?? 5] : undefined}>
                  {c}
                </span>
              ));
            })()
          : text}
      </span>
    );
  }

  let i = 0;
  return (
    <span lang={lang} className={cn('inline-flex flex-wrap items-end', className)}>
      {chars.map((c, k) => {
        if (!isHanzi(c)) return <span key={k}>{c}</span>;
        const syl = syllables[i];
        const zh = zhuyinParts[i];
        i++;
        const toneCls = toneColors && syl ? TONE_CLASS[syl.tone] : undefined;
        return (
          <ruby key={k} className={toneCls}>
            {c}
            <rt className={toneCls}>
              {phonetic !== 'zhuyin' && syl?.text}
              {phonetic === 'both' && zh ? ' ' : ''}
              {phonetic !== 'pinyin' && zh}
            </rt>
          </ruby>
        );
      })}
    </span>
  );
}

export function PinyinText({ pinyin, className }: { pinyin: string; className?: string }) {
  const toneColors = useUi((s) => s.toneColors);
  const syllables = splitPinyin(pinyin);
  return (
    <span className={className}>
      {syllables.map((s, i) => (
        <span key={i} className={toneColors ? TONE_CLASS[s.tone] : undefined}>
          {s.text}
          {i < syllables.length - 1 ? ' ' : ''}
        </span>
      ))}
    </span>
  );
}

/** Shows pinyin, zhuyin or both according to the user's setting. */
export function Phonetics({ pinyin, zhuyin, className }: { pinyin: string; zhuyin?: string | null; className?: string }) {
  const phonetic = useUi((s) => s.phonetic);
  const z = zhuyin || (/\d/.test(pinyin) ? pinyinToZhuyin(pinyin) : null);
  return (
    <span className={cn('inline-flex flex-wrap gap-x-2', className)}>
      {phonetic !== 'zhuyin' && <PinyinText pinyin={pinyin} />}
      {phonetic !== 'pinyin' && z && (
        <span lang="zh-Hant" className="text-muted-foreground">
          {z}
        </span>
      )}
    </span>
  );
}
