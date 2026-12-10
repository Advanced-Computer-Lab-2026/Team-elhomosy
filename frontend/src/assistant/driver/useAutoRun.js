import { useEffect, useRef } from 'react';
import { asksToSee } from './intents';
import { isDirty } from './registry';
import { usePlay } from './DriverProvider';

/**
 * Runs ONLY the reply's auto open action (auto: true, which only the open_page tool can give: the backend strips it from
 * every other tool) by itself, and only when the user's OWN message just before it asked to see something (asksToSee)
 * and no page has unsaved changes (useAssistDirty). Every other action stays a button. Each reply runs at most once.
 * autoActionFor is the pure rule (the action to play for the latest reply, or null; `dirty` = a page has unsaved changes).
 */
// eslint-disable-next-line react-refresh/only-export-components
export function autoActionFor(messages, dirty) {
  const last = messages.at(-1);
  const asked = messages.at(-2);
  if (!last || last.role !== 'assistant' || !asked || asked.role !== 'user' || !asksToSee(asked.content)) return null;
  const open = (last.actions ?? []).find((a) => a.type === 'open' && a.auto === true);
  return open && !dirty ? open : null;
}

export default function useAutoRun(messages) {
  const play = usePlay();
  const handled = useRef(new Set());
  useEffect(() => {
    const last = messages.at(-1);
    if (!last || last.role !== 'assistant' || handled.current.has(last.id)) return;
    handled.current.add(last.id);
    const open = autoActionFor(messages, isDirty());
    if (open) play(open);
  }, [messages, play]);
}
