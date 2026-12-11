import { ApiError } from '../utils/ApiError.js';
import { requireActiveAdvisor } from '../middleware/auth.js';
import { AUTO_OPEN_TOOL, capResult, inputSchemaFor, validateInput, validateResult } from './contracts.js';
import studentTools from './tools/student/index.js';
import staffTools from './tools/staff/index.js';
import systemTools from './tools/system/index.js';
import openPageTools from './tools/system/openPage.js';
import { stepTargetProblems } from './tools/system/pages.js';

/**
 * "Hey Slotify" tool registry: every tool the assistant may call, and the ONE place that checks who may run it.
 * Students' tools: tools/student (Person A). Staff tools: tools/staff (Person B). Both default-export arrays of defineTool().
 */

const ALL_TOOLS = [...studentTools, ...staffTools, ...systemTools, ...openPageTools];
const BY_NAME = new Map();
for (const tool of ALL_TOOLS) {
  if (!tool?.name || typeof tool.run !== 'function') throw new Error('Assistant registry: every tool must come from defineTool()');
  if (BY_NAME.has(tool.name)) throw new Error(`Assistant registry: two tools are named "${tool.name}"`);
  BY_NAME.set(tool.name, tool);
}

/**
 * Is this advisor still in the advising system (Module 5, req 12)? Runs the requireActiveAdvisor middleware itself
 * (middleware/auth.js), so the rule lives in ONE place: it calls next(error) for a removed advisor.
 */
function isActiveAdvisor(user) {
  let blocked = false;
  requireActiveAdvisor({ user }, null, (err) => {
    blocked = Boolean(err);
  });
  return !blocked;
}

const INACTIVE_ADVISOR = 'Your advisor access is not active';

/**
 * Why this user can't run this tool, or null when they can:
 *   role not in tool.roles / (students) studentType not in tool.studentTypes -> 'role'
 *   an advisor removed from the advising system, on a tool for advisors      -> 'inactive_advisor'
 * Coordinators and admins are never affected by the advisor rule.
 */
function denial(tool, user) {
  if (!user || !tool.roles.includes(user.role)) return 'role';
  if (user.role === 'student' && tool.studentTypes && !tool.studentTypes.includes(user.student?.studentType)) return 'role';
  if (user.role === 'advisor' && !isActiveAdvisor(user)) return 'inactive_advisor';
  return null;
}

const allowed = (tool, user) => denial(tool, user) === null;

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
export async function runTool(name, input, user, ctx = {}) {
  const tool = getTool(name);
  if (!tool) return fail(404, `There is no tool called ${name}`);
  const denied = denial(tool, user);
  if (denied === 'inactive_advisor') return fail(403, INACTIVE_ADVISOR);
  if (denied) return fail(403, 'This tool is not available for your account');

  const value = input ?? {};
  let schema;
  try {
    schema = inputSchemaFor(tool, user);
  } catch {
    console.error(`[assistant] tool ${name} has a bad input schema for this user`);
    return fail(500, 'Something went wrong running that tool');
  }
  const problems = validateInput(schema, value);
  if (problems.length) return fail(400, `Invalid input: ${problems.slice(0, 5).join('; ')}`);

  let result;
  try {
    result = await tool.run(value, user, ctx);
  } catch (err) {
    if (err instanceof ApiError) return fail(err.statusCode, err.message);
    console.error(`[assistant] tool ${name} failed: ${err?.name ?? 'Error'}`); // no message text: it could hold user data
    return fail(500, 'Something went wrong running that tool');
  }

  // steps ("watch it fill it in") only from proposal tools, and only with targets of the pages they open
  const bad = validateResult(result);
  if (result?.steps !== undefined) {
    if (!tool.proposal) bad.push('only proposal tools may return steps');
    else if (!bad.length) bad.push(...stepTargetProblems(user, result.steps));
  }
  if (bad.length) {
    console.error(`[assistant] tool ${name} returned a bad result: ${bad.slice(0, 3).join('; ')}`);
    return fail(500, 'Something went wrong running that tool');
  }
  // auto: true (the panel plays it by itself) is allowed ONLY on open_page's action: stripped from every other tool's,
  // including actions confirm_pending_action passes through
  const capped = capResult(result);
  if (name !== AUTO_OPEN_TOOL && capped.actions?.some((a) => 'auto' in a)) {
    capped.actions = capped.actions.map(({ auto, ...rest }) => rest); // eslint-disable-line no-unused-vars
  }
  return capped;
}
