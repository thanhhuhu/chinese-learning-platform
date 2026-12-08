import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Snail, Volume2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Tooltip } from '@/components/ui/misc';
import { useUi } from '@/stores/ui';

function pickVoice(lang: string): SpeechSynthesisVoice | undefined {
  const voices = window.speechSynthesis.getVoices();
  return voices.find((v) => v.lang.replace('_', '-').toLowerCase() === lang.toLowerCase()) ?? voices.find((v) => v.lang.toLowerCase().startsWith('zh'));
}

function useChineseVoiceAvailable() {
  const [ok, setOk] = useState(() => typeof window !== 'undefined' && 'speechSynthesis' in window && !!pickVoice('zh-CN'));
  useEffect(() => {
    if (!('speechSynthesis' in window)) return;
    const update = () => setOk(!!pickVoice('zh-CN'));
    window.speechSynthesis.addEventListener('voiceschanged', update);
    update();
    return () => window.speechSynthesis.removeEventListener('voiceschanged', update);
  }, []);
  return ok;
}

/**
 * Plays an uploaded recording when there is one; otherwise uses the browser's
 * text-to-speech (quality depends on the device).
 */
export function useSpeech(text: string, audioUrl?: string | null) {
  const script = useUi((s) => s.script);
  const ttsOk = useChineseVoiceAvailable();
  const lang = script === 'traditional' ? 'zh-TW' : 'zh-CN';
  const play = (rate = 1) => {
    if (audioUrl) {
      const a = new Audio(audioUrl);
      a.playbackRate = rate;
      void a.play();
      return;
    }
    const u = new SpeechSynthesisUtterance(text);
    u.lang = lang;
    u.rate = rate;
    const v = pickVoice(lang);
    if (v) u.voice = v;
    window.speechSynthesis.cancel();
    window.speechSynthesis.speak(u);
  };
  return { play, available: !!audioUrl || ttsOk };
}

export function AudioButton({ text, audioUrl, slow = true }: { text: string; audioUrl?: string | null; slow?: boolean }) {
  const { t } = useTranslation();
  const { play, available } = useSpeech(text, audioUrl);

  if (!available) {
    return (
      <Tooltip content={t('audio.unsupported')} side="top">
        <span>
          <Button variant="ghost" size="icon-sm" disabled aria-label={t('audio.unsupported')}>
            <Volume2 />
          </Button>
        </span>
      </Tooltip>
    );
  }

  return (
    <span className="inline-flex">
      <Button variant="ghost" size="icon-sm" onClick={() => play(1)} aria-label={t('audio.play')} title={t('audio.play')}>
        <Volume2 />
      </Button>
      {slow && (
        <Button variant="ghost" size="icon-sm" onClick={() => play(0.6)} aria-label={t('audio.slow')} title={t('audio.slow')}>
          <Snail />
        </Button>
      )}
    </span>
  );
}
