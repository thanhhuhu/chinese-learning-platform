import { useState } from 'react';
import { Link, useParams } from 'react-router';
import { useTranslation } from 'react-i18next';
import { ArrowLeft, BookA } from 'lucide-react';
import { toast } from 'sonner';
import type { WritingMode } from '@clp/shared';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/misc';
import { EmptyState, Pagination } from '@/components/common/states';
import { AudioButton } from '@/components/chinese/AudioButton';
import { StrokeOrderPlayer } from '@/components/chinese/StrokeOrderPlayer';
import { WritingPad } from '@/components/chinese/WritingPad';
import { useSaveWritingAttempt, useWritingHistory } from '@/features/skills-api';
import { isHanzi } from '@/lib/chinese';
import { formatWhen } from '@/lib/interval';
import { cn } from '@/lib/utils';
import { useUi } from '@/stores/ui';
import { scoreTone, WRITING_MODES } from './WritingPage';

export function CharacterPage() {
  const { t } = useTranslation();
  const lang = useUi((s) => s.language);
  const { char: raw = '' } = useParams();
  const char = [...decodeURIComponent(raw)].find(isHanzi);
  const [mode, setMode] = useState<WritingMode>('trace');
  const [run, setRun] = useState(0);
  const [page, setPage] = useState(1);
  const history = useWritingHistory(char, page);
  const save = useSaveWritingAttempt();

  if (!char) {
    return <EmptyState icon={BookA} title={t('writing.notAChar')} action={<Button asChild variant="outline"><Link to="/writing">{t('writing.back')}</Link></Button>} />;
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-2">
        <Button asChild variant="ghost" size="sm">
          <Link to="/writing">
            <ArrowLeft /> {t('writing.title')}
          </Link>
        </Button>
      </div>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
        <Card>
          <CardContent className="flex flex-col items-center gap-4 p-6">
            <div className="flex items-center gap-3">
              <span lang="zh" className="text-6xl">
                {char}
              </span>
              <AudioButton text={char} audioUrl={null} />
            </div>
            <StrokeOrderPlayer char={char} size={200} autoplay />
            <Button asChild variant="link" size="sm">
              <Link to={`/dictionary?q=${encodeURIComponent(char)}`}>
                <BookA /> {t('writing.lookUp')}
              </Link>
            </Button>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>{t('writing.practiceTitle')}</CardTitle>
            <div className="flex flex-wrap gap-1 pt-2" role="tablist">
              {WRITING_MODES.filter((m) => m !== 'dictation').map((m) => (
                <Button key={m} role="tab" aria-selected={mode === m} size="sm" variant={mode === m ? 'default' : 'outline'} onClick={() => setMode(m)}>
                  {t(`writing.mode.${m}`)}
                </Button>
              ))}
            </div>
            <p className="text-xs text-muted-foreground">{t(`writing.modeHint.${mode}`)}</p>
          </CardHeader>
          <CardContent className="flex flex-col items-center gap-3">
            <WritingPad
              key={`${mode}-${run}`}
              char={char}
              mode={mode}
              onDone={(r) =>
                save.mutate(
                  { char, mode, mistakesPerStroke: r.mistakesPerStroke, durationMs: r.durationMs },
                  { onError: () => toast.error(t('writing.saveFailed')) },
                )
              }
            />
            <Button variant="outline" size="sm" onClick={() => setRun((r) => r + 1)}>
              {t('writing.again')}
            </Button>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>{t('writing.historyTitle')}</CardTitle>
        </CardHeader>
        <CardContent>
          {history.isLoading ? (
            <Skeleton className="h-24" />
          ) : history.data && history.data.items.length ? (
            <>
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead className="text-left text-muted-foreground">
                    <tr>
                      <th className="py-2 font-medium">{t('writing.col.time')}</th>
                      <th className="py-2 font-medium">{t('writing.col.mode')}</th>
                      <th className="py-2 font-medium">{t('writing.col.misses')}</th>
                      <th className="py-2 text-right font-medium">{t('writing.col.score')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {history.data.items.map((a) => (
                      <tr key={a.id} className="border-t">
                        <td className="py-2">{formatWhen(a.createdAt, lang)}</td>
                        <td className="py-2">{t(`writing.mode.${a.mode}`)}</td>
                        <td className="py-2 tabular-nums">{t('writing.missesOf', { mistakes: a.mistakes, strokes: a.strokeCount })}</td>
                        <td className={cn('py-2 text-right font-medium tabular-nums', scoreTone(a.score))}>{a.score}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <Pagination page={page} pageSize={10} total={history.data.total} onPage={setPage} />
            </>
          ) : (
            <p className="text-sm text-muted-foreground">{t('writing.noHistory')}</p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
