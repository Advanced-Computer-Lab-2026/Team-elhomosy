import { assistantConfig } from './config.js';
import { buildSystemPrompt } from './systemPrompt.js';
import { runTool, toolsFor } from './registry.js';
import { inputSchemaFor } from './contracts.js';
import { replaceKnownPaths } from './tools/system/pages.js';

/**
 * "Hey Slotify" model client (Google Gemini through @google/genai). Provider-neutral exports:
 *   isConfigured()                      async: true only with GEMINI_API_KEY + ASSISTANT_MODEL + the package installed
 *   runConversation({ user, messages }) -> { text, actions, cards, toolsUsed, usage: { input, output } }, never throws
 *
 * The SDK is imported LAZILY on the first call, so the app starts without the key, the model or even the package.
 * Function calling is done by hand (automatic function calling is off), so EVERY call goes through registry.runTool.
 * Overload handling (callModel): each MODEL CALL is retried on 503 / 500 / 429 (up to 2 more times, ~1s then ~3s plus a
 * little jitter) within the timeout, then the optional ASSISTANT_FALLBACK_MODEL is tried once (503 / 429 only). Retries
 * wrap the model call only: tools never run twice. Errors are logged with status, attempt, model and Google's message
 * (safeErrorText: key masked, the user's text removed); never the key, the system prompt or the user's text.
 */

const TIMEOUT_MS = 30_000;
const RETRY_STATUSES = [503, 500, 429];
const FALLBACK_STATUSES = [503, 429];
const BACKOFF_MS = [1000, 3000];
const MAX_JITTER_MS = 300;
const MIN_ATTEMPT_MS = 2000; // a retry is only worth it with at least this much time left for the attempt

// TEST ONLY hooks (the load-check script): a fake clock, sleep and budget. Never call these in app code.
let now = () => Date.now();
let sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
let budgetMs = TIMEOUT_MS;
export function _setTimingForTests({ clock, wait, budget } = {}) {
  now = clock ?? (() => Date.now());
  sleep = wait ?? ((ms) => new Promise((resolve) => setTimeout(resolve, ms)));
  budgetMs = budget ?? TIMEOUT_MS;
}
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

/**
 * The model API's own error text for the SERVER LOG only (never sent to the user): the first 300 characters of
 * error.message, with the API key masked (the configured key, anything shaped like a Google key "AIza...", and key=...
 * parameters) and, as a safety net, the user's latest text replaced if the message happens to repeat it. The system
 * prompt is never logged.
 */
export function safeErrorText(err, userText = '') {
  let text = String(err?.message ?? '');
  if (!text) return '';
  if (assistantConfig.apiKey) text = text.split(assistantConfig.apiKey).join('***');
  text = text.replace(/AIza[0-9A-Za-z_-]{20,}/g, '***').replace(/([?&]key=)[^&\s"']+/gi, '$1***');
  const said = String(userText ?? '').trim();
  if (said.length >= 8) text = text.split(said).join('[user text]');
  return text.replace(/\s+/g, ' ').trim().slice(0, 300);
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

/**
 * ONE model call with retries: the main model up to 3 attempts (retry on 503 / 500 / 429 with ~1s, ~3s backoff + jitter),
 * then, on 503 / 429, the fallback model once if ASSISTANT_FALLBACK_MODEL is set. Everything stays within budgetMs
 * (30s) measured from the first attempt; each attempt gets what is left as its own timeout. 400 / 401 / 403 / 404,
 * timeouts and network errors are never retried. One log line per failed attempt. Throws the last error.
 */
async function callModel(client, { contents, config }, userText) {
  const start = now();
  const left = () => budgetMs - (now() - start);
  const plan = [
    ...[0, 1, 2].map((i) => ({ model: assistantConfig.model, attempt: i + 1, of: 3, wait: i === 0 ? 0 : BACKOFF_MS[i - 1] })),
    ...(assistantConfig.fallbackModel && assistantConfig.fallbackModel !== assistantConfig.model ? [{ model: assistantConfig.fallbackModel, attempt: 1, of: 1, wait: 0, fallback: true }] : []),
  ];
  let lastErr = null;
  for (const step of plan) {
    if (lastErr) {
      const status = lastErr.status;
      if (step.fallback ? !FALLBACK_STATUSES.includes(status) : !RETRY_STATUSES.includes(status)) break;
      const wait = step.wait ? step.wait + Math.floor(Math.random() * MAX_JITTER_MS) : 0;
      if (left() - wait < MIN_ATTEMPT_MS) break; // it would not fit in the timeout
      if (wait) await sleep(wait);
    }
    try {
      return await client.models.generateContent({ model: step.model, contents, config: { ...config, httpOptions: { timeout: Math.max(1, left()) } } });
    } catch (err) {
      lastErr = err;
      const why = safeErrorText(err, userText);
      console.error(
        `[assistant] model call failed: ${err?.status ?? err?.name ?? 'Error'} attempt ${step.attempt}/${step.of} model=${step.model}${step.fallback ? ' (fallback)' : ''}${why ? `: ${why}` : ''}`
      );
      if (!(err?.status && RETRY_STATUSES.includes(err.status))) break; // 4xx, timeout, network: never retried
    }
  }
  throw lastErr;
}

/** The answer text of a model turn: its text parts, without thought parts. (The SDK's .text getter warns on function calls.) */
const textOf = (content) =>
  (content?.parts ?? [])
    .filter((p) => typeof p.text === 'string' && !p.thought)
    .map((p) => p.text)
    .join('')
    .trim();

/** Our tool -> a Gemini function declaration, with THIS user's schema (inputFor). No inputs = no schema. */
function declarationOf(tool, user) {
  const schema = inputSchemaFor(tool, user);
  const hasParams = Object.keys(schema.properties ?? {}).length > 0;
  return { name: tool.name, description: tool.description, ...(hasParams && { parametersJsonSchema: schema }) };
}

/** At most ONE auto action per reply (the first); a later one keeps its button but loses `auto`. */
export function oneAutoAction(actions) {
  let seen = false;
  return actions.map((a) => {
    if (a.auto !== true) return a;
    if (!seen) {
      seen = true;
      return a;
    }
    const { auto, ...rest } = a; // eslint-disable-line no-unused-vars
    return rest;
  });
}

/**
 * The reply as sent: raw paths of this user's pages become page names (pages.js), one auto action at most, and (phase 4)
 *   steps   the LAST proposal's steps of this reply (a new proposal replaces the pending one), for the panel to play
 *   events  'refresh' after a confirm that saved (pages refetch), 'reset' after a cancel or a refused confirm (pages drop
 *           the assistant's filled values)
 */
const finish = ({ steps, events, ...reply }, user) => ({
  ...reply,
  text: replaceKnownPaths(reply.text, user),
  actions: oneAutoAction(reply.actions),
  ...(steps?.length && { steps }),
  ...(events?.length && { events: [...new Set(events)] }),
});

/** The page event a confirm / cancel call leads to (phase 4), or null. */
export function eventOf(name, result) {
  if (name === 'confirm_pending_action') return result?.data?.confirmed === true && !result.error ? 'refresh' : 'reset';
  if (name === 'cancel_pending_action') return 'reset';
  return null;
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
  const events = [];
  let steps = null;
  const usage = { input: 0, output: 0 };
  if (!client) return { text: "The assistant isn't set up on this server yet.", actions, cards, toolsUsed, usage };

  const declarations = toolsFor(user).map((t) => declarationOf(t, user));
  const config = {
    systemInstruction: buildSystemPrompt(user),
    maxOutputTokens: assistantConfig.maxTokens,
    // Gemini 3 thinks at 'high' by default, which often ran past the 30s limit (504). 'low' answers fast; the app computes every number.
    thinkingConfig: { thinkingLevel: 'low' },
    automaticFunctionCalling: { disable: true },
    ...(declarations.length && { tools: [{ functionDeclarations: declarations }] }),
  };
  const contents = messages.map((m) => ({ role: m.role === 'assistant' ? 'model' : 'user', parts: [{ text: m.content }] }));
  // DEV ONLY (ASSISTANT_DEV_TOOLS=true): how much is sent to the model with every call, once per chat request (sizes only)
  if (assistantConfig.devTools) {
    const promptChars = config.systemInstruction.length;
    const toolChars = JSON.stringify(config.tools ?? []).length;
    console.info(`[assistant] dev: tool declarations=${declarations.length} system prompt≈${promptChars} chars, tools≈${toolChars} chars, total≈${promptChars + toolChars} chars`);
  }

  try {
    for (let round = 0; ; round += 1) {
      // retries / fallback happen INSIDE this one model call; the tools of a reply run once, below
      const response = await callModel(client, { contents, config }, messages.at(-1)?.content);
      usage.input += response.usageMetadata?.promptTokenCount ?? 0;
      usage.output += response.usageMetadata?.candidatesTokenCount ?? 0;

      const turn = response.candidates?.[0]?.content;
      const calls = response.functionCalls ?? [];
      if (calls.length === 0) {
        return finish({ text: textOf(turn) || "I don't have an answer for that.", actions, cards, steps, events, toolsUsed, usage }, user);
      }
      if (round >= assistantConfig.maxToolRounds) {
        return finish({ text: textOf(turn) || 'That needed too many steps. Please ask a narrower question.', actions, cards, steps, events, toolsUsed, usage }, user);
      }

      const parts = [];
      for (const call of calls) {
        toolsUsed.push(call.name);
        const result = await runTool(call.name, call.args ?? {}, user, { requestNo, lastUserMessage: messages.at(-1)?.content ?? '' });
        if (!result.error) {
          actions.push(...(result.actions ?? []));
          cards.push(...(result.cards ?? []));
          if (result.steps) steps = result.steps; // only proposal tools have steps (registry)
        }
        const event = eventOf(call.name, result);
        if (event) events.push(event);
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
    console.error(`[assistant] model API error: ${err?.name ?? 'Error'}${err?.status ? ` ${err.status}` : ''} (after retries)`); // the attempts were logged above
    return { ...finish({ text: friendlyError(err), actions, cards, steps, events, toolsUsed, usage }, user), failed: true };
  }
}
