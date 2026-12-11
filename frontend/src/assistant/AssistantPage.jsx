import { useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { Alert, Button, Icon, NotificationBell } from '../components/ui';
import { useAuth } from '../context/AuthContext';
import { useAssistant } from './AssistantProvider';
import { examplesFor } from './examples';
import MessageList from './MessageList';
import PageComposer from './PageComposer';
import useReadAloud, { canReadAloud } from './voice/useReadAloud';
import { SpeakerIcon } from './voice/icons';
import './assistant-page.css';

/**
 * "Hey Slotify" as a full page (/assistant). It is the SAME chat as the side panel (one AssistantProvider in
 * AssistantFrame), so "Open as side panel" and the panel's "Open full page" keep the conversation. While this page is
 * open the side panel and its header button are hidden (AssistantFrame). Nothing here talks to the backend directly.
 */

const ROLE_LABEL = { admin: 'Administrator', coordinator: 'Coordinator', advisor: 'Advisor', student: 'Student' };
const TILE_ICONS = ['checkCircle', 'user', 'clock', 'sliders'];

const greeting = () => {
  const h = new Date().getHours();
  return h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening';
};

const memory = { readAloud: false }; // this browser tab only, never stored

export default function AssistantPage() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const { messages, status, error, sending, send, retry, newChat, openPanel } = useAssistant();
  const [readAloud, setReadAloud] = useState(memory.readAloud);
  const composer = useRef(null);
  useReadAloud({ enabled: readAloud, messages, sending });

  useEffect(() => {
    composer.current?.focus();
  }, []);

  const toggleReadAloud = () => {
    memory.readAloud = !readAloud;
    setReadAloud(!readAloud);
  };
  // back to where the user came from (Home when this was the first page), with the panel open
  const openAsPanel = () => {
    navigate(location.key === 'default' ? '/' : -1);
    openPanel();
  };

  const firstName = String(user?.fullName ?? '').replace(/^Dr\.?\s+/i, '').split(' ')[0];
  const examples = examplesFor(user);
  const lastReply = [...messages].reverse().find((m) => m.role === 'assistant');
  const empty = messages.length === 0;

  return (
    <div className="hsp">
      <header className="hsp-head">
        <h1 className="hsp-head__title">
          Hey Slotify <span className="hsp-head__role">· {ROLE_LABEL[user?.role] ?? ''}</span>
        </h1>
        {canReadAloud() && (
          <button
            type="button"
            className={`hsp-head__icon${readAloud ? ' is-on' : ''}`}
            aria-pressed={readAloud}
            aria-label={readAloud ? 'Stop reading replies aloud' : 'Read replies aloud'}
            title={readAloud ? 'Reading replies aloud' : 'Read replies aloud'}
            onClick={toggleReadAloud}
          >
            <SpeakerIcon size={16} off={!readAloud} />
          </button>
        )}
        <button type="button" className="hsp-head__icon" aria-label="Open as side panel" title="Open as side panel" onClick={openAsPanel}>
          <Icon name="panel" size={16} />
        </button>
        {!empty && (
          <button type="button" className="hsp-head__new" onClick={newChat} disabled={sending}>
            <Icon name="plus" size={15} />
            New chat
          </button>
        )}
        <NotificationBell className="hsp-head__bell" />
      </header>

      <div className="hsp-body">
        <div className={`hsp-column${empty ? ' hsp-column--empty' : ''}`}>
          <div className="hsp-scroll">
            {empty ? (
              <div className="hsp-hello">
                <span className="hsp-hello__logo" aria-hidden="true">
                  <Icon name="send" size={24} />
                </span>
                <h2 className="hsp-hello__title">
                  {greeting()}
                  {firstName ? `, ${firstName}` : ''}
                </h2>
                <p className="hsp-hello__sub">Ask about your work, a student or a deadline. Answers come from the app&apos;s own data.</p>
                <div className="hsp-tiles">
                  {examples.map((q, i) => (
                    <button key={q} type="button" className={`hsp-tile hsp-tile--${i % 4}`} onClick={() => send(q)} disabled={sending}>
                      <span className="hsp-tile__icon" aria-hidden="true">
                        <Icon name={TILE_ICONS[i % TILE_ICONS.length]} size={16} />
                      </span>
                      <span className="hsp-tile__text">{q}</span>
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              <MessageList messages={messages} sending={sending} />
            )}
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

          <PageComposer ref={composer} onSend={send} disabled={sending} placeholder={empty ? 'Message Hey Slotify, or press the mic to speak' : 'Message Hey Slotify'} />
          <p className="hsp-foot">Answers come only from the app&apos;s data. Decisions stay your click on the real page.</p>
        </div>
      </div>
    </div>
  );
}
