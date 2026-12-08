/**
 * Is this message a short, CLEAR yes? (confirm-by-yes, Person A). Pure. The model's judgement is never enough: a pending
 * action runs only when the user's very next message passes this check (actions/store.js).
 *
 * Accepted: at most 40 characters after trimming; after lower-casing, dropping trailing . and !, and removing "please",
 * every comma-separated part is in the allow-list (English, Franco-Arabic, Arabic script for voice input).
 * Refused: anything with "?" / "؟", or the words no, not, don't, dont, wait, change, but, لا, لأ, استنى, بس.
 */

export const YES_WORDS = Object.freeze([
  'yes', 'yeah', 'yep', 'ok', 'okay', 'sure', 'confirm', 'confirmed', 'accept', 'accepted',
  'save', 'save it', 'send', 'send it', 'submit', 'go ahead', 'do it',
  'aywa', 'ah', 'tamam', 'mashy',
  'أيوه', 'ايوه', 'أيوة', 'اه', 'آه', 'تمام', 'ماشي', 'موافق', 'احفظ', 'ابعت',
]);

export const BLOCK_WORDS = Object.freeze(['no', 'not', "don't", 'dont', 'wait', 'change', 'but', 'لا', 'لأ', 'استنى', 'بس']);
export const MAX_YES_LENGTH = 40;

const words = (text) => text.split(/[\s,.!،]+/).filter(Boolean);

export function isClearYes(message) {
  if (typeof message !== 'string') return false;
  const trimmed = message.trim();
  if (!trimmed || trimmed.length > MAX_YES_LENGTH) return false;
  if (/[?؟]/.test(trimmed)) return false;
  const lower = trimmed.toLowerCase().replace(/[’`]/g, "'");
  if (words(lower).some((w) => BLOCK_WORDS.includes(w))) return false;
  const cleaned = lower.replace(/[.!]+$/u, '').replace(/\bplease\b|\bpls\b/g, ' ');
  const parts = cleaned
    .split(/[,،]/)
    .map((p) => p.replace(/[.!]/g, ' ').replace(/\s+/g, ' ').trim())
    .filter(Boolean);
  return parts.length > 0 && parts.every((p) => YES_WORDS.includes(p));
}
