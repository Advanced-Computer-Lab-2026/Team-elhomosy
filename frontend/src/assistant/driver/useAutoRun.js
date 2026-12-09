import { useEffect, useRef } from 'react';
import { asksToSee } from './intents';
import { isDirty } from './registry';
import { usePlay } from './DriverProvider';

/**
 * Runs a reply's FIRST open action by itself, but only when the user's OWN message just before it asked to see something
 * (asksToSee) and no page has unsaved changes (useAssistDirty). Otherwise the action stays a button. Each reply runs at
 * most once; prefill actions never run by themselves.
 */
export default function useAutoRun(messages) {
  const play = usePlay();
  const handled = useRef(new Set());
  useEffect(() => {
    const last = messages.at(-1);
    if (!last || last.role !== 'assistant' || handled.current.has(last.id)) return;
    handled.current.add(last.id);
    const asked = messages.at(-2);
    if (!asked || asked.role !== 'user' || !asksToSee(asked.content)) return;
    const open = (last.actions ?? []).find((a) => a.type === 'open');
    if (!open || isDirty()) return;
    play(open);
  }, [messages, play]);
}
