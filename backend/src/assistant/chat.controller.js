import { asyncHandler } from '../utils/asyncHandler.js';
import { ApiError } from '../utils/ApiError.js';
import { assistantConfig } from './config.js';
import { isConfigured, runConversation } from './llmClient.js';
import { makeRateLimiter } from './rateLimit.js';

/**
 * POST /api/assistant/chat   (any signed-in role)
 * Body: { messages: [{ role: 'user' | 'assistant', content: string }] }   the last 20 are kept; each at most 2000
 *       characters; the last one must be from the user.
 * 200 { reply: { text, actions, cards, steps?, events? }, toolsUsed }   steps / events: phase 4 (llmClient finish)
 * 200 { reply: { text: "The assistant isn't set up on this server yet.", actions: [], cards: [] }, configured: false }
 * 400 bad body · 429 more than ASSISTANT_RATE_LIMIT_PER_MIN messages a minute
 * Logs only the user id, the tool names and the token usage: never the message text.
 */

const MAX_MESSAGES = 20;
const MAX_CHARS = 2000;
// ---------------------------------------------------------------- rate limit + request counter (in memory, per user)
const limiter = makeRateLimiter(() => assistantConfig.rateLimitPerMin);

/**
 * Confirm-by-yes: every chat request of a user gets the next number (in memory, per server process). A proposal records
 * the number of the request that made it, and can only be confirmed by request number + 1 (actions/store.js).
 */
const requestCounter = new Map();
const nextRequestNo = (userId) => {
  const n = (requestCounter.get(userId) ?? 0) + 1;
  requestCounter.set(userId, n);
  return n;
};

// ---------------------------------------------------------------- body
function readMessages(body) {
  const list = body?.messages;
  if (!Array.isArray(list) || list.length === 0) throw new ApiError(400, 'messages must be a non-empty list');
  const messages = list.slice(-MAX_MESSAGES);
  messages.forEach((m, i) => {
    if (!m || (m.role !== 'user' && m.role !== 'assistant')) throw new ApiError(400, `messages[${i}].role must be user or assistant`);
    if (typeof m.content !== 'string' || !m.content.trim()) throw new ApiError(400, `messages[${i}].content must be a non-empty text`);
    if (m.content.length > MAX_CHARS) throw new ApiError(400, `Each message can have at most ${MAX_CHARS} characters`);
  });
  if (messages.at(-1).role !== 'user') throw new ApiError(400, 'The last message must be from the user');
  // the model API needs the conversation to start with a user message
  const first = messages.findIndex((m) => m.role === 'user');
  return messages.slice(first).map((m) => ({ role: m.role, content: m.content.trim() }));
}

export const chat = asyncHandler(async (req, res) => {
  const messages = readMessages(req.body);
  const userId = String(req.user._id);

  const wait = limiter.take(userId);
  if (wait) {
    res.set('Retry-After', String(wait));
    throw new ApiError(429, `You're sending messages too fast. Please wait ${wait} seconds.`);
  }

  const requestNo = nextRequestNo(userId); // counted for every accepted message, so any message in between drops a proposal

  if (!(await isConfigured())) {
    return res.json({ reply: { text: "The assistant isn't set up on this server yet.", actions: [], cards: [] }, configured: false });
  }

  const { text, actions, cards, steps, events, toolsUsed, usage } = await runConversation({ user: req.user, messages, requestNo });
  console.info(`[assistant] chat user=${userId} tools=${toolsUsed.join(',') || '-'} tokens_in=${usage.input} tokens_out=${usage.output}`);
  res.json({ reply: { text, actions, cards, ...(steps && { steps }), ...(events && { events }) }, toolsUsed });
});
