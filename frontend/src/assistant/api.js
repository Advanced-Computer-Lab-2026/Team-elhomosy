import api from '../api/client';

/** The backend keeps the last 20 messages of at most 2000 characters (backend/src/assistant/chat.controller.js). */
export const MAX_MESSAGES = 20;
export const MAX_CHARS = 2000;

/**
 * POST /api/assistant/chat. Only { role, content } is sent (never cards or actions).
 * Resolves with { reply: { text, actions, cards }, toolsUsed } or { reply, configured: false }.
 */
export async function postChat(messages) {
  const body = {
    messages: messages
      .filter((m) => (m.role === 'user' || m.role === 'assistant') && typeof m.content === 'string' && m.content.trim())
      .slice(-MAX_MESSAGES)
      .map((m) => ({ role: m.role, content: m.content.slice(0, MAX_CHARS) })),
  };
  const { data } = await api.post('/assistant/chat', body);
  return data;
}
