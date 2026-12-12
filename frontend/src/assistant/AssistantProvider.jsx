import { createContext, useCallback, useContext, useMemo, useRef, useState } from 'react';
import { notifyMutation } from '../api/client';
import { postChat } from './api';
import { dispatchAssistantEvent } from './driver/events';

/**
 * "Hey Slotify" state (phase 1). Messages live in MEMORY only: nothing is stored in the browser; a new user or a logout
 * starts empty (AssistantFrame mounts this with key = the user's id, and it only exists while someone is signed in).
 *
 * ONE message at a time: send() is refused while a reply is on its way, and nothing is ever retried automatically,
 * because the backend's confirm-by-yes counts requests (a proposal can only be confirmed by the very next message).
 * retry() is pressed by the user and re-sends the same conversation once.
 *
 * status: idle | sending | error (network / server) | rate_limited (429) | not_configured
 * messages: [{ id, role: 'user' | 'assistant', content, cards?, actions?, toolsUsed? }]
 */

const AssistantContext = createContext(null);
let nextId = 1;

export function AssistantProvider({ children }) {
  const [open, setOpen] = useState(false);
  const [messages, setMessages] = useState([]);
  const [status, setStatus] = useState('idle');
  const [error, setError] = useState('');
  const busy = useRef(false);
  const lastFocus = useRef(null); // where focus returns when the panel closes

  const request = useCallback(async (history) => {
    busy.current = true;
    setStatus('sending');
    setError('');
    try {
      const data = await postChat(history);
      if (data?.configured === false) setStatus('not_configured');
      else setStatus('idle');
      const reply = data?.reply ?? {};
      setMessages((list) => [
        ...list,
        {
          id: nextId++,
          role: 'assistant',
          content: String(reply.text ?? ''),
          cards: Array.isArray(reply.cards) ? reply.cards : [],
          actions: Array.isArray(reply.actions) ? reply.actions : [],
          ...(Array.isArray(reply.steps) && reply.steps.length && { steps: reply.steps }), // phase 4: played by useAutoRun / "Show me"
          toolsUsed: data?.toolsUsed ?? [],
        },
      ]);
      // phase 4: the pages hear what happened to the proposal (refresh = saved, reset = cancelled / refused)
      const events = Array.isArray(reply.events) ? reply.events : [];
      events.forEach(dispatchAssistantEvent);
      // a confirmed change really SAVED: refresh the sidebar counts and the bell, like any change in the app
      if (events.includes('refresh')) notifyMutation();
    } catch (err) {
      const code = err?.response?.status;
      if (code === 429) {
        setStatus('rate_limited');
        setError('Too many messages, try again in a minute');
      } else {
        setStatus('error');
        setError(err?.response?.data?.message || err?.message || 'Something went wrong');
      }
    } finally {
      busy.current = false;
    }
  }, []);

  const send = useCallback(
    (text) => {
      const content = String(text ?? '').trim();
      if (!content || busy.current) return false;
      const next = [...messages, { id: nextId++, role: 'user', content }];
      setMessages(next);
      request(next);
      return true;
    },
    [messages, request]
  );

  /** The user pressed Retry: send the same conversation once more (only after a network / server error). */
  const retry = useCallback(() => {
    if (busy.current || status !== 'error' || messages.at(-1)?.role !== 'user') return;
    request(messages);
  }, [messages, request, status]);

  const openPanel = useCallback(() => {
    lastFocus.current = document.activeElement;
    setOpen(true);
  }, []);
  const close = useCallback(() => {
    setOpen(false);
    const el = lastFocus.current;
    lastFocus.current = null;
    if (el && typeof el.focus === 'function' && document.contains(el)) setTimeout(() => el.focus(), 0);
  }, []);
  const toggle = useCallback(() => (open ? close() : openPanel()), [open, close, openPanel]);
  const newChat = useCallback(() => {
    if (busy.current) return;
    setMessages([]);
    setStatus('idle');
    setError('');
  }, []);

  const value = useMemo(
    () => ({ open, openPanel, close, toggle, messages, status, error, sending: status === 'sending', send, retry, newChat }),
    [open, openPanel, close, toggle, messages, status, error, send, retry, newChat]
  );
  return <AssistantContext.Provider value={value}>{children}</AssistantContext.Provider>;
}

// eslint-disable-next-line react-refresh/only-export-components
export function useAssistant() {
  const ctx = useContext(AssistantContext);
  if (!ctx) throw new Error('useAssistant must be used inside <AssistantProvider>');
  return ctx;
}
