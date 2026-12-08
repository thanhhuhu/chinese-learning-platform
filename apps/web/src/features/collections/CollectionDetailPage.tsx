import { useState } from 'react';
import { Link, useParams } from 'react-router';
import { useTranslation } from 'react-i18next';
import { ArrowLeft, BookMarked, Layers, Pencil, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/misc';
import { EmptyState, ErrorState, ListSkeleton, PageHeader, Pagination } from '@/components/common/states';
import { HanziText, Phonetics } from '@/components/chinese/HanziText';
import { useCollection, useRemoveFromCollection, useVocabularyList } from '@/features/vocabulary/api';
import { CollectionDialog } from './CollectionsPage';

export function CollectionDetailPage() {
  const { t } = useTranslation();
  const { id } = useParams();
  const [page, setPage] = useState(1);
  const [editing, setEditing] = useState(false);
  const col = useCollection(id);
  const words = useVocabularyList({ collectionId: id, page, pageSize: 25 });
  const remove = useRemoveFromCollection();

  if (col.isError) return <ErrorState onRetry={() => void col.refetch()} />;
  if (!col.data) return <Skeleton className="h-40" />;

  return (
    <div>
      <Button variant="ghost" size="sm" asChild className="mb-2">
        <Link to="/collections">
          <ArrowLeft />
          {t('common.back')}
        </Link>
      </Button>
      <PageHeader
        title={col.data.name}
        description={col.data.description ?? t('collections.words', { count: col.data.itemCount })}
        actions={
          <>
            <Button variant="outline" onClick={() => setEditing(true)}>
              <Pencil />
              {t('common.edit')}
            </Button>
            <Button asChild disabled={!col.data.itemCount}>
              <Link to={`/flashcards?fromCollection=${col.data.id}`}>
                <Layers />
                {t('flashcards.fromCollection')}
              </Link>
            </Button>
          </>
        }
      />
      {words.isLoading ? (
        <ListSkeleton />
      ) : !words.data?.items.length ? (
        <EmptyState icon={BookMarked} title={t('collections.noWords')} action={<Button size="sm" asChild><Link to="/vocabulary">{t('vocabulary.title')}</Link></Button>} />
      ) : (
        <>
          <ul className="space-y-2">
            {words.data.items.map((w) => (
              <li key={w.id}>
                <Card className="flex items-center gap-4 p-3">
                  <Link to={`/vocabulary/${w.id}`} className="flex min-w-0 flex-1 items-center gap-4">
                    <HanziText simplified={w.simplified} traditional={w.traditional} pinyin={w.pinyin} className="min-w-14 text-2xl" />
                    <div className="min-w-0">
                      <Phonetics pinyin={w.pinyin} zhuyin={w.zhuyin} className="text-sm" />
                      <p className="truncate text-sm text-muted-foreground">{w.definitions.map((d) => d.text).join('; ')}</p>
                    </div>
                  </Link>
                  <Button variant="ghost" size="icon-sm" aria-label={t('common.delete')} onClick={() => remove.mutate({ collectionId: id!, vocabularyIds: [w.id] })}>
                    <X />
                  </Button>
                </Card>
              </li>
            ))}
          </ul>
          <Pagination page={page} pageSize={25} total={words.data.total} onPage={setPage} />
        </>
      )}
      <CollectionDialog open={editing} onOpenChange={setEditing} initial={col.data} />
    </div>
  );
}
