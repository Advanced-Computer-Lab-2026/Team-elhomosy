import { useEffect, useRef } from 'react';
import { asksToSee } from './intents';
import { isDirty, setBlocked } from './registry';
import { usePlay, usePlaySteps } from './DriverProvider';

/**
 * Runs ONLY the reply's auto open action (auto: true, which only the open_page tool can give: the backend strips it from
 * every other tool) by itself, and only when the user's OWN message just before it asked to see something (asksToSee)
 * and no page has unsaved changes (useAssistDirty). Every other action stays a button. Each reply runs at most once.
 * autoActionFor is the pure rule (the action to play for the latest reply, or null; `dirty` = a page has unsaved changes).
 * Phase 4: a reply with `steps` (a proposal the user asked for) plays them right away, without the asks-to-see rule,
 * instead of any auto open, unless a page has the user's OWN unsaved edits: then nothing plays and the reply shows a note
 * and its "Show me on the page" button (setBlocked). autoStepsFor is that rule.
 */
// eslint-disable-next-line react-refresh/only-export-components
export function autoActionFor(messages, dirty) {
  const last = messages.at(-1);
  const asked = messages.at(-2);
  if (!last || last.role !== 'assistant' || !asked || asked.role !== 'user' || !asksToSee(asked.content)) return null;
  const open = (last.actions ?? []).find((a) => a.type === 'open' && a.auto === true);
  return open && !dirty ? open : null;
}

// eslint-disable-next-line react-refresh/only-export-components
export function autoStepsFor(messages, dirty) {
  const last = messages.at(-1);
  if (!last || last.role !== 'assistant' || !Array.isArray(last.steps) || !last.steps.length) return { play: null, blocked: false };
  return dirty ? { play: null, blocked: true } : { play: last.steps, blocked: false };
}

export default function useAutoRun(messages) {
  const play = usePlay();
  const playSteps = usePlaySteps();
  const handled = useRef(new Set());
  useEffect(() => {
    const last = messages.at(-1);
    if (!last || last.role !== 'assistant' || handled.current.has(last.id)) return;
    handled.current.add(last.id);
    const dirty = isDirty();
    if (Array.isArray(last.steps) && last.steps.length) {
      const s = autoStepsFor(messages, dirty);
      if (s.blocked) setBlocked(last.id, true);
      else playSteps(s.play);
      return;
    }
    const open = autoActionFor(messages, dirty);
    if (open) play(open);
  }, [messages, play, playSteps]);
}
