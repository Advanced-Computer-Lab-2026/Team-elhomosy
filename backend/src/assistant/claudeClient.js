import { assistantConfig } from './config.js';
import { buildSystemPrompt } from './systemPrompt.js';
import { runTool, toolsFor } from './registry.js';

/**
 * "Hey Slotify" Claude client. The SDK (@anthropic-ai/sdk, added by Person B's PR #1) is imported LAZILY, on the first
 * call, so the app starts without the key and even without the package:
 *   no ANTHROPIC_API_KEY           -> isConfigured() = false
 *   key set but package missing    -> isConfigured() = false (logged once, no secret)
 * The key is never logged or returned.
 */

const TIMEOUT_MS = 30_000;
let clientPromise = null; // Promise<Anthropic | null>, created once

function loadClient() {
  if (!assistantConfig.apiKey) return Promise.resolve(null);
  if (!clientPromise) {
    clientPromise = import('@anthropic-ai/sdk')
      .then((mod) => {
        const Anthropic = mod.default ?? mod.Anthropic;
        return new Anthropic({ apiKey: assistantConfig.apiKey, timeout: TIMEOUT_MS, maxRetries: 1 });
      })
      .catch(() => {
        console.warn('[assistant] @anthropic-ai/sdk is not installed: run npm install in backend. The assistant is off.');
        return null;
      });
  }
  return clientPromise;
}

/** True when the key is set AND the SDK loaded. Async because the SDK is imported lazily. */
export async function isConfigured() {
  return (await loadClient()) !== null;
}

/** API / network errors -> a short message for the user (never a stack trace or the key). */
function friendlyError(err) {
  const status = err?.status;
  const name = err?.name ?? '';
  if (/Timeout/i.test(name)) return 'The assistant took too long to answer. Please try again.';
  if (/Connection/i.test(name)) return "The assistant can't be reached right now. Please try again in a moment.";
  if (status === 429 || status === 529) return 'The assistant is busy right now. Please try again in a minute.';
  if (status === 401 || status === 403) return "The assistant isn't set up correctly on this server. Please tell the team.";
  if (status === 400) return "I couldn't handle that message. Please rephrase it or start a new chat.";
  return 'The assistant ran into a problem. Please try again.';
}

const textOf = (content) => content.filter((b) => b.type === 'text').map((b) => b.text).join('\n').trim();

/**
 * One chat turn: the model may call this user's tools for up to maxToolRounds rounds.
 *   messages: [{ role: 'user' | 'assistant', content: string }] (already checked by the controller, last one is 'user')
 * Returns { text, actions, cards, toolsUsed, usage: { input, output } }. Never throws: errors become a friendly text.
 */
export async function runConversation({ user, messages }) {
  const client = await loadClient();
  const toolsUsed = [];
  const actions = [];
  const cards = [];
  const usage = { input: 0, output: 0 };
  if (!client) return { text: "The assistant isn't set up on this server yet.", actions, cards, toolsUsed, usage };

  const tools = toolsFor(user).map((t) => ({ name: t.name, description: t.description, input_schema: t.input }));
  const system = buildSystemPrompt(user);
  const convo = messages.map((m) => ({ role: m.role, content: m.content }));

  try {
    for (let round = 0; ; round += 1) {
      const response = await client.messages.create({
        model: assistantConfig.model,
        max_tokens: assistantConfig.maxTokens,
        system,
        messages: convo,
        ...(tools.length && { tools }),
      });
      usage.input += response.usage?.input_tokens ?? 0;
      usage.output += response.usage?.output_tokens ?? 0;

      if (response.stop_reason !== 'tool_use') {
        return { text: textOf(response.content) || "I don't have an answer for that.", actions, cards, toolsUsed, usage };
      }
      if (round >= assistantConfig.maxToolRounds) {
        return {
          text: textOf(response.content) || 'That needed too many steps. Please ask a narrower question.',
          actions, cards, toolsUsed, usage,
        };
      }

      const results = [];
      for (const block of response.content.filter((b) => b.type === 'tool_use')) {
        toolsUsed.push(block.name);
        const result = await runTool(block.name, block.input, user);
        if (!result.error) {
          actions.push(...(result.actions ?? []));
          cards.push(...(result.cards ?? []));
        }
        results.push({ type: 'tool_result', tool_use_id: block.id, content: JSON.stringify(result), ...(result.error && { is_error: true }) });
      }
      convo.push({ role: 'assistant', content: response.content }, { role: 'user', content: results });
    }
  } catch (err) {
    console.error(`[assistant] Claude API error: ${err?.name ?? 'Error'}${err?.status ? ` ${err.status}` : ''}`); // no message body
    return { text: friendlyError(err), actions, cards, toolsUsed, usage, failed: true };
  }
}
