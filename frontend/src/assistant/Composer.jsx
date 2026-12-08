import { forwardRef, useState } from 'react';
import { IconButton } from '../components/ui';
import { MAX_CHARS } from './api';

/**
 * The message box: Enter sends, Shift+Enter is a new line, disabled while a reply is on its way, at most 2000 characters
 * (the backend's limit). `mic` is the slot on the right for phase 2's microphone button (empty for now), so the layout
 * stays the same when it arrives.
 */
const Composer = forwardRef(function Composer({ onSend, disabled, mic = null }, ref) {
  const [text, setText] = useState('');
  const left = MAX_CHARS - text.length;
  const submit = () => {
    if (disabled || !text.trim()) return;
    if (onSend(text)) setText('');
  };
  return (
    <form
      className="hs-composer"
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
    >
      <label htmlFor="hs-input" className="hs-sr">Message Hey Slotify</label>
      <textarea
        id="hs-input"
        ref={ref}
        className="hs-composer__input"
        rows={2}
        value={text}
        maxLength={MAX_CHARS}
        placeholder={disabled ? 'Waiting for the reply…' : 'Ask Hey Slotify…'}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
            e.preventDefault();
            submit();
          }
        }}
        aria-describedby={left < 200 ? 'hs-count' : undefined}
      />
      <div className="hs-composer__side">
        <div className="hs-composer__mic">{mic}</div>
        <IconButton icon="send" label="Send" type="submit" disabled={disabled || !text.trim()} className="hs-composer__send" />
      </div>
      {left < 200 && (
        <span id="hs-count" className="hs-composer__count" aria-live="polite">
          {left} characters left
        </span>
      )}
    </form>
  );
});

export default Composer;
