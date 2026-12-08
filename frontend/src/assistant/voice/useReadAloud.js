import { useEffect, useRef } from 'react';

/**
 * Optional read aloud (off by default): each NEW assistant reply's text (not its cards) is spoken with the browser's
 * speechSynthesis, markdown stripped. An Arabic voice is used for Arabic text when the browser has one.
 * It stops when the panel closes (unmount), when a new message is sent (sending), or when the toggle is turned off.
 */

const ARABIC = /[؀-ۿ]/;

export const canReadAloud = () => typeof window !== 'undefined' && 'speechSynthesis' in window && typeof window.SpeechSynthesisUtterance === 'function';

/** Pure: the reply's markdown -> plain text to speak. */
export function stripMarkdown(md) {
  return String(md ?? '')
    .replace(/\[([^\]]+)\]\((?:[^()\s]|\([^()\s]*\))+\)/g, '$1') // [label](/path) -> label
    .replace(/(\*\*|__)(.+?)\1/g, '$2')
    .replace(/(^|[^*\w])[*_]([^*_\n]+)[*_](?=[^*\w]|$)/g, '$1$2')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/^[ \t]*(?:[-*•]|\d+[.)])[ \t]+/gm, '') // list markers (spaces only, so a blank line before stays a pause)
    .replace(/\n{2,}/g, '. ')
    .replace(/\s+/g, ' ')
    .trim();
}

export default function useReadAloud({ enabled, messages, sending }) {
  const lastSpoken = useRef(null);
  const started = useRef(false);

  // never read the replies that were already there when it was turned on
  useEffect(() => {
    if (enabled && !started.current) {
      lastSpoken.current = messages.filter((m) => m.role === 'assistant').at(-1)?.id ?? null;
      started.current = true;
    }
    if (!enabled) {
      started.current = false;
      if (canReadAloud()) window.speechSynthesis.cancel();
    }
  }, [enabled, messages]);

  useEffect(() => {
    if (!enabled || !canReadAloud()) return;
    const last = messages.filter((m) => m.role === 'assistant').at(-1);
    if (!last || last.id === lastSpoken.current) return;
    lastSpoken.current = last.id;
    const text = stripMarkdown(last.content);
    if (!text) return;
    const u = new window.SpeechSynthesisUtterance(text);
    if (ARABIC.test(text)) {
      const voice = window.speechSynthesis.getVoices().find((v) => /^ar/i.test(v.lang));
      u.lang = voice?.lang ?? 'ar-EG';
      if (voice) u.voice = voice;
    }
    window.speechSynthesis.cancel();
    window.speechSynthesis.speak(u);
  }, [enabled, messages]);

  // a new message is on its way: stop reading the previous reply
  useEffect(() => {
    if (sending && canReadAloud()) window.speechSynthesis.cancel();
  }, [sending]);

  // the panel closed
  useEffect(() => () => canReadAloud() && window.speechSynthesis.cancel(), []);
}
