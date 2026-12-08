import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Check, Plus } from 'lucide-react';
import { toast } from 'sonner';
import type { DictEntry } from '@clp/shared';
import { Button } from '@/components/ui/button';
import { ApiRequestError } from '@/lib/api';
import { useCreateVocabulary } from '@/features/vocabulary/api';

export function entryToVocabulary(entry: DictEntry) {
  const level = (system: string) => {
    const l = entry.levels.find((x) => x.system === system);
    return l ? Number(l.level) : undefined;
  };
  return {
    dictEntryId: entry.id,
    simplified: entry.simplified,
    traditional: entry.traditional,
    pinyin: entry.pinyinMarked,
    zhuyin: entry.zhuyin ?? undefined,
    hskLevel: level('hsk2') ?? level('hsk3'),
    tocflLevel: level('tocfl'),
    definitions: entry.senses
      .filter((s) => s.verified)
      .slice(0, 8)
      .map((s) => ({ lang: s.lang, text: s.gloss.slice(0, 500), source: 'dictionary' as const })),
  };
}

export function AddToVocabularyButton({ entry, size = 'sm' }: { entry: DictEntry; size?: 'sm' | 'default' }) {
  const { t } = useTranslation();
  const create = useCreateVocabulary();
  const [saved, setSaved] = useState(false);
  return (
    <Button
      size={size}
      variant={saved ? 'secondary' : 'default'}
      disabled={create.isPending || saved}
      onClick={(e) => {
        e.preventDefault();
        e.stopPropagation();
        create.mutate(entryToVocabulary(entry), {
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
        });
      }}
    >
      {saved ? <Check /> : <Plus />}
      {saved ? t('dictionary.added') : t('dictionary.addToVocabulary')}
    </Button>
  );
}
