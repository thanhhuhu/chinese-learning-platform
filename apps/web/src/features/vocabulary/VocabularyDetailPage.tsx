import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { useTranslation } from 'react-i18next';
import { ArrowLeft, BookA, Pencil, Star, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/misc';
import { ErrorState } from '@/components/common/states';
import { ConfirmDialog } from '@/components/common/ConfirmDialog';
import { HanziText, Phonetics, PinyinText } from '@/components/chinese/HanziText';
import { AudioButton } from '@/components/chinese/AudioButton';
import { LevelBadge, SourceBadge, StatusBadge } from '@/components/chinese/badges';
import { StrokeOrderPlayer } from '@/components/chinese/StrokeOrderPlayer';
import { isHanzi } from '@/lib/chinese';
import { useUi } from '@/stores/ui';
import { useDeleteVocabulary, useToggleFavorite, useVocabulary } from './api';
import { AiExplainCard } from './AiExplainCard';

export function VocabularyDetailPage() {
  const { t } = useTranslation();
  const { id } = useParams();
  const navigate = useNavigate();
  const q = useVocabulary(id);
  const del = useDeleteVocabulary();
  const fav = useToggleFavorite();
  const script = useUi((s) => s.script);
  const lang = useUi((s) => s.language);
  const [confirm, setConfirm] = useState(false);

  if (q.isError) return <ErrorState onRetry={() => void q.refetch()} />;
  if (!q.data) return <Skeleton className="h-80" />;
  const w = q.data;
  const text = script === 'traditional' ? w.traditional : w.simplified;
  const locale = lang === 'vi' ? 'vi-VN' : lang === 'zh' ? 'zh-CN' : 'en-US';

  return (
    <div className="space-y-6">
      <Button variant="ghost" size="sm" asChild>
        <Link to="/vocabulary">
          <ArrowLeft />
          {t('common.back')}
        </Link>
      </Button>

      <Card className="p-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <div className="space-y-2">
            <HanziText simplified={w.simplified} traditional={w.traditional} pinyin={w.pinyin} zhuyin={w.zhuyin} className="text-5xl" />
            <div className="flex flex-wrap items-center gap-2">
              <Phonetics pinyin={w.pinyin} zhuyin={w.zhuyin} className="text-lg" />
              <AudioButton text={text} audioUrl={null} />
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <StatusBadge status={w.status} />
              {w.hskLevel && <LevelBadge system="hsk" level={w.hskLevel} />}
              {w.tocflLevel && <LevelBadge system="tocfl" level={w.tocflLevel} />}
              {w.partOfSpeech && <span className="text-sm text-muted-foreground">{w.partOfSpeech}</span>}
              {w.tags.map((tag) => (
                <Link key={tag.id} to={`/vocabulary?tag=${tag.id}`} className="rounded-full bg-muted px-2 py-0.5 text-xs hover:underline">
                  {tag.name}
                </Link>
              ))}
            </div>
          </div>
          <div className="flex gap-2">
            <Button variant="outline" size="icon" aria-pressed={w.isFavorite} aria-label={t('vocabulary.fields.favorite')} onClick={() => fav.mutate({ id: w.id, isFavorite: !w.isFavorite })}>
              <Star className={w.isFavorite ? 'fill-warning text-warning' : undefined} />
            </Button>
            <Button variant="outline" asChild>
              <Link to={`/vocabulary/${w.id}/edit`}>
                <Pencil />
                {t('common.edit')}
              </Link>
            </Button>
            <Button variant="outline" size="icon" aria-label={t('common.delete')} onClick={() => setConfirm(true)}>
              <Trash2 />
            </Button>
          </div>
        </div>
      </Card>

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          <Card>
            <CardHeader>
              <CardTitle>{t('vocabulary.detail.meanings')}</CardTitle>
            </CardHeader>
            <CardContent>
              {w.definitions.length ? (
                <ul className="space-y-1.5 text-sm">
                  {w.definitions.map((d) => (
                    <li key={d.id} className="flex flex-wrap items-center gap-2">
                      <span className="w-7 text-xs font-medium uppercase text-muted-foreground">{d.lang}</span>
                      <span className="flex-1">{d.text}</span>
                      <SourceBadge source={d.source} />
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-sm text-muted-foreground">—</p>
              )}
              {w.definitionZh && (
                <p lang="zh-Hans" className="mt-3 text-sm">
                  {w.definitionZh}
                </p>
              )}
            </CardContent>
          </Card>

          {w.examples.length > 0 && (
            <Card>
              <CardHeader>
                <CardTitle>{t('vocabulary.detail.examples')}</CardTitle>
              </CardHeader>
              <CardContent>
                <ul className="space-y-3">
                  {w.examples.map((e) => (
                    <li key={e.id} className="space-y-0.5">
                      <div className="flex items-center gap-1">
                        <p lang="zh-Hans" className="text-lg">
                          {e.chinese}
                        </p>
                        <AudioButton text={e.chinese} slow={false} />
                      </div>
                      {e.pinyin && <PinyinText pinyin={e.pinyin} className="text-sm" />}
                      {e.translationVi && <p className="text-sm text-muted-foreground">{e.translationVi}</p>}
                      {e.translationEn && <p className="text-sm text-muted-foreground">{e.translationEn}</p>}
                    </li>
                  ))}
                </ul>
              </CardContent>
            </Card>
          )}

          {w.notes && (
            <Card>
              <CardHeader>
                <CardTitle>{t('vocabulary.detail.notes')}</CardTitle>
              </CardHeader>
              <CardContent>
                <p className="whitespace-pre-wrap text-sm">{w.notes}</p>
              </CardContent>
            </Card>
          )}
        </div>

        <div className="space-y-6">
          <AiExplainCard word={w} />
          <Card>
            <CardHeader>
              <CardTitle>{t('dictionary.strokeOrder')}</CardTitle>
            </CardHeader>
            <CardContent className="flex flex-wrap gap-3">
              {[...new Set([...text].filter(isHanzi))].map((c) => (
                <StrokeOrderPlayer key={c} char={c} size={88} />
              ))}
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle>{t('vocabulary.detail.info')}</CardTitle>
            </CardHeader>
            <CardContent className="space-y-2 text-sm">
              <p className="text-muted-foreground">
                {t('vocabulary.detail.added')}: {new Date(w.createdAt).toLocaleDateString(locale)}
              </p>
              {w.dictEntryId && (
                <Button variant="outline" size="sm" asChild>
                  <Link to={`/dictionary/${w.dictEntryId}`}>
                    <BookA />
                    {t('vocabulary.detail.openInDictionary')}
                  </Link>
                </Button>
              )}
            </CardContent>
          </Card>
        </div>
      </div>

      <ConfirmDialog
        open={confirm}
        onOpenChange={setConfirm}
        title={t('common.delete')}
        pending={del.isPending}
        onConfirm={() =>
          del.mutate([w.id], {
            onSuccess: () => {
              toast.success(t('common.deleted'));
              navigate('/vocabulary');
            },
            onError: (e) => toast.error(e.message),
          })
        }
      />
    </div>
  );
}
