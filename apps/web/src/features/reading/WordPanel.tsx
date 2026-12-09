import { useState } from 'react';
import { Link } from 'react-router';
import { useTranslation } from 'react-i18next';
import { BookA, Check, Plus, X } from 'lucide-react';
import { toast } from 'sonner';
import type { GlossaryItem } from '@clp/shared';
import { Button } from '@/components/ui/button';
import { Badge, Skeleton } from '@/components/ui/misc';
import { AudioButton } from '@/components/chinese/AudioButton';
import { Phonetics } from '@/components/chinese/HanziText';
import { SourceBadge } from '@/components/chinese/badges';
import { entryToVocabulary } from '@/features/dictionary/AddToVocabularyButton';
import { useCreateVocabulary } from '@/features/vocabulary/api';
import { useWordLookup } from '@/features/content-api';
import { ApiRequestError } from '@/lib/api';
import { useUi } from '@/stores/ui';

export interface SelectedWord {
  simplified: string;
  traditional: string;
  pinyin?: string;
}

/**
 * Meaning of a tapped word: the text's own glossary first (written for the
 * text), then the dictionary and the exam lists. Saves the word to the
 * vocabulary with whatever meanings were found, labelled by source.
 */
export function WordPanel({ word, glossary, onClose }: { word: SelectedWord; glossary?: GlossaryItem | null; onClose: () => void }) {
  const { t } = useTranslation();
  const script = useUi((s) => s.script);
  const lookup = useWordLookup(word.simplified);
  const create = useCreateVocabulary();
  const [saved, setSaved] = useState(false);
  const entries = lookup.data?.entries ?? [];
  const exam = lookup.data?.exam ?? [];
  // The dictionary reading that matches the text's Pinyin comes first
  const key = (p?: string) => (p ?? '').normalize('NFD').replace(/[^a-z]/gi, '').toLowerCase();
  const sorted = [...entries].sort((a, b) => Number(key(b.pinyinMarked) === key(word.pinyin)) - Number(key(a.pinyinMarked) === key(word.pinyin)));
  const pinyin = word.pinyin || sorted[0]?.pinyinMarked || exam[0]?.pinyin || glossary?.pinyin || '';
  const display = script === 'traditional' ? word.traditional : word.simplified;

  const save = () => {
    const entry = sorted[0];
    const base = entry
      ? entryToVocabulary(entry)
      : { simplified: word.simplified, traditional: word.traditional, pinyin, definitions: [] as { lang: 'vi' | 'en'; text: string; source: 'dictionary' | 'user' | 'ai' }[] };
    const defs = [...base.definitions];
    // The glossary meanings were written for the app's texts: kept as the user's own, editable
    if (glossary?.vi) defs.unshift({ lang: 'vi', text: glossary.vi, source: 'user' });
    if (!entry && exam[0]?.meaningEn) defs.push({ lang: 'en', text: exam[0].meaningEn, source: 'dictionary' });
    create.mutate(
      { ...base, pinyin: pinyin || base.pinyin, definitions: defs },
      {
        onSuccess: () => {
          setSaved(true);
          toast.success(t('dictionary.added'));
        },
        onError: (err) => {
          if (err instanceof ApiRequestError && err.status === 409) {
            setSaved(true);
            toast.info(t('dictionary.alreadySaved'));
          } else toast.error(err.message);
        },
      },
    );
  };

  return (
    <div className="space-y-3" aria-live="polite">
      <div className="flex items-start justify-between gap-2">
        <div>
          <p lang={script === 'traditional' ? 'zh-Hant' : 'zh-Hans'} className="text-3xl">
            {display}
          </p>
          {pinyin && <Phonetics pinyin={pinyin} className="text-sm" />}
        </div>
        <div className="flex items-center gap-1">
          <AudioButton text={display} />
          <Button variant="ghost" size="icon-sm" onClick={onClose} aria-label={t('common.close')}>
            <X />
          </Button>
        </div>
      </div>

      {glossary && (glossary.vi || glossary.en) && (
        <div className="rounded-md bg-accent/50 px-3 py-2 text-sm">
          <p className="text-xs font-medium text-muted-foreground">{t('reading.glossaryNote')}</p>
          <p>{glossary.vi ?? glossary.en}</p>
        </div>
      )}

      {lookup.isLoading ? (
        <Skeleton className="h-16" />
      ) : sorted.length ? (
        <div className="space-y-2">
          {sorted.slice(0, 3).map((e) => (
            <div key={e.id} className="text-sm">
              <div className="flex flex-wrap items-center gap-1">
                <span className="text-xs text-muted-foreground">{e.pinyinMarked}</span>
                {e.levels.map((l) => (
                  <Badge key={l.system} variant="outline">
                    {l.system === 'tocfl' ? 'TOCFL' : l.system === 'hsk3' ? 'HSK 3.0' : 'HSK'} {l.level}
                  </Badge>
                ))}
              </div>
              <ul className="ml-4 list-disc text-sm">
                {e.senses.slice(0, 4).map((s, i) => (
                  <li key={i}>
                    {s.gloss} {!s.verified && <SourceBadge source="ai" />}
                  </li>
                ))}
              </ul>
            </div>
          ))}
          <p className="text-[11px] text-muted-foreground">{t('reading.dictionarySource')}</p>
        </div>
      ) : exam.length ? (
        <div className="space-y-1 text-sm">
          <div className="flex flex-wrap gap-1">
            {exam.map((x) => (
              <Badge key={`${x.system}${x.level}`} variant="outline">
                {x.label}
              </Badge>
            ))}
          </div>
          {exam[0]?.meaningEn && <p>{exam[0].meaningEn}</p>}
        </div>
      ) : (
        !glossary && <p className="text-sm text-muted-foreground">{t('reading.notInDictionary')}</p>
      )}

      <div className="flex flex-wrap gap-2">
        <Button size="sm" onClick={save} disabled={create.isPending || saved || !pinyin}>
          {saved ? <Check /> : <Plus />}
          {saved ? t('dictionary.added') : t('dictionary.addToVocabulary')}
        </Button>
        {sorted[0] && (
          <Button size="sm" variant="outline" asChild>
            <Link to={`/dictionary/${sorted[0].id}`}>
              <BookA /> {t('reading.openDictionary')}
            </Link>
          </Button>
        )}
      </div>
    </div>
  );
}
