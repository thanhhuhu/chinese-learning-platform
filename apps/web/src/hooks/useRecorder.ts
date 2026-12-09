import { useCallback, useEffect, useRef, useState } from 'react';

export type RecorderState = 'idle' | 'recording' | 'denied' | 'unsupported';

export function recordingSupported() {
  return typeof window !== 'undefined' && typeof MediaRecorder !== 'undefined' && !!navigator.mediaDevices?.getUserMedia;
}

/**
 * Records from the microphone with MediaRecorder. The recording stays in the
 * browser (an object URL); nothing is uploaded.
 */
export function useRecorder(maxSeconds = 15) {
  const [state, setState] = useState<RecorderState>(() => (recordingSupported() ? 'idle' : 'unsupported'));
  const [url, setUrl] = useState<string | null>(null);
  const recorder = useRef<MediaRecorder | null>(null);
  const timer = useRef<number | undefined>(undefined);

  const stop = useCallback(() => {
    window.clearTimeout(timer.current);
    if (recorder.current && recorder.current.state !== 'inactive') recorder.current.stop();
  }, []);

  const start = useCallback(async () => {
    if (!recordingSupported()) return setState('unsupported');
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const chunks: Blob[] = [];
      const rec = new MediaRecorder(stream);
      rec.ondataavailable = (e) => {
        if (e.data.size) chunks.push(e.data);
      };
      rec.onstop = () => {
        stream.getTracks().forEach((tr) => tr.stop());
        const blob = new Blob(chunks, { type: rec.mimeType || 'audio/webm' });
        setUrl((old) => {
          if (old) URL.revokeObjectURL(old);
          return URL.createObjectURL(blob);
        });
        setState('idle');
      };
      recorder.current = rec;
      rec.start();
      setState('recording');
      timer.current = window.setTimeout(stop, maxSeconds * 1000);
    } catch {
      setState('denied');
    }
  }, [maxSeconds, stop]);

  const clear = useCallback(() => {
    setUrl((old) => {
      if (old) URL.revokeObjectURL(old);
      return null;
    });
  }, []);

  useEffect(
    () => () => {
      window.clearTimeout(timer.current);
      if (recorder.current && recorder.current.state !== 'inactive') recorder.current.stop();
    },
    [],
  );

  return { state, url, start, stop, clear };
}

// --------------------------------------------------------------------------
// Speech recognition (Chrome, Edge, Safari). Used only as a rough check of
// what the browser heard; it is not a pronunciation score.
// --------------------------------------------------------------------------

interface RecognitionLike {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
}

function recognitionCtor(): (new () => RecognitionLike) | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as { SpeechRecognition?: new () => RecognitionLike; webkitSpeechRecognition?: new () => RecognitionLike };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

export function recognitionSupported() {
  return !!recognitionCtor();
}

/** Listens once and resolves with what the browser heard (empty when nothing). */
export function recogniseOnce(lang: string, timeoutMs = 8000): Promise<{ text: string; error?: string }> {
  return new Promise((resolve) => {
    const Ctor = recognitionCtor();
    if (!Ctor) return resolve({ text: '', error: 'unsupported' });
    const rec = new Ctor();
    rec.lang = lang;
    rec.interimResults = false;
    rec.maxAlternatives = 1;
    let text = '';
    let error: string | undefined;
    const timer = window.setTimeout(() => rec.stop(), timeoutMs);
    rec.onresult = (e) => {
      text = Array.from(e.results)
        .map((r) => r[0]?.transcript ?? '')
        .join('');
    };
    rec.onerror = (e) => {
      error = e.error;
    };
    rec.onend = () => {
      window.clearTimeout(timer);
      resolve({ text, error });
    };
    try {
      rec.start();
    } catch {
      window.clearTimeout(timer);
      resolve({ text: '', error: 'start_failed' });
    }
  });
}
