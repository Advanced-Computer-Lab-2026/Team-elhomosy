import { useEffect, useRef } from 'react';
import { Alert, Button, Icon, IconButton } from '../components/ui';
import { useAuth } from '../context/AuthContext';
import { useAssistant } from './AssistantProvider';
import { useAssistantHotkey } from './AssistantLauncher';
import { examplesFor } from './examples';
import Composer from './Composer';
import MessageList from './MessageList';

/**
 * The "Hey Slotify" panel (phase 1): docked on the right on a wide screen, over the page below 1100px.
 * Escape closes it and returns focus to where it was opened from. New replies are announced (aria-live).
 */
export default function AssistantPanel() {
  const { user } = useAuth();
  const { close, messages, status, error, sending, send, retry, newChat } = useAssistant();
  const input = useRef(null);
  useAssistantHotkey();

  useEffect(() => {
    input.current?.focus();
  }, []);
  useEffect(() => {
    if (!sending) input.current?.focus();
  }, [sending]);

  const lastReply = [...messages].reverse().find((m) => m.role === 'assistant');
  const examples = examplesFor(user);

  return (
    <aside
      className="hs-panel"
      role="complementary"
      aria-label="Hey Slotify assistant"
      onKeyDown={(e) => {
        if (e.key === 'Escape') {
          e.stopPropagation();
          close();
        }
      }}
    >
      <header className="hs-panel__head">
        <span className="hs-panel__logo" aria-hidden="true">
          <Icon name="send" size={15} />
        </span>
        <h2 className="hs-panel__title">Hey Slotify</h2>
        {messages.length > 0 && (
          <IconButton icon="plus" label="New chat" onClick={newChat} disabled={sending} />
        )}
        <IconButton icon="x" label="Close Hey Slotify (Escape)" onClick={close} />
      </header>

      <div className="hs-panel__body">
        {messages.length === 0 && (
          <div className="hs-empty">
            <p className="hs-empty__title">Hi {String(user?.fullName ?? '').split(' ')[0] || 'there'}, what would you like to know?</p>
            <p className="hs-empty__hint">I answer from your own data in Slotify and never change anything without asking you.</p>
            <div className="hs-examples">
              {examples.map((q) => (
                <button key={q} type="button" className="hs-example" onClick={() => send(q)} disabled={sending}>
                  {q}
                </button>
              ))}
            </div>
          </div>
        )}
        <MessageList messages={messages} sending={sending} />
        {status === 'not_configured' && <Alert tone="info">The assistant isn&apos;t set up on this server yet.</Alert>}
        {status === 'rate_limited' && <Alert tone="warning">{error}</Alert>}
        {status === 'error' && (
          <Alert tone="danger" title="The message could not be sent">
            <span>{error}</span>
            <div className="hs-retry">
              <Button size="sm" icon="send" onClick={retry}>
                Retry
              </Button>
            </div>
          </Alert>
        )}
      </div>

      {/* screen readers hear each new reply once */}
      <div className="hs-sr" aria-live="polite" aria-atomic="true">
        {sending ? 'Hey Slotify is thinking' : lastReply?.content ?? ''}
      </div>

      <Composer ref={input} onSend={send} disabled={sending} />
    </aside>
  );
}
