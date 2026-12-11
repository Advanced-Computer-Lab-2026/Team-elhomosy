import { forwardRef, useCallback, useEffect, useImperativeHandle, useRef, useState } from 'react';
import { Alert, Button, Icon, Note } from '../components/ui';
import { MAX_CHARS } from './api';
import useSpeechRecognition from './voice/useSpeechRecognition';
import { MicIcon } from './voice/icons';
import { normalize } from './voice/normalize';

/**
 * The full page's message bar (AssistantPage). The microphone lives INSIDE the bar, which has three modes:
 *   typing     the text box, the mic and the send arrow
 *   listening  the bar itself shows the words as they are heard, moving sound bars and a timer; ✕ cancels, ✓ stops
 *   heard      a strip above the bar says what was heard (and how a spoken reference was understood); the text is in
 *              the bar to edit; nothing is sent until the user presses send (same rule as the panel's "I heard" box)
 * English only on this page. Escape: cancels listening, then discards what was heard.
 */

const memory = { voiceNoteSeen: false }; // this browser tab only, never stored

function ArrowUp() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
      <path d="M12 19V5M5 12l7-7 7 7" />
    </svg>
  );
}

const clock = (s) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;

const PageComposer = forwardRef(function PageComposer({ onSend, disabled, placeholder }, ref) {
  const [text, setText] = useState('');
  const [heard, setHeard] = useState(null); // { raw, normalized, changed }
  const [showNote, setShowNote] = useState(false);
  const [seconds, setSeconds] = useState(0);
  const field = useRef(null);
  useImperativeHandle(ref, () => ({ focus: () => field.current?.focus() }), []);

  const onFinal = useCallback((raw) => {
    const n = normalize(raw);
    setHeard({ raw, normalized: n.text, changed: n.changed });
    setText(n.text);
  }, []);
  const voice = useSpeechRecognition({ lang: 'en-US', onFinal });

  // the timer while listening
  useEffect(() => {
    if (!voice.listening) return undefined;
    const start = Date.now();
    setSeconds(0);
    const id = setInterval(() => setSeconds(Math.floor((Date.now() - start) / 1000)), 250);
    return () => clearInterval(id);
  }, [voice.listening]);

  // the box grows with the text (up to its CSS max-height)
  useEffect(() => {
    const el = field.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${el.scrollHeight}px`;
  }, [text, voice.listening]);

  // back to the box after listening and after each reply
  useEffect(() => {
    if (!voice.listening && !disabled) field.current?.focus();
  }, [voice.listening, disabled]);

  const startListening = () => {
    voice.clearError();
    setHeard(null);
    voice.start();
  };
  const onMic = () => {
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
  const discard = () => {
    setHeard(null);
    setText('');
    field.current?.focus();
  };
  const submit = () => {
    if (disabled || !text.trim()) return;
    if (onSend(text)) {
      setText('');
      setHeard(null);
    }
  };

  const listening = voice.listening;
  const mode = listening ? 'listening' : heard ? 'heard' : 'typing';

  return (
    <div
      className="hsp-composer"
      onKeyDown={(e) => {
        if (e.key !== 'Escape') return;
        if (listening) {
          e.stopPropagation();
          voice.cancel();
        } else if (heard) {
          e.stopPropagation();
          discard();
        }
      }}
    >
      {showNote && (
        <div className="hsp-note">
          <Note>Voice uses your browser&apos;s speech service (in Chrome, audio is processed by Google).</Note>
          <Button size="sm" variant="primary" onClick={acceptNote}>
            OK
          </Button>
        </div>
      )}
      {voice.error === 'blocked' && <Alert tone="warning">Microphone access is blocked. Allow it in the browser&apos;s address bar to use voice.</Alert>}
      {voice.error === 'unavailable' && <Alert tone="warning">Voice isn&apos;t available right now. You can still type your message.</Alert>}

      {mode === 'heard' && (
        <div className="hsp-heard" role="status">
          <MicIcon size={15} />
          <span>
            I heard <i>“{heard.raw}”</i>
            {heard.changed && (
              <>
                {' '}
                and understood <b>{heard.normalized}</b>
              </>
            )}
            . Edit it if needed, then send.
          </span>
          <button type="button" className="hsp-heard__discard" onClick={discard}>
            Discard
          </button>
        </div>
      )}

      <form
        className={`hsp-bar hsp-bar--${mode}`}
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
      >
        {listening ? (
          <>
            <span className="hsp-rec" aria-hidden="true" />
            <div className="hsp-live" aria-live="polite">
              <span className="hsp-live__text">{voice.interim || 'Listening…'}</span>
              <span className="hsp-wave" aria-hidden="true">
                {Array.from({ length: 12 }, (_, i) => (
                  <span key={i} style={{ animationDelay: `${(i % 4) * 0.1}s` }} />
                ))}
              </span>
              <span className="hsp-live__time">{clock(seconds)}</span>
            </div>
            <button type="button" className="hsp-btn hsp-btn--ghost" aria-label="Cancel (Escape)" title="Cancel (Esc)" onClick={() => voice.cancel()}>
              <Icon name="x" size={17} />
            </button>
            <button type="button" className="hsp-btn hsp-btn--primary" aria-label="Stop and check what was heard" title="Stop and check" onClick={() => voice.stop()}>
              <Icon name="check" size={18} />
            </button>
          </>
        ) : (
          <>
            <label htmlFor="hsp-input" className="hs-sr">
              Message Hey Slotify
            </label>
            <textarea
              id="hsp-input"
              ref={field}
              className="hsp-input"
              rows={1}
              value={text}
              maxLength={MAX_CHARS}
              placeholder={disabled ? 'Waiting for the reply…' : placeholder}
              onChange={(e) => setText(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                  e.preventDefault();
                  submit();
                }
              }}
            />
            {mode === 'heard' && voice.supported && (
              <button type="button" className="hsp-btn hsp-btn--text" onClick={startListening} disabled={disabled}>
                <MicIcon size={15} />
                Speak again
              </button>
            )}
            {mode === 'typing' && voice.supported && (
              <button type="button" className="hsp-btn hsp-btn--mic" aria-label="Speak" title="Speak" onClick={onMic} disabled={disabled}>
                <MicIcon size={19} />
              </button>
            )}
            <button type="submit" className="hsp-btn hsp-btn--send" aria-label="Send" title="Send" disabled={disabled || !text.trim()}>
              <ArrowUp />
            </button>
          </>
        )}
      </form>
    </div>
  );
});

export default PageComposer;
