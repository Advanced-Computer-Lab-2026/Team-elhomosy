import { useEffect, useRef } from 'react';
import { Button } from '../../components/ui';

/**
 * "I heard": the transcript in an editable field above the composer, NEVER sent automatically. Enter sends (Shift+Enter
 * = new line), Escape discards. "Understood as …" shows when spoken references were normalized (the original is kept as
 * the hint, the field holds the normalized text the user can still edit).
 */
export default function HeardBox({ heard, onChange, onSend, onSpeakAgain, onDiscard, disabled, canSpeak }) {
  const field = useRef(null);
  useEffect(() => {
    field.current?.focus();
  }, []);
  const send = () => {
    if (!disabled && heard.text.trim()) onSend(heard.text);
  };
  return (
    <div className="hs-heard" role="group" aria-labelledby="hs-heard-label">
      <span id="hs-heard-label" className="hs-heard__label">I heard</span>
      <textarea
        ref={field}
        className="hs-heard__input"
        rows={2}
        value={heard.text}
        maxLength={2000}
        aria-label="What I heard (you can edit it)"
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
            e.preventDefault();
            send();
          } else if (e.key === 'Escape') {
            e.preventDefault();
            e.stopPropagation();
            onDiscard();
          }
        }}
      />
      {heard.changed && heard.text === heard.normalized && (
        <span className="hs-heard__hint">
          Understood as “{heard.normalized}” (you said “{heard.raw}”)
        </span>
      )}
      <div className="hs-heard__actions">
        <Button size="sm" variant="ghost" onClick={onDiscard}>
          Discard
        </Button>
        {canSpeak && (
          <Button size="sm" onClick={onSpeakAgain} disabled={disabled}>
            Speak again
          </Button>
        )}
        <Button size="sm" variant="primary" icon="send" onClick={send} disabled={disabled || !heard.text.trim()}>
          Send
        </Button>
      </div>
    </div>
  );
}
