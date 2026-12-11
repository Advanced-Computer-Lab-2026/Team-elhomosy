import { ROLE_VALUES, STUDENT_TYPE_VALUES } from '../constants/enums.js';

/**
 * "Hey Slotify" contracts: the ONE shape every tool, result, action and card follows.
 * Person A owns this file; Person B (staff tools) only imports it. Change it only by agreement.
 *
 *   import { defineTool, CARD } from '../../contracts.js';
 *   export default defineTool({
 *     name: 'student_current_term',
 *     description: 'The current term and its deadlines',
 *     roles: ['student'],
 *     studentTypes: ['normal', 'advising'],   // optional, students only
 *     input: { type: 'object', properties: {}, additionalProperties: false },
 *     run: async (input, user) => ({ summary: '...', data: { ... }, actions: [...], cards: [...] }),
 *   });
 */

// ---------------------------------------------------------------- tools

/** A tool name starts with who it is for. */
export const TOOL_PREFIXES = Object.freeze(['student_', 'normal_', 'advising_', 'advisor_', 'coordinator_', 'admin_', 'staff_']);
/**
 * The two confirm-by-yes tools (tools/system): the only names allowed without a role prefix. confirm_pending_action is
 * the only tool that can make a change happen, and only through actions/store.js confirmPending (every check is there).
 */
export const SYSTEM_TOOL_NAMES = Object.freeze(['confirm_pending_action', 'cancel_pending_action', 'open_page']);
/** The ONLY tool whose open action may carry auto: true (the panel plays it by itself); registry.runTool strips it from all others. */
export const AUTO_OPEN_TOOL = 'open_page';
const NAME_REGEX = /^[a-z][a-z0-9]*(_[a-z0-9]+)+$/; // snake_case, at least two words
const MAX_NAME = 64; // the model API's function-name limit

/**
 * @typedef {Object} Tool
 * @property {string}   name           snake_case, starts with one of TOOL_PREFIXES
 * @property {string}   description    what the model reads to pick the tool
 * @property {string[]} roles          subset of 'student' | 'advisor' | 'coordinator' | 'admin'
 * @property {string[]} [studentTypes] subset of 'normal' | 'advising' (students only; omitted = both)
 * @property {Object}   input          JSON Schema of the input (type 'object'); see validateInput for the supported keywords
 * @property {(input: Object, user: Object, ctx?: { requestNo?: number, lastUserMessage?: string }) => Promise<Result>} run
 *   read-only: a tool NEVER changes data. A proposal tool may record a pending action (actions/store.js createPending,
 *   in memory); only confirm_pending_action can run one, after the user's clear yes in their very next message.
 */

/** Checks a tool's shape and returns it (frozen). Throws at startup, so a bad tool never reaches a user. */
export function defineTool(spec) {
  const where = `Assistant tool "${spec?.name ?? '?'}"`;
  if (!spec || typeof spec !== 'object') throw new Error('defineTool needs an object');
  const { name, description, roles, studentTypes, input, inputFor, proposal, run } = spec;

  if (typeof name !== 'string' || !NAME_REGEX.test(name) || name.length > MAX_NAME) {
    throw new Error(`${where}: the name must be snake_case (e.g. student_current_term), at most ${MAX_NAME} characters`);
  }
  if (!SYSTEM_TOOL_NAMES.includes(name) && !TOOL_PREFIXES.some((p) => name.startsWith(p))) {
    throw new Error(`${where}: the name must start with one of ${TOOL_PREFIXES.join(', ')}`);
  }
  if (typeof description !== 'string' || !description.trim()) throw new Error(`${where}: a description is required`);
  if (!Array.isArray(roles) || roles.length === 0 || roles.some((r) => !ROLE_VALUES.includes(r))) {
    throw new Error(`${where}: roles must be a non-empty subset of ${ROLE_VALUES.join(', ')}`);
  }
  if (studentTypes !== undefined) {
    if (!roles.includes('student')) throw new Error(`${where}: studentTypes only applies to tools for students`);
    if (!Array.isArray(studentTypes) || studentTypes.length === 0 || studentTypes.some((t) => !STUDENT_TYPE_VALUES.includes(t))) {
      throw new Error(`${where}: studentTypes must be a non-empty subset of ${STUDENT_TYPE_VALUES.join(', ')}`);
    }
  }
  if (!input || typeof input !== 'object' || input.type !== 'object') {
    throw new Error(`${where}: input must be a JSON Schema object ({ type: 'object', properties: {...} })`);
  }
  const schemaProblem = checkSchema(input, 'input');
  if (schemaProblem) throw new Error(`${where}: ${schemaProblem}`);
  if (typeof run !== 'function' || run.constructor?.name !== 'AsyncFunction') throw new Error(`${where}: run must be an async function`);
  // optional inputFor(user) -> a per-user input schema (e.g. an enum of the pages THIS user may open); checked per call
  if (inputFor !== undefined && typeof inputFor !== 'function') throw new Error(`${where}: inputFor must be a function (user) => schema`);
  // optional proposal: true = a confirm-by-yes proposal tool; ONLY these may return `steps` ("watch it fill it in")
  if (proposal !== undefined && proposal !== true) throw new Error(`${where}: proposal must be true when given`);

  return Object.freeze({ name, description: description.trim(), roles: [...roles], studentTypes: studentTypes ? [...studentTypes] : undefined, input, ...(inputFor && { inputFor }), ...(proposal && { proposal: true }), run });
}

// ---------------------------------------------------------------- input validation (a small JSON Schema subset)

const SUPPORTED = new Set([
  'type', 'properties', 'required', 'additionalProperties', 'enum', 'items', 'description',
  'minLength', 'maxLength', 'pattern', 'minimum', 'maximum', 'minItems', 'maxItems', 'default',
]);
const TYPES = new Set(['object', 'string', 'number', 'integer', 'boolean', 'array']);

/** A schema keyword the validator doesn't know would be ignored silently, so it is refused at startup. */
function checkSchema(schema, path) {
  if (!schema || typeof schema !== 'object') return `${path} must be a schema object`;
  for (const key of Object.keys(schema)) if (!SUPPORTED.has(key)) return `${path} uses "${key}", which the assistant's validator does not support`;
  if (!TYPES.has(schema.type)) return `${path}.type must be one of ${[...TYPES].join(', ')}`;
  if (schema.properties) {
    for (const [k, sub] of Object.entries(schema.properties)) {
      const problem = checkSchema(sub, `${path}.${k}`);
      if (problem) return problem;
    }
  }
  if (schema.items) return checkSchema(schema.items, `${path}[]`);
  return null;
}

/**
 * Checks a value against a schema (the subset above). Returns a list of readable problems ([] = valid).
 * Supported: type, properties, required, additionalProperties: false, enum, items, minLength / maxLength / pattern,
 * minimum / maximum, minItems / maxItems.
 */
export function validateInput(schema, value, path = 'input') {
  const problems = [];
  const t = schema.type;
  const typeOk =
    t === 'object' ? value !== null && typeof value === 'object' && !Array.isArray(value)
      : t === 'array' ? Array.isArray(value)
        : t === 'integer' ? Number.isInteger(value)
          : t === 'number' ? typeof value === 'number' && Number.isFinite(value)
            : typeof value === t;
  if (!typeOk) return [`${path} must be ${t === 'integer' ? 'a whole number' : `a${/^[aeiou]/.test(t) ? 'n' : ''} ${t}`}`];

  if (schema.enum && !schema.enum.includes(value)) problems.push(`${path} must be one of ${schema.enum.join(', ')}`);
  if (t === 'string') {
    if (schema.minLength !== undefined && value.length < schema.minLength) problems.push(`${path} must have at least ${schema.minLength} characters`);
    if (schema.maxLength !== undefined && value.length > schema.maxLength) problems.push(`${path} must have at most ${schema.maxLength} characters`);
    if (schema.pattern && !new RegExp(schema.pattern).test(value)) problems.push(`${path} has the wrong format`);
  }
  if (t === 'number' || t === 'integer') {
    if (schema.minimum !== undefined && value < schema.minimum) problems.push(`${path} must be at least ${schema.minimum}`);
    if (schema.maximum !== undefined && value > schema.maximum) problems.push(`${path} must be at most ${schema.maximum}`);
  }
  if (t === 'array') {
    if (schema.minItems !== undefined && value.length < schema.minItems) problems.push(`${path} needs at least ${schema.minItems} items`);
    if (schema.maxItems !== undefined && value.length > schema.maxItems) problems.push(`${path} allows at most ${schema.maxItems} items`);
    if (schema.items) value.forEach((v, i) => problems.push(...validateInput(schema.items, v, `${path}[${i}]`)));
  }
  if (t === 'object') {
    const props = schema.properties ?? {};
    for (const key of schema.required ?? []) if (value[key] === undefined) problems.push(`${path}.${key} is required`);
    for (const [key, v] of Object.entries(value)) {
      if (props[key]) problems.push(...validateInput(props[key], v, `${path}.${key}`));
      else if (schema.additionalProperties === false) problems.push(`${path}.${key} is not allowed`);
    }
  }
  return problems;
}

// ---------------------------------------------------------------- results, actions, cards

/** Lists in a result (data arrays and list-like cards) are cut to this many items. */
export const LIST_CAP = 25;

/**
 * @typedef {Object} Result   what run() returns
 * @property {string}   summary   one or two sentences the model builds its answer from
 * @property {Object}   data      the facts (every number in the answer must come from here)
 * @property {Action[]} [actions] buttons under the answer
 * @property {Card[]}   [cards]   rich blocks under the answer
 */

export const ACTION_TYPES = Object.freeze({ OPEN: 'open', PREFILL: 'prefill' });
/**
 * @typedef {{ type: 'open', label: string, to: string, highlight?: string }} OpenAction      go to an app page ("/my-schedule");
 *          highlight = the target id the panel points at once the page is open (a page's data-assist="<id>", see
 *          frontend/src/assistant/targets.md): lowercase letters, digits, "." and "-", at most 80 characters
 * @typedef {{ type: 'prefill', label: string, to: string, prefill: { field: string, value: string } }} PrefillAction
 *          go to a page and fill one field (e.g. a drafted note); the USER reviews and submits it
 * @typedef {OpenAction | PrefillAction} Action
 */

export const CARD = Object.freeze({
  WORK_QUEUE: 'workQueue',
  LIST: 'list',
  STUDENT_BRIEF: 'studentBrief',
  DRAFT_TEXT: 'draftText',
  CHECKLIST: 'checklist',
  STAT: 'stat',
  GPA_CALCULATOR: 'gpaCalculator',
  COURSE_PLAN: 'coursePlan',
  CONFIRM_ACTION: 'confirmAction',
});
export const CARD_TYPES = Object.freeze(Object.values(CARD));
/**
 * Every card is { type, title?, ...fields }. Fields per type (the frontend renders these):
 * @typedef {{ id: string, type: string, title: string, detail: string, student?: { _id?: string, name?: string, studentId?: string },
 *   reference?: string, waitingSince?: string, waitingDays?: number, dueDate?: string, priority: 'high'|'normal'|'low',
 *   reason: string, link: { label: string, to: string } }} WorkItem
 *   One thing waiting for a staff member (Person B's work queue). reason = why it is in the queue / its priority, in
 *   plain words; link.to is an app path. Dates are ISO strings.
 * @typedef {{ type: 'workQueue', title?: string, role: 'advisor'|'coordinator'|'admin', items: WorkItem[], total: number }} WorkQueueCard
 *   items is capped at LIST_CAP (25); total = how many there are in all. Validation only checks that items is an array.
 * @typedef {{ type: 'list', title?: string, items: { label: string, detail?: string, to?: string, highlight?: string, status?: string }[], total?: number }} ListCard
 *   highlight (optional, any item / card / work-queue link with a `to`): the target id to point at on that page
 * @typedef {{ type: 'studentBrief', title?: string, student: { name: string, studentId: string, major?: string, semester?: number, gpa?: number, status?: string }, facts?: { label: string, value: string }[], to?: string }} StudentBriefCard
 * @typedef {{ type: 'draftText', title?: string, text: string, field?: string, to?: string }} DraftTextCard   always a DRAFT the user edits
 * @typedef {{ type: 'checklist', title?: string, items: { label: string, done: boolean, detail?: string }[] }} ChecklistCard
 * @typedef {{ type: 'stat', title?: string, items: { label: string, value: string|number, hint?: string, tone?: string }[] }} StatCard
 * @typedef {{ type: 'gpaCalculator', title?: string, currentGpa: number|null, hours: number, target?: number, neededAverage?: number|null,
 *   outcome?: 'reachable'|'already_safe'|'impossible', resultingGpa?: number|null, bestGpa?: number|null,
 *   courses: { code: string, creditHours: number, grade?: string, suggested?: string, locked?: boolean }[] }} GpaCalculatorCard
 *   GPA coach: grade = a grade the student gave (locked: true); suggested = the minimum grade the coach suggests.
 *   GUC scale, lower is better. bestGpa only when the outcome is 'impossible' (the best reachable GPA).
 * @typedef {{ type: 'confirmAction', actionId: string, title: string, summary: string,
 *   changes: { label: string, before: string, after: string }[], expiresAt: string }} ConfirmActionCard
 *   A PROPOSED change (confirm-by-yes): nothing has happened. No button: the user answers in the chat ("yes" saves).
 * @typedef {{ type: 'coursePlan', title?: string, target?: string, estimated?: boolean, allowance?: number, semester?: number,
 *   estimateLabel?: string,
 *   terms: { label: string, hours: number, allowance?: number,
 *     courses: { code: string, name?: string, creditHours: number, kind?: 'course'|'elective'|'bachelor', why?: string[],
 *       warnings?: string[], estimate?: { difficulty: string, project: string|null, heavyContent: number|null, toughest: boolean,
 *         timeConsuming: boolean, notes: string|null, label: string }|null }[],
 *     warnings?: string[], info?: string[],
 *     bachelorHumanities?: { code: string, name?: string, creditHours: number, estimatedCost: number, label: string }[],
 *     leftOut?: { code: string, reason: string }[] }[],
 *   leftOut?: { code: string, name?: string, reason: string }[], extraHours?: Object, notes?: string[] }} CoursePlanCard
 *   Course planner: each entry of terms is a BUNDLE ("Fastest to graduate", "Balanced", "Lighter load") for the target term;
 *   hours = allowance hours (the bachelor project and core courses count; humanities with the project are extra hours,
 *   listed in bachelorHumanities with their estimated cost in EGP, never added). warnings = "Be careful: ..." and estimate
 *   = STUDENT ESTIMATES (never official; they never remove a course). estimated = the term has no offerings yet. Always a
 *   SUGGESTION.
 */

/** gpaCalculator outcomes (GPA coach). */
export const GPA_OUTCOMES = Object.freeze(['reachable', 'already_safe', 'impossible']);

const CARD_LIST_FIELDS = { confirmAction: 'changes', workQueue: 'items', list: 'items', checklist: 'items', stat: 'items', gpaCalculator: 'courses', coursePlan: 'terms' };

const isPlainObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const isAppPath = (to) => typeof to === 'string' && to.startsWith('/') && !to.startsWith('//');

/** A "take me there and show me" target id: <page>.<thing>[.<id>], lowercase (frontend/src/assistant/targets.md). */
export const HIGHLIGHT_REGEX = /^[a-z0-9.-]{1,80}$/;
export const isHighlightId = (id) => typeof id === 'string' && HIGHLIGHT_REGEX.test(id);

/**
 * Problems with the optional `highlight` of something that links somewhere (an open action, a card item, a work-queue
 * item's link, a card): it must be a valid id and needs a `to` next to it.
 */
function highlightProblems(obj, where) {
  if (!isPlainObject(obj) || obj.highlight === undefined) return [];
  const out = [];
  if (!isHighlightId(obj.highlight)) out.push(`${where}.highlight must be lowercase letters, digits, "." or "-" (at most 80)`);
  if (!isAppPath(obj.to)) out.push(`${where}.highlight needs an app path in ${where}.to`);
  return out;
}

/** Checks a run() result. Returns a list of problems ([] = valid). The registry refuses an invalid result. */
// ---------------------------------------------------------------- steps ("watch it fill it in", phase 4)

/**
 * A proposal's steps, played in order by the panel (frontend driver/playSteps.js):
 *   { op: 'open', to, highlight? }   go to an app page (playOpen)
 *   { op: 'highlight', target }      glide to a target and ring it
 *   { op: 'fill', target, value }    glide to the target, then the page's OWN filler puts value into its unsaved draft
 * Shape only here; registry.runTool checks that every target exists on that page (tools/system/pages.js) and that the tool
 * is a proposal tool.
 */
export const STEP_OPS = Object.freeze(['open', 'highlight', 'fill']);
export const MAX_STEPS = 30;
const MAX_FILL_BYTES = 4096;
const MAX_FILL_DEPTH = 3;
const STEP_KEYS = { open: ['op', 'to', 'highlight'], highlight: ['op', 'target'], fill: ['op', 'target', 'value'] };

/** A fill value is plain JSON: a string, or arrays / plain objects of strings, numbers, booleans and null, <= 3 deep, <= 4 KB. */
function jsonSafe(v, depth = 0) {
  if (v === null || typeof v === 'string' || typeof v === 'boolean' || (typeof v === 'number' && Number.isFinite(v))) return true;
  if (depth >= MAX_FILL_DEPTH) return false;
  if (Array.isArray(v)) return v.every((x) => jsonSafe(x, depth + 1));
  return isPlainObject(v) && Object.getPrototypeOf(v) === Object.prototype && Object.values(v).every((x) => jsonSafe(x, depth + 1));
}

export function stepProblems(steps) {
  if (!Array.isArray(steps)) return ['steps must be an array'];
  if (steps.length === 0 || steps.length > MAX_STEPS) return [`steps must have 1 to ${MAX_STEPS} items`];
  const out = [];
  steps.forEach((s, i) => {
    const where = `steps[${i}]`;
    if (!isPlainObject(s) || !STEP_OPS.includes(s.op)) return out.push(`${where}.op must be one of ${STEP_OPS.join(', ')}`);
    const extra = Object.keys(s).filter((k) => !STEP_KEYS[s.op].includes(k));
    if (extra.length) out.push(`${where} has unknown keys: ${extra.join(', ')}`);
    if (s.op === 'open') {
      if (!isAppPath(s.to)) out.push(`${where}.to must be an app path`);
      if (s.highlight !== undefined && !isHighlightId(s.highlight)) out.push(`${where}.highlight must be a target id`);
    } else if (!isHighlightId(s.target)) out.push(`${where}.target must be a target id`);
    if (s.op === 'fill') {
      if (!(typeof s.value === 'string' || Array.isArray(s.value) || isPlainObject(s.value)) || !jsonSafe(s.value)) out.push(`${where}.value must be a string or plain JSON (<= ${MAX_FILL_DEPTH} deep)`);
      else if (JSON.stringify(s.value).length > MAX_FILL_BYTES) out.push(`${where}.value is too big`);
    }
  });
  if (steps[0]?.op !== 'open') out.push('steps must start with an open step');
  return out;
}

export function validateResult(result) {
  const problems = [];
  if (!isPlainObject(result)) return ['the result must be an object { summary, data }'];
  if (typeof result.summary !== 'string' || !result.summary.trim()) problems.push('summary must be a non-empty string');
  if (!isPlainObject(result.data)) problems.push('data must be an object');

  if (result.actions !== undefined) {
    if (!Array.isArray(result.actions)) problems.push('actions must be an array');
    else result.actions.forEach((a, i) => {
      if (!isPlainObject(a) || !Object.values(ACTION_TYPES).includes(a.type)) problems.push(`actions[${i}].type must be open or prefill`);
      else {
        if (typeof a.label !== 'string' || !a.label.trim()) problems.push(`actions[${i}].label is required`);
        if (!isAppPath(a.to)) problems.push(`actions[${i}].to must be an app path like /my-schedule`);
        if (a.type === ACTION_TYPES.PREFILL && !(isPlainObject(a.prefill) && typeof a.prefill.field === 'string' && typeof a.prefill.value === 'string')) {
          problems.push(`actions[${i}].prefill must be { field, value } (strings)`);
        }
        if (a.auto !== undefined && !(a.auto === true && a.type === ACTION_TYPES.OPEN)) problems.push(`actions[${i}].auto may only be true, on an open action`);
        if (a.type === ACTION_TYPES.PREFILL && a.highlight !== undefined) problems.push(`actions[${i}].highlight is only for open actions`);
        else problems.push(...highlightProblems(a, `actions[${i}]`));
      }
    });
  }
  if (result.steps !== undefined) problems.push(...stepProblems(result.steps));
  if (result.cards !== undefined) {
    if (!Array.isArray(result.cards)) problems.push('cards must be an array');
    else result.cards.forEach((c, i) => {
      if (!isPlainObject(c) || !CARD_TYPES.includes(c.type)) problems.push(`cards[${i}].type must be one of ${CARD_TYPES.join(', ')}`);
      else {
        const field = CARD_LIST_FIELDS[c.type];
        if (field && !Array.isArray(c[field])) problems.push(`cards[${i}] (${c.type}) needs an array "${field}"`);
        if (c.type === CARD.DRAFT_TEXT && typeof c.text !== 'string') problems.push(`cards[${i}] (draftText) needs "text"`);
        if (c.type === CARD.STUDENT_BRIEF && !isPlainObject(c.student)) problems.push(`cards[${i}] (studentBrief) needs "student"`);
        if (c.type === CARD.CONFIRM_ACTION && !(typeof c.actionId === 'string' && Array.isArray(c.changes) && typeof c.expiresAt === 'string')) {
          problems.push(`cards[${i}] (confirmAction) needs actionId, changes and expiresAt`);
        }
        // optional highlight targets: on the card (studentBrief / draftText `to`), on list / checklist items with `to`,
        // and on a work-queue item's link
        problems.push(...highlightProblems(c, `cards[${i}]`));
        if (field && Array.isArray(c[field])) {
          c[field].forEach((item, j) => {
            problems.push(...highlightProblems(item, `cards[${i}].${field}[${j}]`));
            if (isPlainObject(item?.link)) problems.push(...highlightProblems(item.link, `cards[${i}].${field}[${j}].link`));
          });
        }
        if (c.type === CARD.GPA_CALCULATOR && c.outcome !== undefined && !GPA_OUTCOMES.includes(c.outcome)) {
          problems.push(`cards[${i}] (gpaCalculator) outcome must be one of ${GPA_OUTCOMES.join(', ')}`);
        }
      }
    });
  }
  return problems;
}

/** Cuts every list in a (valid) result to LIST_CAP items: top-level data arrays and the list field of each card. */
export function capResult(result) {
  const cut = (list) => (Array.isArray(list) && list.length > LIST_CAP ? list.slice(0, LIST_CAP) : list);
  const data = Object.fromEntries(Object.entries(result.data).map(([k, v]) => [k, cut(v)]));
  const cards = result.cards?.map((c) => {
    const field = CARD_LIST_FIELDS[c.type];
    return field && Array.isArray(c[field]) && c[field].length > LIST_CAP ? { ...c, [field]: cut(c[field]), truncated: true } : c;
  });
  return { ...result, data, ...(cards && { cards }), ...(result.actions && { actions: result.actions }), ...(result.steps && { steps: result.steps }) };
}

/** The schema this user's input is checked against (and the model is offered): the tool's inputFor(user) or its input. */
export function inputSchemaFor(tool, user) {
  if (typeof tool.inputFor !== 'function') return tool.input;
  const schema = tool.inputFor(user);
  const problem = checkSchema(schema, 'input');
  if (problem || schema?.type !== 'object') throw new Error(`Assistant tool "${tool.name}": inputFor returned a bad schema`);
  return schema;
}
