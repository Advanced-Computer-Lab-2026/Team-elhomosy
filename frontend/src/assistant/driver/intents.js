/**
 * Does the user's OWN message ask to SEE something (so the reply's first open action may run by itself)? Pure.
 *   yes: show me / take me (to) / where is / where's / where are / go to / وريني / فين / روح
 *   "open" only as a COMMAND: at the start ("open my schedule", "open preferences", "افتح ...") or after "can you /
 *   could you / would you / please" ("can you open my wallet", "please open notifications").
 *   Never for "open" as an adjective: "open requests", "open swap request", "is it open", "how many open ...",
 *   "what is open today".
 */

const SEE = /\b(show me|take me|where is|where's|where are|go to)\b/i;
const ARABIC_SEE = /(^|\s)(وريني|ورّيني|فين|روح)(\s|$)/;
const ARABIC_OPEN = /^(?:(?:ممكن|لو سمحت|من فضلك)\s+)?(افتح|افتحلي|افتحيلي)(\s|$)/;
const OPEN_COMMAND = /^(?:(?:please|pls)\s+|(?:can|could|would)\s+you\s+(?:please\s+)?)?open\s+(\S+)(?:\s+(\S+))?/i;
// "open" followed by these is the adjective ("open requests", "open swap request"), not the command
const ADJECTIVE_NOUNS = new Set(['request', 'requests', 'item', 'items', 'slot', 'slots', 'seat', 'seats', 'position', 'positions', 'ones', 'deadline', 'deadlines', 'today', 'now']);
const REQUEST_WORDS = new Set(['request', 'requests']);

export function asksToSee(message) {
  const text = String(message ?? '').trim();
  if (!text) return false;
  if (ARABIC_SEE.test(text) || ARABIC_OPEN.test(text)) return true;
  const low = text.toLowerCase().replace(/[?!.,]+$/g, '');
  if (SEE.test(low)) return true;
  const m = OPEN_COMMAND.exec(low);
  if (!m) return false;
  const [, w1, w2] = m;
  if (ADJECTIVE_NOUNS.has(w1)) return false;
  if (w2 && REQUEST_WORDS.has(w2)) return false; // "open swap request", "open slot-change requests"
  return true;
}
