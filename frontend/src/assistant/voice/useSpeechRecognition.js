import { useCallback, useEffect, useRef, useState } from 'react';

/**
 * Push-to-talk with the browser's own speech recognition (SpeechRecognition / webkitSpeechRecognition). No packages,
 * no keys. In Chrome the audio is processed by Google's speech service.
 *   const voice = useSpeechRecognition({ lang: 'en-US', onFinal: (text) => ... });
 *   voice.supported   false where the browser has no speech recognition (e.g. Firefox): show nothing
 *   voice.start() / voice.stop() (keeps the text) / voice.cancel() (drops it)
 *   voice.listening, voice.interim (the words so far), voice.error: null | 'blocked' | 'unavailable'
 * Stops after 2s of silence and after 30s at most. onFinal gets the whole transcript once, when it stops (not on cancel).
 */

const SILENCE_MS = 2000;
const MAX_MS = 30000;

const Recognition = () => (typeof window === 'undefined' ? null : window.SpeechRecognition || window.webkitSpeechRecognition || null);

export default function useSpeechRecognition({ lang = 'en-US', onFinal } = {}) {
  const [listening, setListening] = useState(false);
  const [interim, setInterim] = useState('');
  const [error, setError] = useState(null);
  const rec = useRef(null);
  const text = useRef('');
  const cancelled = useRef(false);
  const timers = useRef({ silence: null, max: null });
  const onFinalRef = useRef(onFinal);
  onFinalRef.current = onFinal;

  const clearTimers = () => {
    clearTimeout(timers.current.silence);
    clearTimeout(timers.current.max);
  };

  const stop = useCallback(() => {
    clearTimers();
    rec.current?.stop();
  }, []);

  const cancel = useCallback(() => {
    clearTimers();
    cancelled.current = true;
    rec.current?.abort();
  }, []);

  const start = useCallback(() => {
    const Ctor = Recognition();
    if (!Ctor || rec.current) return;
    const r = new Ctor();
    r.lang = lang;
    r.interimResults = true;
    r.continuous = true;
    r.maxAlternatives = 1;
    text.current = '';
    cancelled.current = false;
    setError(null);
    setInterim('');
    const armSilence = () => {
      clearTimeout(timers.current.silence);
      timers.current.silence = setTimeout(() => r.stop(), SILENCE_MS);
    };
    r.onresult = (e) => {
      let all = '';
      for (let i = 0; i < e.results.length; i += 1) all += e.results[i][0]?.transcript ?? '';
      text.current = all.trim();
      setInterim(text.current);
      armSilence();
    };
    r.onerror = (e) => {
      if (e.error === 'not-allowed' || e.error === 'service-not-allowed') setError('blocked');
      else if (e.error === 'network' || e.error === 'audio-capture') setError('unavailable');
      // 'no-speech' and 'aborted' just end quietly
    };
    r.onend = () => {
      clearTimers();
      rec.current = null;
      setListening(false);
      setInterim('');
      if (!cancelled.current && text.current) onFinalRef.current?.(text.current);
    };
    rec.current = r;
    try {
      r.start();
      setListening(true);
      armSilence();
      timers.current.max = setTimeout(() => r.stop(), MAX_MS);
    } catch {
      rec.current = null;
      setError('unavailable');
    }
  }, [lang]);

  // never leave the microphone on (panel closed, user changed)
  useEffect(
    () => () => {
      clearTimers();
      cancelled.current = true;
      rec.current?.abort();
    },
    []
  );

  return { supported: Boolean(Recognition()), listening, interim, error, start, stop, cancel, clearError: () => setError(null) };
}
