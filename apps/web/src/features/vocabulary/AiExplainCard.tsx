import { Link } from 'react-router';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { Bot, Loader2, Plus, Sparkles } from 'lucide-react';
import type { Vocabulary } from '@clp/shared';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { useAiStatus, useExplainWord } from '@/features/assist/api';
import { aiErrorMessage } from '@/features/assist/errors';
import { AiLabel, tutorPrompt } from '@/features/tutor/TutorPage';
import { useUpdateVocabulary } from './api';

/**
 * AI suggestions for a saved word: Vietnamese meanings, Sino-Vietnamese
 * reading, usage and examples. Nothing is saved unless the learner adds it,
 * and what is added keeps the source "ai" (shown as "AI, unverified").
 */
export function AiExplainCard({ word }: { word: Vocabulary }) {
  const { t } = useTranslation();
  const status = useAiStatus();
  const explain = useExplainWord();
  const update = useUpdateVocabulary(word.id);
  if (!status.data?.enabled) return null;

  const defs = word.definitions.map((d) => ({ lang: d.lang, text: d.text, source: d.source }));
  const examples = word.examples.map((e) => ({
    chinese: e.chinese, pinyin: e.pinyin ?? undefined, translationVi: e.translationVi ?? undefined, translationEn: e.translationEn ?? undefined, source: e.source,
  }));
  const hasDef = (text: string) => word.definitions.some((d) => d.lang === 'vi' && d.text === text);
  const hasEx = (zh: string) => word.examples.some((e) => e.chinese === zh);
  const done = () => toast.success(t('aiExplain.added'));

  const run = () =>
    explain.mutate(
      { word: word.simplified, pinyin: word.pinyin, meanings: word.definitions.filter((d) => d.lang === 'en').map((d) => d.text).slice(0, 6) },
      { onError: (e) => toast.error(aiErrorMessage(t, e)) },
    );

  const r = explain.data;
  return (
    <Card>
      <CardHeader className="space-y-1">
        <CardTitle className="flex flex-wrap items-center gap-2">
          <Sparkles className="size-4 text-warning" />
          {t('aiExplain.title')}
          {r && <AiLabel />}
        </CardTitle>
        <CardDescription>{t('ai.disclaimer')}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4 text-sm">
        {!r && (
          <Button variant="outline" onClick={run} disabled={explain.isPending}>
            {explain.isPending ? <Loader2 className="animate-spin" /> : <Sparkles />}
            {explain.isPending ? t('aiExplain.loading') : t('aiExplain.button')}
          </Button>
        )}
        {r && (
          <>
            <section className="space-y-1.5">
              <h3 className="text-xs font-medium uppercase tracking-wide text-muted-foreground">{t('aiExplain.meanings')}</h3>
              <ul className="space-y-1">
                {r.meaningsVi.map((m) => (
                  <li key={m} className="flex items-center gap-2">
                    <span className="flex-1">{m}</span>
                    <Button
                      variant="ghost"
                      size="sm"
                      className="h-7"
                      disabled={hasDef(m) || update.isPending}
                      onClick={() => update.mutate({ definitions: [...defs, { lang: 'vi', text: m, source: 'ai' }] }, { onSuccess: done })}
                    >
                      <Plus className="size-3" />
                      {t('aiExplain.addMeaning')}
                    </Button>
                  </li>
                ))}
              </ul>
            </section>
            {r.hanViet && (
              <p>
                <span className="text-muted-foreground">{t('aiExplain.hanViet')}: </span>
                <span className="font-medium uppercase">{r.hanViet}</span>
              </p>
            )}
            <section className="space-y-1">
              <h3 className="text-xs font-medium uppercase tracking-wide text-muted-foreground">{t('aiExplain.usage')}</h3>
              <p>{r.usageVi}</p>
            </section>
            <section className="space-y-2">
              <h3 className="text-xs font-medium uppercase tracking-wide text-muted-foreground">{t('aiExplain.examples')}</h3>
              <ul className="space-y-2">
                {r.examples.map((e) => (
                  <li key={e.chinese} className="flex items-start gap-2">
                    <div className="flex-1">
                      <p lang="zh-Hans" className="text-base">{e.chinese}</p>
                      <p className="text-muted-foreground">{e.pinyin}</p>
                      <p>{e.vi}</p>
                    </div>
                    <Button
                      variant="ghost"
                      size="sm"
                      className="h-7"
                      disabled={hasEx(e.chinese) || update.isPending || examples.length >= 20}
                      onClick={() => update.mutate({ examples: [...examples, { chinese: e.chinese, pinyin: e.pinyin, translationVi: e.vi, source: 'ai' }] }, { onSuccess: done })}
                    >
                      <Plus className="size-3" />
                      {t('aiExplain.addExample')}
                    </Button>
                  </li>
                ))}
              </ul>
            </section>
            <Button variant="link" asChild className="h-auto p-0">
              <Link to={`/tutor?q=${encodeURIComponent(tutorPrompt(t, 'explainWord', word.simplified))}`}>
                <Bot />
                {t('aiExplain.askTutor')}
              </Link>
            </Button>
          </>
        )}
      </CardContent>
    </Card>
  );
}
