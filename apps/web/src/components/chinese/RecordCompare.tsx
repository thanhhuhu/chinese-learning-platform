import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Ear, Mic, Play, Repeat, Square, Volume2 } from 'lucide-react';
import { diffHanzi } from '@clp/shared';
import { Button } from '@/components/ui/button';
import { recogniseOnce, recognitionSupported, useRecorder } from '@/hooks/useRecorder';
import { playUrl, speak, type SpeechLang } from '@/lib/speech';
import { cn } from '@/lib/utils';

/**
 * Listen to the model, record yourself, play both back to back. Optionally
 * shows what the browser's speech recognition heard, as a rough check only:
 * the app does not score pronunciation.
 */
export function RecordCompare({
  text,
  lang = 'zh-CN',
  audioUrl,
  rate = 1,
  compact,
  onRecorded,
}: {
  text: string;
  lang?: SpeechLang;
  audioUrl?: string | null;
  rate?: number;
  compact?: boolean;
  onRecorded?: (info: { heard: string | null }) => void;
}) {
  const { t } = useTranslation();
  const rec = useRecorder(20);
  const [heard, setHeard] = useState<string | null>(null);
  const [listening, setListening] = useState(false);
  const [recError, setRecError] = useState<string | null>(null);
  const prevUrl = useRef<string | null>(null);

  // Reset when the sentence changes
  useEffect(() => {
    rec.clear();
    setHeard(null);
    setRecError(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [text]);

  useEffect(() => {
    if (rec.url && rec.url !== prevUrl.current) {
      prevUrl.current = rec.url;
      onRecorded?.({ heard: null });
    }
  }, [rec.url, onRecorded]);

  const model = () => (audioUrl ? playUrl(audioUrl, rate) : speak(text, { lang, rate }));
  const compare = async () => {
    await model();
    if (rec.url) await playUrl(rec.url);
  };
  const check = async () => {
    setListening(true);
    setRecError(null);
    const r = await recogniseOnce(lang);
    setListening(false);
    if (r.error && !r.text) setRecError(r.error === 'not-allowed' ? t('pronunciation.micDenied') : t('pronunciation.notHeard'));
    setHeard(r.text);
    if (r.text) onRecorded?.({ heard: r.text });
  };

  const size = compact ? 'sm' : 'default';
  const diff = heard ? diffHanzi(heard, text) : null;
  const matched = diff ? diff.filter((d) => d.ok && /\p{Script=Han}/u.test(d.char)).length : 0;
  const total = diff ? diff.filter((d) => /\p{Script=Han}/u.test(d.char)).length : 0;

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        <Button variant="outline" size={size} onClick={() => void model()}>
          <Volume2 /> {t('pronunciation.model')}
        </Button>
        {rec.state === 'recording' ? (
          <Button variant="destructive" size={size} onClick={rec.stop}>
            <Square /> {t('pronunciation.stop')}
          </Button>
        ) : (
          <Button size={size} onClick={() => void rec.start()} disabled={rec.state === 'unsupported'}>
            <Mic /> {rec.url ? t('pronunciation.recordAgain') : t('pronunciation.record')}
          </Button>
        )}
        {rec.url && (
          <>
            <Button variant="outline" size={size} onClick={() => void playUrl(rec.url!)}>
              <Play /> {t('pronunciation.yours')}
            </Button>
            <Button variant="outline" size={size} onClick={() => void compare()}>
              <Repeat /> {t('pronunciation.compare')}
            </Button>
          </>
        )}
        {recognitionSupported() && (
          <Button variant="ghost" size={size} onClick={() => void check()} disabled={listening || rec.state === 'recording'}>
            <Ear /> {listening ? t('pronunciation.listening') : t('pronunciation.check')}
          </Button>
        )}
      </div>
      {rec.state === 'recording' && <p className="text-sm text-destructive">{t('pronunciation.recordingNow')}</p>}
      {rec.state === 'denied' && <p className="text-sm text-destructive">{t('pronunciation.micDenied')}</p>}
      {rec.state === 'unsupported' && <p className="text-sm text-muted-foreground">{t('pronunciation.noRecorder')}</p>}
      {recError && <p className="text-sm text-muted-foreground">{recError}</p>}
      {heard !== null && !recError && (
        <div className="rounded-md border bg-muted/40 p-3 text-sm">
          <p className="text-muted-foreground">{t('pronunciation.heard')}</p>
          <p lang="zh" className="text-lg">
            {heard || '—'}
          </p>
          {diff && total > 0 && (
            <>
              <p lang="zh" className="mt-1 text-lg tracking-wide">
                {diff.map((d, i) => (
                  <span key={i} className={cn(/\p{Script=Han}/u.test(d.char) && (d.ok ? 'text-success' : 'text-destructive underline decoration-dotted'))}>
                    {d.char}
                  </span>
                ))}
              </p>
              <p className="text-xs text-muted-foreground">{t('pronunciation.matched', { matched, total })}</p>
            </>
          )}
          <p className="mt-1 text-xs text-muted-foreground">{t('pronunciation.disclaimer')}</p>
        </div>
      )}
    </div>
  );
}
