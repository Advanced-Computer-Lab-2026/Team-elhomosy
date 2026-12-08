/**
 * "Hey Slotify" settings (names agreed with Person B's PR #1, which adds them to .env.example).
 * Read here, in ONE place, so the rest of the assistant never touches process.env. Never log this object:
 * it holds the API key.
 *
 * When PR #1 adds these to config/env.js, this file can read them from `env` instead (one-line change).
 */
import '../config/env.js'; // loads .env first (dotenv), so the values below are there whatever imports this file first

const toInt = (value, fallback) => {
  const n = Number.parseInt(value, 10);
  return Number.isFinite(n) && n > 0 ? n : fallback;
};

export const assistantConfig = Object.freeze({
  apiKey: process.env.GEMINI_API_KEY || '', // Google AI Studio key (Gemini)
  model: process.env.ASSISTANT_MODEL || '', // a Gemini model id: NO default, empty = the assistant is off (logged once)
  // optional second Gemini model id: tried ONCE for a call when the main model is still overloaded (503 / 429) after its
  // retries. NO default: empty = no fallback.
  fallbackModel: process.env.ASSISTANT_FALLBACK_MODEL || '',
  maxTokens: toInt(process.env.ASSISTANT_MAX_TOKENS, 1024),
  maxToolRounds: toInt(process.env.ASSISTANT_MAX_TOOL_ROUNDS, 5),
  rateLimitPerMin: toInt(process.env.ASSISTANT_RATE_LIMIT_PER_MIN, 20),
  devTools: process.env.ASSISTANT_DEV_TOOLS === 'true',
});
