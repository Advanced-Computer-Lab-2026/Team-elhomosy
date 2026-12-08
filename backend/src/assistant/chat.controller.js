import { asyncHandler } from '../utils/asyncHandler.js';
import { ApiError } from '../utils/ApiError.js';
import { assistantConfig } from './config.js';
import { isConfigured, runConversation } from './claudeClient.js';

/**
 * POST /api/assistant/chat   (any signed-in role)
 * Body: { messages: [{ role: 'user' | 'assistant', content: string }] }   the last 20 are kept; each at most 2000
 *       characters; the last one must be from the user.
 * 200 { reply: { text, actions, cards }, toolsUsed }
 * 200 { reply: { text: "The assistant isn't set up on this server yet.", actions: [], cards: [] }, configured: false }
 * 400 bad body · 429 more than ASSISTANT_RATE_LIMIT_PER_MIN messages a minute
 * Logs only the user id, the tool names and the token usage: never the message text.
 */

const MAX_MESSAGES = 20;
const MAX_CHARS = 2000;
const WINDOW_MS = 60_000;

// ---------------------------------------------------------------- rate limit (in memory, per user, per server process)
const hits = new Map(); // userId -> timestamps (ms) in the last minute

function takeSlot(userId, now = Date.now()) {
  const recent = (hits.get(userId) ?? []).filter((t) => now - t < WINDOW_MS);
  if (recent.length >= assistantConfig.rateLimitPerMin) {
    hits.set(userId, recent);
    return Math.ceil((WINDOW_MS - (now - recent[0])) / 1000); // seconds until a slot frees up
  }
  recent.push(now);
  hits.set(userId, recent);
  return 0;
}
// forget idle users so the map doesn't grow forever
setInterval(() => {
  const now = Date.now();
  for (const [id, list] of hits) if (!list.some((t) => now - t < WINDOW_MS)) hits.delete(id);
}, 5 * WINDOW_MS).unref();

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
  // the Claude API needs the conversation to start with a user message
  const first = messages.findIndex((m) => m.role === 'user');
  return messages.slice(first).map((m) => ({ role: m.role, content: m.content.trim() }));
}

export const chat = asyncHandler(async (req, res) => {
  const messages = readMessages(req.body);
  const userId = String(req.user._id);

  const wait = takeSlot(userId);
  if (wait) {
    res.set('Retry-After', String(wait));
    throw new ApiError(429, `You're sending messages too fast. Please wait ${wait} seconds.`);
  }

  if (!(await isConfigured())) {
    return res.json({ reply: { text: "The assistant isn't set up on this server yet.", actions: [], cards: [] }, configured: false });
  }

  const { text, actions, cards, toolsUsed, usage } = await runConversation({ user: req.user, messages });
  console.info(`[assistant] chat user=${userId} tools=${toolsUsed.join(',') || '-'} tokens_in=${usage.input} tokens_out=${usage.output}`);
  res.json({ reply: { text, actions, cards }, toolsUsed });
});
