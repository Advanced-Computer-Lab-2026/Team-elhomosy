import { useEffect, useRef } from 'react';

/**
 * Page events after a proposal (phase 4), sent by the panel when the reply arrives (backend llmClient `events`):
 *   assistant:refresh  a confirm-by-yes SAVED: pages refetch and show the saved data (which clears the suggestions)
 *   assistant:reset    cancelled, or the confirm was refused: pages drop the assistant's filled values (back to saved)
 */
export const ASSISTANT_EVENTS = Object.freeze({ refresh: 'assistant:refresh', reset: 'assistant:reset' });

export function dispatchAssistantEvent(name) {
  const type = ASSISTANT_EVENTS[name];
  if (type && typeof window !== 'undefined') window.dispatchEvent(new Event(type));
}

/** A page listens: useAssistEvents({ onRefresh: () => load(), onReset: () => dropSuggestions() }). */
export default function useAssistEvents({ onRefresh, onReset } = {}) {
  const latest = useRef({ onRefresh, onReset });
  latest.current = { onRefresh, onReset };
  useEffect(() => {
    const refresh = () => latest.current.onRefresh?.();
    const reset = () => latest.current.onReset?.();
    window.addEventListener(ASSISTANT_EVENTS.refresh, refresh);
    window.addEventListener(ASSISTANT_EVENTS.reset, reset);
    return () => {
      window.removeEventListener(ASSISTANT_EVENTS.refresh, refresh);
      window.removeEventListener(ASSISTANT_EVENTS.reset, reset);
    };
  }, []);
}
