/**
 * Browser text-to-speech (Web Speech API) for Chinese. Quality depends on the
 * voices installed on the device; callers check `hasChineseVoice()` and say
 * so when there is none.
 */
export type SpeechLang = 'zh-CN' | 'zh-TW';

export function speechSupported(): boolean {
  return typeof window !== 'undefined' && 'speechSynthesis' in window && typeof SpeechSynthesisUtterance !== 'undefined';
}

export function pickVoice(lang: string): SpeechSynthesisVoice | undefined {
  if (!speechSupported()) return undefined;
  const voices = window.speechSynthesis.getVoices();
  return voices.find((v) => v.lang.replace('_', '-').toLowerCase() === lang.toLowerCase()) ?? voices.find((v) => v.lang.toLowerCase().startsWith('zh'));
}

export function hasChineseVoice(): boolean {
  return !!pickVoice('zh-CN');
}

/** Speaks the text; resolves when speech ends (or fails, or is cancelled). */
export function speak(text: string, opts: { lang?: SpeechLang; rate?: number } = {}): Promise<void> {
  return new Promise((resolve) => {
    if (!speechSupported() || !text.trim()) return resolve();
    const lang = opts.lang ?? 'zh-CN';
    const u = new SpeechSynthesisUtterance(text);
    u.lang = lang;
    u.rate = opts.rate ?? 1;
    const v = pickVoice(lang);
    try {
      if (v) u.voice = v;
    } catch {
      /* keep the default voice for the language */
    }
    u.onend = () => resolve();
    u.onerror = () => resolve();
    try {
      window.speechSynthesis.cancel();
      window.speechSynthesis.speak(u);
    } catch {
      resolve();
    }
  });
}

export function stopSpeaking() {
  if (speechSupported()) window.speechSynthesis.cancel();
}

/** Plays an audio file at a speed; resolves when it ends. */
export function playUrl(url: string, rate = 1): Promise<void> {
  return new Promise((resolve) => {
    const a = new Audio(url);
    a.playbackRate = rate;
    a.onended = () => resolve();
    a.onerror = () => resolve();
    void a.play().catch(() => resolve());
  });
}
