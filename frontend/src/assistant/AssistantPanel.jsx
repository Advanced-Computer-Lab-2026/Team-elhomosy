import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Alert, Button, Icon, IconButton, Note } from '../components/ui';
import { useAuth } from '../context/AuthContext';
import { useAssistant } from './AssistantProvider';
import { useAssistantHotkey } from './AssistantLauncher';
import { examplesFor } from './examples';
import Composer from './Composer';
import MessageList from './MessageList';
import useSpeechRecognition from './voice/useSpeechRecognition';
import useReadAloud, { canReadAloud } from './voice/useReadAloud';
import VoiceButton from './voice/VoiceButton';
import HeardBox from './voice/HeardBox';
import { SpeakerIcon } from './voice/icons';
import { normalize } from './voice/normalize';
import { ASSISTANT_PATH } from './routes';

/**
 * The "Hey Slotify" panel: docked on the right on a wide screen, over the page below 1100px. New replies are announced
 * (aria-live). Phase 2: push-to-talk (the mic in the composer's slot) with an "I heard" box (never sent automatically)
 * and an optional read aloud (off by default).
 * Escape, in order: cancels listening, then discards "I heard", then closes the panel (and returns focus).
 */

// remembered in MEMORY only (this browser tab), never stored
const memory = { lang: 'en-US', voiceNoteSeen: false, readAloud: false };

export default function AssistantPanel() {
  const { user } = useAuth();
  const { close, messages, status, error, sending, send, retry, newChat } = useAssistant();
  const navigate = useNavigate();
  const input = useRef(null);
  const [lang, setLang] = useState(memory.lang);
  const [heard, setHeard] = useState(null); // { raw, normalized, text, changed }
  const [showNote, setShowNote] = useState(false);
  const [readAloud, setReadAloud] = useState(memory.readAloud);
  const [said, setSaid] = useState(''); // what the live region announces about voice
  useAssistantHotkey();

  const onFinal = useCallback((raw) => {
    const n = normalize(raw);
    setHeard({ raw, normalized: n.text, text: n.text, changed: n.changed });
    setSaid(`I heard: ${n.text}`);
  }, []);
  const voice = useSpeechRecognition({ lang, onFinal });
  useReadAloud({ enabled: readAloud, messages, sending });

  useEffect(() => {
    input.current?.focus();
  }, []);
  useEffect(() => {
    if (!sending && !heard) input.current?.focus();
  }, [sending, heard]);
  useEffect(() => {
    if (voice.listening) setSaid('Listening…');
  }, [voice.listening]);

  const startListening = () => {
    voice.clearError();
    setHeard(null);
    voice.start();
  };
  const onMic = () => {
    if (voice.listening) {
      voice.stop();
      return;
    }
    if (!memory.voiceNoteSeen) {
      setShowNote(true); // first use: say where the audio goes, then start
      return;
    }
    startListening();
  };
  const acceptNote = () => {
    memory.voiceNoteSeen = true;
    setShowNote(false);
    startListening();
  };
  const chooseLang = (l) => {
    memory.lang = l;
    setLang(l);
  };
  const toggleReadAloud = () => {
    memory.readAloud = !readAloud;
    setReadAloud(!readAloud);
  };
  const discardHeard = () => {
    setHeard(null);
    setSaid('Discarded');
    input.current?.focus();
  };
  const sendHeard = (text) => {
    if (send(text)) setHeard(null);
  };

  const lastReply = [...messages].reverse().find((m) => m.role === 'assistant');
  const examples = examplesFor(user);

  return (
    <aside
      className="hs-panel"
      role="complementary"
      aria-label="Hey Slotify assistant"
      onKeyDown={(e) => {
        if (e.key !== 'Escape') return;
        e.stopPropagation();
        if (voice.listening) {
          voice.cancel();
          setSaid('Stopped');
        } else if (heard) discardHeard();
        else if (showNote) setShowNote(false);
        else close();
      }}
    >
      <header className="hs-panel__head">
        <span className="hs-panel__logo" aria-hidden="true">
          <Icon name="send" size={15} />
        </span>
        <h2 className="hs-panel__title">Hey Slotify</h2>
        {canReadAloud() && (
          <button
            type="button"
            className={`hs-speaker${readAloud ? ' is-on' : ''}`}
            aria-pressed={readAloud}
            aria-label={readAloud ? 'Stop reading replies aloud' : 'Read replies aloud'}
            title={readAloud ? 'Reading replies aloud' : 'Read replies aloud'}
            onClick={toggleReadAloud}
          >
            <SpeakerIcon size={16} off={!readAloud} />
          </button>
        )}
        <IconButton
          icon="panelOpen"
          label="Open full page"
          onClick={() => {
            close();
            navigate(ASSISTANT_PATH); // the same chat, full page (AssistantPage)
          }}
        />
        {messages.length > 0 && <IconButton icon="plus" label="New chat" onClick={newChat} disabled={sending} />}
        <IconButton icon="x" label="Close Hey Slotify (Escape)" onClick={close} />
      </header>

      <div className="hs-panel__body">
        {messages.length === 0 && (
          <div className="hs-empty">
            <p className="hs-empty__title">Hi {String(user?.fullName ?? '').split(' ')[0] || 'there'}, what would you like to know?</p>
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

      {/* screen readers hear each new reply once, and the voice states */}
      <div className="hs-sr" aria-live="polite" aria-atomic="true">
        {sending ? 'Hey Slotify is thinking' : lastReply?.content ?? ''}
      </div>
      <div className="hs-sr" aria-live="polite" aria-atomic="true">
        {said}
      </div>

      {(showNote || voice.listening || voice.error || heard) && (
        <div className="hs-voicebar">
          {showNote && (
            <div className="hs-voicenote">
              <Note>Voice uses your browser&apos;s speech service (in Chrome, audio is processed by Google).</Note>
              <Button size="sm" variant="primary" onClick={acceptNote}>
                OK
              </Button>
            </div>
          )}
          {voice.listening && (
            <div className="hs-listening">
              <span className="hs-listening__dot" aria-hidden="true" />
              <span className="hs-listening__label">Listening…</span>
              {voice.interim && <span className="hs-listening__text">{voice.interim}</span>}
            </div>
          )}
          {voice.error === 'blocked' && <Alert tone="warning">Microphone access is blocked. Allow it in the browser&apos;s address bar to use voice.</Alert>}
          {voice.error === 'unavailable' && <Alert tone="warning">Voice isn&apos;t available right now. You can still type your message.</Alert>}
          {heard && (
            <HeardBox
              heard={heard}
              onChange={(text) => setHeard((h) => ({ ...h, text }))}
              onSend={sendHeard}
              onSpeakAgain={startListening}
              onDiscard={discardHeard}
              disabled={sending}
              canSpeak={voice.supported}
            />
          )}
        </div>
      )}

      <Composer
        ref={input}
        onSend={send}
        disabled={sending}
        mic={<VoiceButton voice={voice} lang={lang} onLang={chooseLang} onMic={onMic} disabled={sending} />}
      />
    </aside>
  );
}
