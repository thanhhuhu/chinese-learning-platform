import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router';
import { Command } from 'cmdk';
import { Dialog as D } from 'radix-ui';
import { useTranslation } from 'react-i18next';
import { BookA, BookMarked, Search } from 'lucide-react';
import { useDebounce } from '@/hooks/useDebounce';
import { useDictionarySearch } from '@/features/dictionary/api';
import { useVocabularyList } from '@/features/vocabulary/api';
import { HanziText, PinyinText } from '@/components/chinese/HanziText';

export function GlobalSearch({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [q, setQ] = useState('');
  const dq = useDebounce(q.trim(), 200);
  const dict = useDictionarySearch(open ? dq : '', 'auto', 6);
  const mine = useVocabularyList({ q: dq, pageSize: 5 }, { enabled: open && dq.length > 0 });

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        onOpenChange(!open);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onOpenChange]);

  const go = (path: string) => {
    onOpenChange(false);
    setQ('');
    navigate(path);
  };

  return (
    <D.Root open={open} onOpenChange={onOpenChange}>
      <D.Portal>
        <D.Overlay className="fixed inset-0 z-50 bg-black/40" />
        <D.Content className="fixed left-1/2 top-[12vh] z-50 w-[calc(100%-2rem)] max-w-xl -translate-x-1/2 overflow-hidden rounded-xl border bg-popover shadow-2xl">
          <D.Title className="sr-only">{t('common.search')}</D.Title>
          <D.Description className="sr-only">{t('topbar.searchPlaceholder')}</D.Description>
          <Command shouldFilter={false} label={t('common.search')}>
            <div className="flex items-center gap-2 border-b px-3">
              <Search className="size-4 text-muted-foreground" />
              <Command.Input value={q} onValueChange={setQ} placeholder={t('topbar.searchPlaceholder')} className="h-12 flex-1 bg-transparent text-sm outline-none" />
            </div>
            <Command.List className="max-h-[60vh] overflow-y-auto p-2">
              {dq && (
                <Command.Item value="__all" onSelect={() => go(`/dictionary?q=${encodeURIComponent(dq)}`)} className="flex cursor-pointer items-center gap-2 rounded-md px-2 py-2 text-sm data-[selected=true]:bg-muted">
                  <Search className="size-4 text-muted-foreground" />
                  {t('topbar.seeAll', { q: dq })}
                </Command.Item>
              )}
              {(mine.data?.items.length ?? 0) > 0 && dq && (
                <Command.Group heading={t('topbar.myWords')} className="[&_[cmdk-group-heading]]:px-2 [&_[cmdk-group-heading]]:py-1.5 [&_[cmdk-group-heading]]:text-xs [&_[cmdk-group-heading]]:text-muted-foreground">
                  {mine.data!.items.map((w) => (
                    <Command.Item key={w.id} value={`v-${w.id}`} onSelect={() => go(`/vocabulary/${w.id}`)} className="flex cursor-pointer items-center gap-3 rounded-md px-2 py-2 data-[selected=true]:bg-muted">
                      <BookMarked className="size-4 text-muted-foreground" />
                      <HanziText simplified={w.simplified} traditional={w.traditional} pinyin={w.pinyin} className="text-lg" />
                      <PinyinText pinyin={w.pinyin} className="text-sm" />
                      <span className="truncate text-sm text-muted-foreground">{w.definitions[0]?.text}</span>
                    </Command.Item>
                  ))}
                </Command.Group>
              )}
              {(dict.data?.items.length ?? 0) > 0 && dq && (
                <Command.Group heading={t('topbar.dictionaryResults')} className="[&_[cmdk-group-heading]]:px-2 [&_[cmdk-group-heading]]:py-1.5 [&_[cmdk-group-heading]]:text-xs [&_[cmdk-group-heading]]:text-muted-foreground">
                  {dict.data!.items.map((e) => (
                    <Command.Item key={e.id} value={`d-${e.id}`} onSelect={() => go(`/dictionary/${e.id}`)} className="flex cursor-pointer items-center gap-3 rounded-md px-2 py-2 data-[selected=true]:bg-muted">
                      <BookA className="size-4 text-muted-foreground" />
                      <HanziText simplified={e.simplified} traditional={e.traditional} pinyin={e.pinyinNumbered} className="text-lg" />
                      <PinyinText pinyin={e.pinyinNumbered} className="text-sm" />
                      <span className="truncate text-sm text-muted-foreground">{e.senses.find((s) => s.lang === 'vi')?.gloss ?? e.senses[0]?.gloss}</span>
                    </Command.Item>
                  ))}
                </Command.Group>
              )}
            </Command.List>
          </Command>
        </D.Content>
      </D.Portal>
    </D.Root>
  );
}
