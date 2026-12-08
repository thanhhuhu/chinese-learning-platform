import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { useTranslation } from 'react-i18next';
import { Library, MoreHorizontal, Pencil, Plus, Tag as TagIcon, Trash2, X } from 'lucide-react';
import { toast } from 'sonner';
import type { Collection } from '@clp/shared';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input, Label, Textarea } from '@/components/ui/input';
import { Dialog, DialogContent, DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/overlay';
import { EmptyState, ErrorState, ListSkeleton, PageHeader } from '@/components/common/states';
import { ConfirmDialog } from '@/components/common/ConfirmDialog';
import { useCollections, useCreateTag, useDeleteCollection, useDeleteTag, useSaveCollection, useTags } from '@/features/vocabulary/api';

export function CollectionDialog({ open, onOpenChange, initial }: { open: boolean; onOpenChange: (o: boolean) => void; initial?: Collection }) {
  const { t } = useTranslation();
  const save = useSaveCollection();
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  useEffect(() => {
    if (open) {
      setName(initial?.name ?? '');
      setDescription(initial?.description ?? '');
    }
  }, [open, initial]);
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent title={initial ? t('common.edit') : t('collections.new')}>
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            save.mutate(
              { id: initial?.id, name: name.trim(), description: description.trim() || undefined },
              {
                onSuccess: () => {
                  toast.success(t('common.saved'));
                  onOpenChange(false);
                },
                onError: (err) => toast.error(err.message),
              },
            );
          }}
        >
          <div className="space-y-1.5">
            <Label htmlFor="cname">{t('collections.name')}</Label>
            <Input id="cname" value={name} onChange={(e) => setName(e.target.value)} required maxLength={120} autoFocus />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="cdesc">{t('collections.description')}</Label>
            <Textarea id="cdesc" value={description} onChange={(e) => setDescription(e.target.value)} maxLength={1000} />
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              {t('common.cancel')}
            </Button>
            <Button type="submit" disabled={!name.trim() || save.isPending}>
              {t('common.save')}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function TagsCard() {
  const { t } = useTranslation();
  const tags = useTags();
  const create = useCreateTag();
  const del = useDeleteTag();
  const [name, setName] = useState('');
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <TagIcon className="size-4" />
          {t('collections.tags')}
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-3">
        {tags.data?.length ? (
          <div className="flex flex-wrap gap-1.5">
            {tags.data.map((tag) => (
              <span key={tag.id} className="inline-flex items-center gap-1 rounded-full border bg-card py-0.5 pl-2.5 pr-1 text-xs">
                <Link to={`/vocabulary?tag=${tag.id}`} className="hover:underline">
                  {tag.name}
                </Link>
                <button type="button" className="rounded-full p-0.5 hover:bg-muted" aria-label={`${t('common.delete')} ${tag.name}`} onClick={() => del.mutate(tag.id)}>
                  <X className="size-3" />
                </button>
              </span>
            ))}
          </div>
        ) : (
          <p className="text-sm text-muted-foreground">{t('collections.noTags')}</p>
        )}
        <form
          className="flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            create.mutate({ name: name.trim() }, { onSuccess: () => setName(''), onError: (err) => toast.error(err.message) });
          }}
        >
          <Input value={name} onChange={(e) => setName(e.target.value)} placeholder={t('collections.newTag')} maxLength={40} aria-label={t('collections.newTag')} />
          <Button type="submit" variant="outline" size="icon" disabled={!name.trim()} aria-label={t('common.add')}>
            <Plus />
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}

export function CollectionsPage() {
  const { t } = useTranslation();
  const [params, setParams] = useSearchParams();
  const list = useCollections();
  const del = useDeleteCollection();
  const [dialog, setDialog] = useState<{ open: boolean; initial?: Collection }>({ open: params.get('new') === '1' });
  const [toDelete, setToDelete] = useState<Collection | null>(null);

  return (
    <div>
      <PageHeader
        title={t('collections.title')}
        description={t('collections.subtitle')}
        actions={
          <Button onClick={() => setDialog({ open: true })}>
            <Plus />
            {t('collections.new')}
          </Button>
        }
      />
      <div className="grid gap-6 lg:grid-cols-3">
        <div className="lg:col-span-2">
          {list.isError ? (
            <ErrorState onRetry={() => void list.refetch()} />
          ) : list.isLoading ? (
            <ListSkeleton rows={3} />
          ) : !list.data?.length ? (
            <EmptyState icon={Library} title={t('collections.empty')} body={t('collections.emptyBody')} action={<Button size="sm" onClick={() => setDialog({ open: true })}>{t('collections.new')}</Button>} />
          ) : (
            <ul className="grid gap-3 sm:grid-cols-2">
              {list.data.map((c) => (
                <li key={c.id}>
                  <Card className="flex h-full items-start gap-3 p-4 transition-colors hover:bg-muted/40">
                    <Link to={`/collections/${c.id}`} className="min-w-0 flex-1 space-y-1">
                      <p className="truncate font-medium">{c.name}</p>
                      {c.description && <p className="line-clamp-2 text-sm text-muted-foreground">{c.description}</p>}
                      <p className="text-xs text-muted-foreground">{t('collections.words', { count: c.itemCount })}</p>
                    </Link>
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <Button variant="ghost" size="icon-sm" aria-label="Actions">
                          <MoreHorizontal />
                        </Button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent>
                        <DropdownMenuItem onSelect={() => setDialog({ open: true, initial: c })}>
                          <Pencil />
                          {t('common.edit')}
                        </DropdownMenuItem>
                        <DropdownMenuItem className="text-destructive" onSelect={() => setToDelete(c)}>
                          <Trash2 />
                          {t('common.delete')}
                        </DropdownMenuItem>
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </Card>
                </li>
              ))}
            </ul>
          )}
        </div>
        <TagsCard />
      </div>

      <CollectionDialog
        open={dialog.open}
        initial={dialog.initial}
        onOpenChange={(open) => {
          setDialog({ open });
          if (!open && params.get('new')) setParams({}, { replace: true });
        }}
      />
      <ConfirmDialog
        open={!!toDelete}
        onOpenChange={(o) => !o && setToDelete(null)}
        title={`${t('common.delete')}: ${toDelete?.name ?? ''}`}
        pending={del.isPending}
        onConfirm={() =>
          toDelete &&
          del.mutate(toDelete.id, {
            onSuccess: () => {
              toast.success(t('common.deleted'));
              setToDelete(null);
            },
          })
        }
      />
    </div>
  );
}
