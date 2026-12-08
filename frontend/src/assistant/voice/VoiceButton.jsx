import { MicIcon } from './icons';

/** The two recognition languages (remembered in memory only, by the panel). */
export const VOICE_LANGS = Object.freeze([
  { lang: 'en-US', short: 'EN', label: 'English' },
  { lang: 'ar-EG', short: 'ع', label: 'العربية' },
]);

/**
 * The mic (push-to-talk) and the language toggle, in the composer's mic slot. Nothing renders where the browser has no
 * speech recognition. Click: start; click again: stop (the transcript goes to the "I heard" box).
 */
export default function VoiceButton({ voice, lang, onLang, onMic, disabled }) {
  if (!voice.supported) return null;
  const current = VOICE_LANGS.find((l) => l.lang === lang) ?? VOICE_LANGS[0];
  return (
    <div className="hs-voice">
      <div className="hs-voice__langs" role="group" aria-label="Voice language">
        {VOICE_LANGS.map((l) => (
          <button
            key={l.lang}
            type="button"
            className={`hs-voice__lang${l.lang === lang ? ' is-on' : ''}`}
            aria-pressed={l.lang === lang}
            aria-label={`Voice in ${l.label}`}
            title={l.label}
            disabled={voice.listening}
            onClick={() => onLang(l.lang)}
          >
            {l.short}
          </button>
        ))}
      </div>
      <button
        type="button"
        className={`hs-voice__mic${voice.listening ? ' is-listening' : ''}`}
        aria-pressed={voice.listening}
        aria-label={voice.listening ? 'Stop listening' : `Start voice input (${current.label})`}
        title={voice.listening ? 'Stop listening' : `Speak (${current.label})`}
        disabled={disabled && !voice.listening}
        onClick={onMic}
      >
        <MicIcon size={16} />
      </button>
    </div>
  );
}
