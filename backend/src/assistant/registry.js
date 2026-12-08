import { ApiError } from '../utils/ApiError.js';
import { capResult, validateInput, validateResult } from './contracts.js';
import studentTools from './tools/student/index.js';
import staffTools from './tools/staff/index.js';

/**
 * "Hey Slotify" tool registry: every tool the assistant may call, and the ONE place that checks who may run it.
 * Students' tools: tools/student (Person A). Staff tools: tools/staff (Person B). Both default-export arrays of defineTool().
 */

const ALL_TOOLS = [...studentTools, ...staffTools];
const BY_NAME = new Map();
for (const tool of ALL_TOOLS) {
  if (!tool?.name || typeof tool.run !== 'function') throw new Error('Assistant registry: every tool must come from defineTool()');
  if (BY_NAME.has(tool.name)) throw new Error(`Assistant registry: two tools are named "${tool.name}"`);
  BY_NAME.set(tool.name, tool);
}

/** Can this user run this tool? Role first, then (students only) the student type when the tool limits it. */
function allowed(tool, user) {
  if (!user || !tool.roles.includes(user.role)) return false;
  if (user.role === 'student' && tool.studentTypes) return tool.studentTypes.includes(user.student?.studentType);
  return true;
}

/** The tools this user may use (what the model is offered). */
export const toolsFor = (user) => ALL_TOOLS.filter((t) => allowed(t, user));

export const getTool = (name) => BY_NAME.get(name) ?? null;

const fail = (status, message) => ({ error: { status, message } });

/**
 * Runs one tool for this user and returns its (checked, capped) result, or { error: { status, message } } so the model
 * can explain what went wrong. Never throws.
 *   404 no such tool · 403 not for this user's role / student type · 400 bad input · the tool's own ApiError
 *   500 the tool broke or returned a bad result (logged by tool name only)
 */
export async function runTool(name, input, user) {
  const tool = getTool(name);
  if (!tool) return fail(404, `There is no tool called ${name}`);
  if (!allowed(tool, user)) return fail(403, 'This tool is not available for your account');

  const value = input ?? {};
  const problems = validateInput(tool.input, value);
  if (problems.length) return fail(400, `Invalid input: ${problems.slice(0, 5).join('; ')}`);

  let result;
  try {
    result = await tool.run(value, user);
  } catch (err) {
    if (err instanceof ApiError) return fail(err.statusCode, err.message);
    console.error(`[assistant] tool ${name} failed: ${err?.name ?? 'Error'}`); // no message text: it could hold user data
    return fail(500, 'Something went wrong running that tool');
  }

  const bad = validateResult(result);
  if (bad.length) {
    console.error(`[assistant] tool ${name} returned a bad result: ${bad.slice(0, 3).join('; ')}`);
    return fail(500, 'Something went wrong running that tool');
  }
  return capResult(result);
}
