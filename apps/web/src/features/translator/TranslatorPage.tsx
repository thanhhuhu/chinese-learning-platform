import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router';
import { useTranslation } from 'react-i18next';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { toast } from 'sonner';
import { ArrowLeftRight, BarChart3, Copy, Languages, Loader2, RotateCcw, Volume2, X } from 'lucide-react';
import { TRANSLATE_MAX_CHARS, type TranslateLang, type TranslateResult, type TranslateStatus } from '@clp/shared';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Badge, Skeleton } from '@/components/ui/misc';
import { EmptyState, PageHeader } from '@/components/common/states';
import { useChineseVoiceAvailable } from '@/components/chinese/AudioButton';
import { api, ApiRequestError } from '@/lib/api';
import { speak } from '@/lib/speech';
import { useDebounce } from '@/hooks/useDebounce';
import { useUi } from '@/stores/ui';
import { cn } from '@/lib/utils';

type Source = TranslateLang | 'auto';

/** Wait after the last keystroke before translating. */
const DEBOUNCE_MS = 500;
const PREFS_KEY = 'clp-translator';

function loadPrefs(): { source: Source; pinyin: boolean } {
  try {
    const p = JSON.parse(localStorage.getItem(PREFS_KEY) ?? '{}');
    return { source: ['vi', 'zh', 'auto'].includes(p.source) ? p.source : 'auto', pinyin: p.pinyin !== false };
  } catch {
    return { source: 'auto', pinyin: true };
  }
}

export function useTranslateStatus() {
  return useQuery({ queryKey: ['translate', 'status'], queryFn: () => api<TranslateStatus>('/translate/status'), staleTime: 60_000 });
}

const ERROR_CODES = ['translate_daily_limit', 'translate_unavailable', 'translate_not_configured', 'ai_busy', 'ai_refused', 'ai_unavailable'];

function Segmented<T extends string>({ value, options, onChange, label }: { value: T; options: { value: T; label: string }[]; onChange: (v: T) => void; label: string }) {
  return (
    <div role="radiogroup" aria-label={label} className="inline-flex rounded-lg bg-muted p-0.5">
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="radio"
          aria-checked={value === o.value}
          onClick={() => onChange(o.value)}
          className={cn(
            'rounded-md px-2 py-1.5 text-xs font-medium whitespace-nowrap transition-colors sm:px-3 sm:text-sm',
            value === o.value ? 'bg-background text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground',
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function TranslatorPage() {
  const { t } = useTranslation();
  const status = useTranslateStatus();
  const uiScript = useUi((s) => s.script);
  const ttsOk = useChineseVoiceAvailable();
  const [prefs] = useState(loadPrefs);
  const [source, setSource] = useState<Source>(prefs.source);
  const [showPinyin, setShowPinyin] = useState(prefs.pinyin);
  const [script, setScript] = useState<'simplified' | 'traditional'>(uiScript);
  const [text, setText] = useState('');
  const inputRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    localStorage.setItem(PREFS_KEY, JSON.stringify({ source, pinyin: showPinyin }));
  }, [source, showPinyin]);

  // The box grows with its text, like a page rather than a scroll pane.
  useEffect(() => {
    const el = inputRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.max(el.scrollHeight, 160)}px`;
  }, [text]);

  const debounced = useDebounce(text.trim(), DEBOUNCE_MS);
  const tooLong = text.trim().length > TRANSLATE_MAX_CHARS;
  const enabled = !!status.data?.enabled && !!debounced && !tooLong;
  const result = useQuery({
    queryKey: ['translate', source, debounced],
    queryFn: ({ signal }) => api<TranslateResult>('/translate', { method: 'POST', json: { text: debounced, from: source }, signal }),
    enabled,
    staleTime: Infinity,
    gcTime: 10 * 60_000,
    retry: false,
    placeholderData: keepPreviousData,
  });

  const hasText = !!text.trim();
  const data = hasText ? result.data : undefined;
  const pending = hasText && !tooLong && (text.trim() !== debounced || result.isFetching);
  const from: TranslateLang = data?.from ?? (source === 'auto' ? 'vi' : source);
  const to: TranslateLang = from === 'vi' ? 'zh' : 'vi';
  const output = data ? (data.to === 'zh' ? (script === 'traditional' ? data.traditional : data.simplified) ?? data.text : data.text) : '';
  const outputLang = data?.to === 'zh' ? (script === 'traditional' ? 'zh-Hant' : 'zh-Hans') : 'vi';

  const swap = () => {
    setSource(to);
    if (output) setText(data?.to === 'zh' ? data.simplified ?? output : output);
    inputRef.current?.focus();
  };

  const copy = () => {
    void navigator.clipboard?.writeText(output);
    toast.success(t('translator.copied'));
  };

  const errorText = (() => {
    if (!result.error || !hasText) return null;
    const code = result.error instanceof ApiRequestError ? result.error.code : '';
    return ERROR_CODES.includes(code) ? t(`translator.errors.${code}`) : t('translator.errors.generic');
  })();

  const langOptions = [
    { value: 'auto' as const, label: source === 'auto' && data ? t('translator.detected', { lang: t(`translator.lang.${data.from}`) }) : t('translator.auto') },
    { value: 'vi' as const, label: t('translator.lang.vi') },
    { value: 'zh' as const, label: t('translator.lang.zh') },
  ];

  return (
    <div className="mx-auto max-w-6xl">
      <PageHeader title={t('translator.title')} description={t('translator.subtitle')} />

      {status.isLoading ? (
        <Skeleton className="h-72" />
      ) : !status.data?.enabled ? (
        <Card className="mb-4">
          <EmptyState icon={Languages} title={t('translator.notConfigured')} body={t('translator.notConfiguredBody')} />
        </Card>
      ) : null}

      <Card className="overflow-hidden">
        {/* Language bar */}
        <div className="flex flex-wrap items-center gap-2 border-b p-2">
          <div className="max-w-full overflow-x-auto">
            <Segmented label={t('translator.auto')} value={source} options={langOptions} onChange={setSource} />
          </div>
          <Button variant="ghost" size="icon" onClick={swap} aria-label={t('translator.swap')} title={t('translator.swap')}>
            <ArrowLeftRight />
          </Button>
          <div className="flex flex-wrap items-center gap-2 md:ml-auto">
            <span className="rounded-md bg-primary/10 px-3 py-1.5 text-sm font-medium text-primary">{t(`translator.lang.${to}`)}</span>
            {to === 'zh' && (
              <Segmented
                label={t('translator.simplified')}
                value={script}
                onChange={setScript}
                options={[
                  { value: 'simplified', label: t('translator.simplified') },
                  { value: 'traditional', label: t('translator.traditional') },
                ]}
              />
            )}
            <Button variant={showPinyin ? 'secondary' : 'ghost'} size="sm" aria-pressed={showPinyin} onClick={() => setShowPinyin((v) => !v)}>
              {t('translator.pinyin')}
            </Button>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2">
          {/* Source */}
          <div className="relative flex flex-col border-b md:border-r md:border-b-0">
            <textarea
              ref={inputRef}
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder={t('translator.placeholder')}
              lang={from === 'zh' ? 'zh' : 'vi'}
              autoFocus
              spellCheck={false}
              className="min-h-40 w-full resize-none bg-transparent p-4 pr-12 text-xl leading-relaxed outline-none placeholder:text-muted-foreground"
              aria-label={t('translator.placeholder')}
            />
            {hasText && (
              <Button variant="ghost" size="icon" className="absolute top-2 right-2" onClick={() => { setText(''); inputRef.current?.focus(); }} aria-label={t('translator.clear')} title={t('translator.clear')}>
                <X />
              </Button>
            )}
            {showPinyin && data?.sourcePinyin && <p className="px-4 pb-2 text-sm text-muted-foreground">{data.sourcePinyin}</p>}
            <div className="mt-auto flex items-center justify-between gap-2 px-3 pb-2 text-xs text-muted-foreground">
              <div>
                {from === 'zh' && ttsOk && hasText && (
                  <Button variant="ghost" size="sm" onClick={() => void speak(text, { lang: 'zh-CN' })}>
                    <Volume2 /> {t('translator.listen')}
                  </Button>
                )}
              </div>
              <span className={cn(tooLong && 'font-medium text-destructive')}>{t('translator.chars', { count: text.trim().length, max: TRANSLATE_MAX_CHARS })}</span>
            </div>
          </div>

          {/* Result */}
          <div className="flex min-h-48 flex-col bg-muted/30" aria-live="polite">
            <div className="flex-1 p-4">
              {tooLong ? (
                <p className="text-sm text-destructive">{t('translator.tooLong', { max: TRANSLATE_MAX_CHARS })}</p>
              ) : errorText ? (
                <div className="space-y-2">
                  <p className="text-sm text-destructive">{errorText}</p>
                  <Button variant="outline" size="sm" onClick={() => void result.refetch()}>
                    <RotateCcw /> {t('translator.retry')}
                  </Button>
                </div>
              ) : output ? (
                <div className={cn('space-y-2 transition-opacity', pending && 'opacity-60')}>
                  <p lang={outputLang} className="text-xl leading-relaxed whitespace-pre-wrap">{output}</p>
                  {showPinyin && data?.pinyin && <p className="text-sm whitespace-pre-wrap text-muted-foreground">{data.pinyin}</p>}
                </div>
              ) : (
                <p className="text-xl text-muted-foreground">{pending ? t('translator.translating') : t('translator.resultPlaceholder')}</p>
              )}
            </div>
            <div className="flex items-center justify-between gap-2 px-3 pb-2">
              <div className="flex items-center gap-2 text-xs text-muted-foreground">
                {pending && <Loader2 className="size-3.5 animate-spin" aria-label={t('translator.translating')} />}
                {data && (
                  <Badge variant="outline" title={t('translator.machineHint')}>
                    {t('translator.machine', { engine: t(`translator.engine.${data.engine}`) })}
                  </Badge>
                )}
              </div>
              {output && !errorText && (
                <div className="flex items-center gap-1">
                  {data?.to === 'zh' && ttsOk && (
                    <Button variant="ghost" size="sm" onClick={() => void speak(output, { lang: script === 'traditional' ? 'zh-TW' : 'zh-CN' })}>
                      <Volume2 /> {t('translator.listen')}
                    </Button>
                  )}
                  <Button variant="ghost" size="sm" onClick={copy}>
                    <Copy /> {t('translator.copy')}
                  </Button>
                </div>
              )}
            </div>
          </div>
        </div>
      </Card>

      <p className="mt-3 text-xs text-muted-foreground">{t('translator.machineHint')}</p>
      <p className="mt-6 flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
        <BarChart3 className="size-4" />
        {t('translator.statsMoved')}
        <Link to="/statistics" className="font-medium text-primary hover:underline">
          {t('translator.openStats')}
        </Link>
      </p>
    </div>
  );
}
