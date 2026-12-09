/**
 * Voice transcript -> text the assistant understands (pure, no React). The user always sees the result in the
 * "I heard" box and can edit it before sending; nothing is sent automatically.
 *
 * Left exactly as said: any text with Arabic letters, and short confirmations (yes, ok, save it, aywa, tamam...), so
 * confirm-by-yes is never affected.
 *
 * Spoken numbers become digits ONLY when they are part of a reference / code / ID, joined to other digits
 * ("seven oh one"), or next to a counting word (hours, credits, slot, group, semester, term, days, courses, EGP,
 * pounds), including the second half of a range after one ("slot four to five"). "one" in "which one", "that one",
 * "this one", "no one", "the other one" ... is never changed.
 *
 *   "E H zero zero five six"                   -> "EH-0056"
 *   "C S E N seven oh one" / "csen701"         -> "CSEN 701"
 *   "sixty four dash one two three four five"  -> "64-12345"
 *   "group three" / "three extra hours"        -> "group 3" / "3 extra hours"
 */

export const COURSE_PREFIXES = Object.freeze(['CSEN', 'MATH', 'PHYS', 'DMET', 'ELCT', 'COMM', 'CSIS', 'ENGD', 'EDPT', 'HUMA', 'MNGT']);
const COUNTING = new Set(['hour', 'hours', 'credit', 'credits', 'slot', 'slots', 'group', 'groups', 'semester', 'semesters', 'term', 'terms', 'day', 'days', 'course', 'courses', 'egp', 'pound', 'pounds']);
const RANGE = new Set(['to', 'and', 'or', 'through', 'till', 'until']);
const DASH = new Set(['dash', 'hyphen', 'minus', '-']);
const NOT_A_NUMBER_BEFORE_ONE = new Set(['which', 'that', 'this', 'no', 'other', 'each', 'any', 'every', 'some', 'the', 'a']);
const YES = /^(yes|yeah|yep|ok|okay|sure|confirm|confirmed|accept|accepted|save|save it|send|send it|submit|go ahead|do it|aywa|ah|tamam|mashy|no|cancel|please)(\s*,?\s*(yes|yeah|ok|okay|save it|send it|please|go ahead|do it))*[.!]*$/i;
const ARABIC = /[؀-ۿݐ-ݿ]/;

const UNITS = { zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9 };
const TEENS = { ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19 };
const TENS = { twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90 };

/** One token -> { kind: 'unit' | 'teen' | 'tens' | 'hundred' | 'digits' | 'oh', value } or null. */
function numberKind(w) {
  if (/^\d+$/.test(w)) return { kind: 'digits', value: w };
  if (w in UNITS) return { kind: 'unit', value: UNITS[w] };
  if (w in TEENS) return { kind: 'teen', value: TEENS[w] };
  if (w in TENS) return { kind: 'tens', value: TENS[w] };
  if (w === 'hundred') return { kind: 'hundred' };
  if (w === 'oh' || w === 'o') return { kind: 'oh', value: 0 };
  return null;
}

/** A run of number tokens -> its digit string, or null when it is not a clean number ("seven oh one" -> "701"). */
function runToDigits(kinds) {
  const chunks = [];
  for (let i = 0; i < kinds.length; i += 1) {
    const k = kinds[i];
    if (k.kind === 'tens' && kinds[i + 1]?.kind === 'unit' && kinds[i + 1].value > 0) {
      chunks.push(String(k.value + kinds[i + 1].value));
      i += 1;
    } else if (k.kind === 'unit' && kinds[i + 1]?.kind === 'hundred') {
      let n = k.value * 100;
      let j = i + 2;
      const rest = kinds[j];
      if (rest?.kind === 'tens') {
        n += rest.value;
        if (kinds[j + 1]?.kind === 'unit') {
          n += kinds[j + 1].value;
          j += 1;
        }
        j += 1;
      } else if (rest && (rest.kind === 'unit' || rest.kind === 'teen')) {
        n += rest.value;
        j += 1;
      }
      chunks.push(String(n));
      i = j - 1;
    } else if (k.kind === 'hundred') {
      return null;
    } else {
      chunks.push(String(k.value));
    }
  }
  return chunks.join('');
}

const split = (raw) => {
  const m = /^([("'“]*)(.*?)([)"'”.,!?;:]*)$/.exec(raw);
  return { pre: m[1], core: m[2], post: m[3], low: m[2].toLowerCase() };
};

export function normalize(input) {
  const original = String(input ?? '');
  const text = original.trim();
  if (!text || ARABIC.test(text) || (text.length <= 40 && YES.test(text))) return { text: original, changed: false };

  let tokens = text.split(/\s+/).map(split);

  // 1) spelled letters "C S E N" / "E H" -> one word when it is a known prefix or EH
  const joined = [];
  for (let i = 0; i < tokens.length; i += 1) {
    if (/^[a-z]$/i.test(tokens[i].core)) {
      let j = i;
      let word = '';
      while (j < tokens.length && /^[a-z]$/i.test(tokens[j].core) && !tokens[j].post) word += tokens[j++].core;
      if (j < tokens.length && /^[a-z]$/i.test(tokens[j].core)) word += tokens[j++].core; // the last letter may carry punctuation
      const up = word.toUpperCase();
      if (COURSE_PREFIXES.includes(up) || up === 'EH') {
        joined.push({ ...split(up), post: tokens[j - 1].post });
        i = j - 1;
        continue;
      }
    }
    joined.push(tokens[i]);
  }
  tokens = joined;

  // 2) number runs, converted only in the allowed contexts
  const isPrefix = (t) => t && (COURSE_PREFIXES.includes(t.core.toUpperCase()) || t.low === 'eh');
  const out = [];
  let lastConvertedCounting = false; // the previous number was converted in a counting context (for ranges)
  for (let i = 0; i < tokens.length; ) {
    const k = numberKind(tokens[i].low);
    if (!k || (k.kind === 'oh' && !numberKind(tokens[i + 1]?.low ?? '') && !numberKind(tokens[i - 1]?.low ?? ''))) {
      out.push(tokens[i]);
      if (!RANGE.has(tokens[i].low)) lastConvertedCounting = false;
      i += 1;
      continue;
    }
    let j = i;
    const kinds = [];
    while (j < tokens.length) {
      const kk = numberKind(tokens[j].low);
      if (!kk) break;
      kinds.push(kk);
      j += 1;
      if (tokens[j - 1].post) break; // punctuation ends the number
    }
    const run = tokens.slice(i, j);
    const prev = out.at(-1);
    const prev2 = out.at(-2);
    const next = tokens[j];
    const next2 = tokens[j + 1];
    const digits = runToDigits(kinds);
    const single = run.length === 1;
    const oneAlone = single && run[0].low === 'one' && prev && NOT_A_NUMBER_BEFORE_ONE.has(prev.low);
    const reference = isPrefix(prev) || (next && DASH.has(next.low)) || (prev && DASH.has(prev.low));
    const joinedDigits = run.length > 1; // spoken as several number words: "seven oh one", "one two three"
    const counting = (prev && COUNTING.has(prev.low)) || (next && COUNTING.has(next.low)) || (next2 && COUNTING.has(next2.low) && next && !numberKind(next.low));
    const range = prev && RANGE.has(prev.low) && lastConvertedCounting && prev2 && /^\d+$/.test(prev2.core);
    const convert = digits !== null && !oneAlone && (reference || joinedDigits || counting || range);
    if (convert) {
      out.push({ pre: run[0].pre, core: digits, post: run.at(-1).post, low: digits });
      lastConvertedCounting = Boolean(counting || range || reference);
    } else {
      out.push(...run);
      lastConvertedCounting = false;
    }
    i = j;
  }

  // 3) the reference shapes
  let result = out.map((t) => `${t.pre}${t.core}${t.post}`).join(' ');
  result = result.replace(/\b(\d{2})\s*(?:dash|hyphen|minus|-)\s*(\d{5})\b/gi, '$1-$2'); // student ID 64-12345
  result = result.replace(/\bEH[\s-]*(\d{1,4})\b/gi, (_m, d) => `EH-${d.padStart(4, '0')}`); // request EH-0056
  const prefixes = COURSE_PREFIXES.join('|');
  result = result.replace(new RegExp(`\\b(${prefixes})\\s*-?\\s*(\\d{3,4})\\b`, 'gi'), (_m, p, d) => `${p.toUpperCase()} ${d}`); // course CSEN 701

  const changed = result !== text.replace(/\s+/g, ' ');
  return { text: changed ? result : original, changed };
}
