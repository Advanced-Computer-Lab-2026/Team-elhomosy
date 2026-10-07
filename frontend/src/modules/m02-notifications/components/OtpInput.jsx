import { useRef } from 'react';

/**
 * Six one-digit boxes for the emailed code (shared ot-otp styles).
 * Typing moves to the next box, Backspace goes back, and pasting "123456" fills every box.
 * value: string of up to `length` digits · onChange(nextValue)
 */
export default function OtpInput({ value, onChange, length = 6, disabled = false, autoFocus = false }) {
  const refs = useRef([]);
  const digits = Array.from({ length }, (_, i) => value[i] ?? '');

  const focus = (i) => refs.current[Math.max(0, Math.min(length - 1, i))]?.focus();

  const setAt = (i, digit) => {
    const next = digits.slice();
    next[i] = digit;
    onChange(next.join('').slice(0, length));
  };

  const handleChange = (i, e) => {
    const typed = e.target.value.replace(/\D/g, '');
    if (!typed) return setAt(i, '');
    if (typed.length > 1) return fill(i, typed); // autofill or fast typing
    setAt(i, typed);
    focus(i + 1);
  };

  const fill = (from, text) => {
    const next = digits.slice();
    text.split('').forEach((d, k) => {
      if (from + k < length) next[from + k] = d;
    });
    onChange(next.join(''));
    focus(from + text.length);
  };

  const handleKeyDown = (i, e) => {
    if (e.key === 'Backspace' && !digits[i]) {
      e.preventDefault();
      setAt(i - 1, '');
      focus(i - 1);
    }
    if (e.key === 'ArrowLeft') focus(i - 1);
    if (e.key === 'ArrowRight') focus(i + 1);
  };

  const handlePaste = (i, e) => {
    const text = e.clipboardData.getData('text').replace(/\D/g, '');
    if (!text) return;
    e.preventDefault();
    fill(i, text);
  };

  return (
    <div className="ot-otp" role="group" aria-label="One-time password">
      {digits.map((d, i) => (
        <input
          key={i}
          ref={(el) => (refs.current[i] = el)}
          className="ot-otp__cell"
          inputMode="numeric"
          autoComplete={i === 0 ? 'one-time-code' : 'off'}
          maxLength={length}
          aria-label={`Digit ${i + 1} of ${length}`}
          value={d}
          disabled={disabled}
          autoFocus={autoFocus && i === 0}
          onChange={(e) => handleChange(i, e)}
          onKeyDown={(e) => handleKeyDown(i, e)}
          onPaste={(e) => handlePaste(i, e)}
          onFocus={(e) => e.target.select()}
        />
      ))}
    </div>
  );
}
