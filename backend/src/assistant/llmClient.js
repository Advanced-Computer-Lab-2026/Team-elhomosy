import { assistantConfig } from './config.js';
import { buildSystemPrompt } from './systemPrompt.js';
import { runTool, toolsFor } from './registry.js';

/**
 * "Hey Slotify" model client (Google Gemini through @google/genai). Provider-neutral exports:
 *   isConfigured()                      async: true only with GEMINI_API_KEY + ASSISTANT_MODEL + the package installed
 *   runConversation({ user, messages }) -> { text, actions, cards, toolsUsed, usage: { input, output } }, never throws
 *
 * The SDK is imported LAZILY on the first call, so the app starts without the key, the model or even the package.
 * Function calling is done by hand (automatic function calling is off), so EVERY call goes through registry.runTool.
 * The key and message text are never logged; errors are logged by name and HTTP status only.
 */

const TIMEOUT_MS = 30_000;
let clientPromise = null; // Promise<GoogleGenAI-like | null>, created once
let warnedNoModel = false;

function loadClient() {
  if (!assistantConfig.apiKey) return Promise.resolve(null);
  if (!assistantConfig.model) {
    if (!warnedNoModel) {
      console.warn('[assistant] ASSISTANT_MODEL is not set');
      warnedNoModel = true;
    }
    return Promise.resolve(null);
  }
  if (!clientPromise) {
    clientPromise = import('@google/genai')
      .then(({ GoogleGenAI }) => new GoogleGenAI({ apiKey: assistantConfig.apiKey, httpOptions: { timeout: TIMEOUT_MS } }))
      .catch(() => {
        console.warn('[assistant] @google/genai is not installed: run npm install in backend. The assistant is off.');
        return null;
      });
  }
  return clientPromise;
}

/** TEST ONLY (the load-check script): use a fake client with the same models.generateContent shape. Never call it in app code. */
export function _setClientForTests(client) {
  clientPromise = Promise.resolve(client);
}

/** True when the key and the model are set AND the SDK loaded. Async because the SDK is imported lazily. */
export async function isConfigured() {
  return (await loadClient()) !== null;
}

/** API / network errors -> a short message for the user (never a stack trace, the key or the API's message). */
function friendlyError(err) {
  const status = err?.status;
  const name = err?.name ?? '';
  if (name === 'AbortError' || /Timeout/i.test(name)) return 'The assistant took too long to answer. Please try again.';
  if (name === 'TypeError' && !status) return "The assistant can't be reached right now. Please try again in a moment.";
  if (status === 429) return 'The assistant is busy right now. Please try again in a minute.';
  if (status === 401 || status === 403 || status === 404 || (status === 400 && /api key/i.test(err?.message ?? ''))) {
    return "The assistant isn't set up correctly on this server. Please tell the team.";
  }
  if (status === 400) return "I couldn't handle that message. Please rephrase it or start a new chat.";
  if (status >= 500) return 'The assistant is busy right now. Please try again in a minute.';
  return 'The assistant ran into a problem. Please try again.';
}

/** The answer text of a model turn: its text parts, without thought parts. (The SDK's .text getter warns on function calls.) */
const textOf = (content) =>
  (content?.parts ?? [])
    .filter((p) => typeof p.text === 'string' && !p.thought)
    .map((p) => p.text)
    .join('')
    .trim();

/** Our tool -> a Gemini function declaration. Our JSON Schema goes as is in parametersJsonSchema; no inputs = no schema. */
function declarationOf(tool) {
  const hasParams = Object.keys(tool.input.properties ?? {}).length > 0;
  return { name: tool.name, description: tool.description, ...(hasParams && { parametersJsonSchema: tool.input }) };
}

/**
 * One chat turn: the model may call this user's tools for up to maxToolRounds rounds.
 *   messages: [{ role: 'user' | 'assistant', content: string }] (checked by the controller; the last one is 'user')
 */
export async function runConversation({ user, messages, requestNo = null }) {
  const client = await loadClient();
  const toolsUsed = [];
  const actions = [];
  const cards = [];
  const usage = { input: 0, output: 0 };
  if (!client) return { text: "The assistant isn't set up on this server yet.", actions, cards, toolsUsed, usage };

  const declarations = toolsFor(user).map(declarationOf);
  const config = {
    systemInstruction: buildSystemPrompt(user),
    maxOutputTokens: assistantConfig.maxTokens,
    automaticFunctionCalling: { disable: true },
    ...(declarations.length && { tools: [{ functionDeclarations: declarations }] }),
  };
  const contents = messages.map((m) => ({ role: m.role === 'assistant' ? 'model' : 'user', parts: [{ text: m.content }] }));

  try {
    for (let round = 0; ; round += 1) {
      const response = await client.models.generateContent({ model: assistantConfig.model, contents, config });
      usage.input += response.usageMetadata?.promptTokenCount ?? 0;
      usage.output += response.usageMetadata?.candidatesTokenCount ?? 0;

      const turn = response.candidates?.[0]?.content;
      const calls = response.functionCalls ?? [];
      if (calls.length === 0) {
        return { text: textOf(turn) || "I don't have an answer for that.", actions, cards, toolsUsed, usage };
      }
      if (round >= assistantConfig.maxToolRounds) {
        return { text: textOf(turn) || 'That needed too many steps. Please ask a narrower question.', actions, cards, toolsUsed, usage };
      }

      const parts = [];
      for (const call of calls) {
        toolsUsed.push(call.name);
        const result = await runTool(call.name, call.args ?? {}, user, { requestNo, lastUserMessage: messages.at(-1)?.content ?? '' });
        if (!result.error) {
          actions.push(...(result.actions ?? []));
          cards.push(...(result.cards ?? []));
        }
        parts.push({
          functionResponse: {
            ...(call.id && { id: call.id }),
            name: call.name,
            response: result.error ? { error: result.error } : { output: result },
          },
        });
      }
      // the model's turn goes back UNCHANGED (its parts can carry thought signatures the model needs)
      contents.push(turn ?? { role: 'model', parts: calls.map((c) => ({ functionCall: c })) }, { role: 'user', parts });
    }
  } catch (err) {
    console.error(`[assistant] model API error: ${err?.name ?? 'Error'}${err?.status ? ` ${err.status}` : ''}`); // no message body
    return { text: friendlyError(err), actions, cards, toolsUsed, usage, failed: true };
  }
}
