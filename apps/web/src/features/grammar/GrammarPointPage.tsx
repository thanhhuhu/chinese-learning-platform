import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { useTranslation } from 'react-i18next';
import { ArrowLeft, Bookmark, CheckCircle2, Dumbbell, GraduationCap, Volume2, XCircle } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge, Skeleton, Switch } from '@/components/ui/misc';
import { ErrorState } from '@/components/common/states';
import { PinyinText } from '@/components/chinese/HanziText';
import { useGrammarPoint, useSetGrammarStatus, useStartExercise } from '@/features/content-api';
import { speak } from '@/lib/speech';
import { cn } from '@/lib/utils';
import { useUi } from '@/stores/ui';
import { grammarTitle } from './GrammarPage';

export function GrammarPointPage() {
  const { t } = useTranslation();
  const { slug } = useParams();
  const navigate = useNavigate();
  const lang = useUi((s) => s.language);
  const script = useUi((s) => s.script);
  const point = useGrammarPoint(slug);
  const setStatus = useSetGrammarStatus(slug ?? '');
  const start = useStartExercise();
  const [pinyin, setPinyin] = useState(true);

  if (point.isError) return <ErrorState onRetry={() => void point.refetch()} />;
  if (point.isLoading || !point.data) return <Skeleton className="h-96" />;
  const g = point.data;
  const hanLang = script === 'traditional' ? 'zh-Hant' : 'zh-Hans';
  const speechLang = script === 'traditional' ? 'zh-TW' : 'zh-CN';

  const mark = (body: { status?: 'learning' | 'known' | null; bookmarked?: boolean }) =>
    setStatus.mutate(body, { onError: (e) => toast.error(e.message) });
  const practise = () =>
    start.mutate(
      { source: 'grammar', sourceRef: g.slug, count: Math.max(4, Math.min(12, g.exerciseCount)) },
      { onSuccess: (s) => navigate(`/exercises/session/${s.id}`), onError: (e) => toast.error(e.message) },
    );

  return (
    <div className="mx-auto max-w-4xl">
      <Button variant="ghost" size="sm" asChild className="-ml-2 mb-2">
        <Link to="/grammar">
          <ArrowLeft /> {t('grammar.title')}
        </Link>
      </Button>

      <div className="mb-6 flex flex-col gap-4 md:flex-row md:items-start md:justify-between">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            {g.hskLevel && <Badge variant="outline">HSK {g.hskLevel}</Badge>}
            {g.kind === 'comparison' && <Badge>{t('grammar.comparison')}</Badge>}
          </div>
          <h1 lang="zh" className="text-3xl font-semibold">
            {g.titleZh}
          </h1>
          <p className="text-lg text-muted-foreground">{grammarTitle(g, lang)}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button
            variant={g.status === 'learning' ? 'secondary' : 'outline'}
            size="sm"
            aria-pressed={g.status === 'learning'}
            onClick={() => mark({ status: g.status === 'learning' ? null : 'learning' })}
          >
            <GraduationCap /> {t('grammar.status.learning')}
          </Button>
          <Button
            variant={g.status === 'known' ? 'secondary' : 'outline'}
            size="sm"
            aria-pressed={g.status === 'known'}
            onClick={() => mark({ status: g.status === 'known' ? null : 'known' })}
          >
            <CheckCircle2 className={cn(g.status === 'known' && 'text-success')} /> {t('grammar.status.known')}
          </Button>
          <Button variant="outline" size="icon-sm" aria-pressed={g.bookmarked} aria-label={t('grammar.bookmark')} onClick={() => mark({ bookmarked: !g.bookmarked })}>
            <Bookmark className={cn(g.bookmarked && 'fill-primary text-primary')} />
          </Button>
        </div>
      </div>

      <div className="space-y-6">
        <Card>
          <CardContent className="space-y-4 p-4 md:p-6">
            {g.structure && (
              <div>
                <p className="mb-1 text-xs font-medium tracking-wide text-muted-foreground uppercase">{t('grammar.structure')}</p>
                <p lang="zh" className="rounded-md border border-primary/30 bg-primary/5 px-4 py-3 text-lg font-medium">
                  {g.structure}
                </p>
              </div>
            )}
            <p className="text-base leading-relaxed">{lang === 'en' ? g.summaryEn : g.summaryVi}</p>
            {g.sections.map((s, i) => (
              <div key={i} className="space-y-1">
                <h2 className="font-semibold">{lang === 'en' ? s.headingEn : s.headingVi}</h2>
                <p className="leading-relaxed text-muted-foreground">{lang === 'en' ? s.bodyEn : s.bodyVi}</p>
              </div>
            ))}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex-row items-center justify-between">
            <CardTitle>{t('grammar.examples')}</CardTitle>
            <label className="flex items-center gap-2 text-sm">
              <Switch checked={pinyin} onCheckedChange={setPinyin} /> {t('reading.showPinyin')}
            </label>
          </CardHeader>
          <CardContent>
            <ul className="divide-y">
              {g.examples.map((ex, i) => (
                <li key={i} className="flex items-start gap-3 py-3">
                  <button
                    type="button"
                    className="mt-1 inline-flex size-8 shrink-0 items-center justify-center rounded-full text-muted-foreground hover:bg-muted hover:text-foreground disabled:opacity-40"
                    onClick={() => void speak(script === 'traditional' ? ex.traditional : ex.simplified, { lang: speechLang, rate: 0.85 })}
                    aria-label={t('reading.playSentence')}
                    disabled={ex.wrong}
                  >
                    <Volume2 className="size-4" />
                  </button>
                  <div className="min-w-0 flex-1 space-y-0.5">
                    <p lang={hanLang} className={cn('text-xl', ex.wrong && 'text-destructive line-through decoration-2')}>
                      {ex.wrong && <XCircle className="mr-1 inline size-4 align-[-2px] no-underline" aria-label={t('grammar.wrong')} />}
                      {script === 'traditional' ? ex.traditional : ex.simplified}
                    </p>
                    {pinyin && !ex.wrong && <PinyinText pinyin={ex.pinyin} className="text-sm" />}
                    <p className={cn('text-sm', ex.wrong ? 'text-destructive' : 'text-muted-foreground')}>{lang === 'en' ? ex.en : ex.vi}</p>
                  </div>
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>

        {g.exerciseCount > 0 && (
          <Card className="flex flex-col items-start gap-3 p-4 md:flex-row md:items-center md:justify-between md:p-6">
            <div>
              <p className="font-semibold">{t('grammar.practiceTitle')}</p>
              <p className="text-sm text-muted-foreground">{t('grammar.practiceBody', { count: g.exerciseCount })}</p>
            </div>
            <Button onClick={practise} disabled={start.isPending}>
              <Dumbbell /> {t('grammar.practise')}
            </Button>
          </Card>
        )}

        {g.related.length > 0 && (
          <section>
            <h2 className="mb-3 font-semibold">{t('grammar.related')}</h2>
            <div className="grid gap-3 sm:grid-cols-2">
              {g.related.map((r) => (
                <Link key={r.slug} to={`/grammar/${r.slug}`} className="rounded-lg border p-3 transition-colors hover:border-primary/50">
                  <p lang="zh" className="font-medium">
                    {r.titleZh}
                  </p>
                  <p className="text-sm text-muted-foreground">{grammarTitle(r, lang)}</p>
                </Link>
              ))}
            </div>
          </section>
        )}
      </div>
    </div>
  );
}
