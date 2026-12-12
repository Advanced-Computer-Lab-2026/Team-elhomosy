import { PREFERENCE_KEYS, ScheduleTemplate, SchedulingPreference } from '../../models/index.js';
import { DAYS, GUC_SLOTS } from '../../constants/enums.js';
import { studyGroupLabel } from '../../controllers/m08-templates.controller.js';
import { findCurrentTerm, isDeadlinePassed } from '../../services/termDeadlines.js';

/**
 * "Hey Slotify" preferences helper (Person A, req 57). It VALIDATES preference items the model built from what the
 * student said and returns them in the page's wording; it NEVER saves. The student reviews them on Scheduling
 * preferences (prefill) and saves there.
 */

const DAY_KINDS = ['desiredDaysOff', 'avoidedDays', 'preferredDays'];
const RANGE_KINDS = ['avoidedTimeRanges', 'preferredTimeRanges'];

/** Copy of KIND_TITLE in frontend/src/modules/m08-templates/preferences.js; keep in sync. */
export const KIND_TITLE = Object.freeze({
  desiredDaysOff: 'Days off',
  avoidedDays: 'Avoided days',
  preferredDays: 'Preferred days',
  avoidedTimeRanges: 'Avoided times',
  preferredTimeRanges: 'Preferred times',
  preferredGroups: 'Preferred groups',
});

/** Copy of rangeText in frontend/src/modules/m08-templates/preferences.js; keep in sync. "Any day · Slots 1–3" */
export const rangeText = (r) => {
  const day = r.day === 'Any' ? 'Any day' : r.day;
  const from = GUC_SLOTS.find((s) => s.start === r.start);
  const to = GUC_SLOTS.find((s) => s.end === r.end);
  const when = from && to && from.slot <= to.slot ? (from.slot === to.slot ? `Slot ${from.slot}` : `Slots ${from.slot}–${to.slot}`) : `${r.start}–${r.end}`;
  return `${day} · ${when}`;
};

/** Copy of itemText in frontend/src/modules/m08-templates/preferences.js (with the kind title in front); keep in sync. */
export function itemText(kind, item, groupLabels = {}) {
  const value = DAY_KINDS.includes(kind) ? item : RANGE_KINDS.includes(kind) ? rangeText(item) : groupLabels[item] ?? `Group ${item}`;
  return `${KIND_TITLE[kind]} · ${value}`;
}

/**
 * Copy of preferenceGroups in controllers/m08-templates.controller.js; keep in sync.
 * The study groups the student can name: published templates of the term for their semester (and major when declared),
 * one entry per group number: [{ groupNumber, label }].
 */
export async function preferenceGroups(user, term) {
  const semester = user.student?.currentSemester;
  if (!semester) return [];
  const major = user.student?.major;
  const declared = major && major !== 'UNDECLARED';
  const templates = await ScheduleTemplate.find({ term: term._id, isPublished: true, semester, ...(declared && { major }) })
    .select('semester major groupNumber studyGroup')
    .sort({ groupNumber: 1, major: 1 })
    .lean();
  const byNumber = new Map();
  for (const t of templates) {
    const label = t.studyGroup || studyGroupLabel(t);
    byNumber.set(t.groupNumber, [...(byNumber.get(t.groupNumber) ?? []), label]);
  }
  return [...byNumber].map(([groupNumber, labels]) => ({ groupNumber, label: labels.join(' / ') }));
}

// ---------------------------------------------------------------- validation (pure)

const toMin = (t) => {
  const [h, m] = t.split(':').map(Number);
  return h * 60 + m;
};
const sameDay = (a, b) => a === 'Any' || b === 'Any' || a === b;
const overlaps = (a, b) => sameDay(a.day, b.day) && toMin(a.start) < toMin(b.end) && toMin(b.start) < toMin(a.end);

/** Saved preferences -> the same flat item list the helper produces: [{ type, day? | start/end | group }]. */
export function flatten(saved) {
  if (!saved) return [];
  const out = [];
  for (const k of DAY_KINDS) for (const day of saved[k] ?? []) out.push({ type: k, day });
  for (const k of RANGE_KINDS) for (const r of saved[k] ?? []) out.push({ type: k, day: r.day ?? 'Any', start: r.start, end: r.end });
  for (const g of saved.preferredGroups ?? []) out.push({ type: 'preferredGroups', group: g });
  return out;
}

/**
 * Checks the requested items.
 *   items   [{ type: PREFERENCE_KEYS, day?, fromSlot?, toSlot?, group? }]
 *   ctx     { deadlineOpen, deadlineLabel, saved (the SchedulingPreference or null), groups [{ groupNumber, label }] }
 * -> { ok, valid: [{ type, day?, start?, end?, group?, text }], problems: [text], conflicts: [text], saved: [text] }
 * A conflict is: the same day both preferred and avoided, a day off that is also a preferred day, or overlapping preferred
 * and avoided times on the same day (also against what is already saved).
 */
export function validatePreferences(items, ctx) {
  const problems = [];
  const labels = Object.fromEntries((ctx.groups ?? []).map((g) => [g.groupNumber, g.label]));
  if (!ctx.deadlineOpen) {
    return { ok: false, valid: [], problems: [`The advising deadline${ctx.deadlineLabel ? ` (${ctx.deadlineLabel})` : ''} has passed, so preferences can no longer be changed (req 57).`], conflicts: [], saved: [] };
  }
  const valid = [];
  items.forEach((it, i) => {
    const where = `Item ${i + 1}`;
    if (!PREFERENCE_KEYS.includes(it.type)) return problems.push(`${where}: unknown preference type`);
    if (DAY_KINDS.includes(it.type)) {
      if (!DAYS.includes(it.day)) return problems.push(`${where}: choose a teaching day (Saturday to Thursday)`);
      valid.push({ type: it.type, day: it.day });
    } else if (RANGE_KINDS.includes(it.type)) {
      const from = GUC_SLOTS.find((s) => s.slot === it.fromSlot);
      const to = GUC_SLOTS.find((s) => s.slot === (it.toSlot ?? it.fromSlot));
      if (!from || !to) return problems.push(`${where}: give the slots (1 to 5)`);
      if (from.slot > to.slot) return problems.push(`${where}: the first slot must come before the last`);
      const day = it.day ?? 'Any';
      if (day !== 'Any' && !DAYS.includes(day)) return problems.push(`${where}: choose a teaching day (Saturday to Thursday) or any day`);
      valid.push({ type: it.type, day, start: from.start, end: to.end });
    } else {
      if (!Number.isInteger(it.group) || !labels[it.group]) {
        return problems.push(`${where}: choose one of your semester's groups (${(ctx.groups ?? []).map((g) => g.label).join(', ') || 'none published yet'})`);
      }
      valid.push({ type: it.type, group: it.group });
    }
  });

  // conflicts, within the new items and with what is saved
  const saved = flatten(ctx.saved);
  const all = [...saved.map((x) => ({ ...x, saved: true })), ...valid];
  const conflicts = [];
  const dayIn = (type, day) => all.filter((x) => x.type === type && x.day === day);
  for (const v of valid) {
    const t = itemText(v.type, v.type === 'preferredGroups' ? v.group : DAY_KINDS.includes(v.type) ? v.day : v, labels);
    const other = (x) => `${itemText(x.type, DAY_KINDS.includes(x.type) ? x.day : x, labels)}${x.saved ? ' (saved)' : ''}`;
    if (v.type === 'preferredDays') for (const x of [...dayIn('avoidedDays', v.day), ...dayIn('desiredDaysOff', v.day)]) conflicts.push(`${t} conflicts with ${other(x)}`);
    if (v.type === 'avoidedDays' || v.type === 'desiredDaysOff') for (const x of dayIn('preferredDays', v.day)) conflicts.push(`${t} conflicts with ${other(x)}`);
    if (RANGE_KINDS.includes(v.type)) {
      const opposite = v.type === 'preferredTimeRanges' ? 'avoidedTimeRanges' : 'preferredTimeRanges';
      for (const x of all.filter((y) => y.type === opposite && overlaps(v, y))) conflicts.push(`${t} overlaps ${other(x)}`);
    }
  }
  const uniqueConflicts = [...new Set(conflicts)];
  return {
    ok: problems.length === 0 && uniqueConflicts.length === 0,
    valid: valid.map((v) => ({ ...v, text: itemText(v.type, v.type === 'preferredGroups' ? v.group : DAY_KINDS.includes(v.type) ? v.day : v, labels) })),
    problems,
    conflicts: uniqueConflicts,
    saved: saved.map((x) => itemText(x.type, x.type === 'preferredGroups' ? x.group : DAY_KINDS.includes(x.type) ? x.day : x, labels)),
  };
}

/** Loads the context for validatePreferences for the logged-in advising student. */
export async function preferencesContext(user) {
  const term = await findCurrentTerm().lean();
  if (!term) return { term: null, deadlineOpen: false, deadlineLabel: null, saved: null, groups: [] };
  const [saved, groups] = await Promise.all([SchedulingPreference.findOne({ student: user._id, term: term._id }).lean(), preferenceGroups(user, term)]);
  const label = term.advisingDeadline ? new Date(term.advisingDeadline).toLocaleDateString('en-GB', { timeZone: 'UTC', day: 'numeric', month: 'short', year: 'numeric' }) : null;
  return { term, deadlineOpen: !isDeadlinePassed(term, 'advising'), deadlineLabel: label, saved, groups };
}

// ---------------------------------------------------------------- the proposal (confirm-by-yes, pure)

/** The saved preferences' version for confirm-by-yes: "none" when nothing is saved yet, else updatedAt (ISO). */
export const versionOf = (saved) => (saved?.updatedAt ? new Date(saved.updatedAt).toISOString() : 'none');

const KINDS_ORDER = ['desiredDaysOff', 'avoidedDays', 'preferredDays', 'avoidedTimeRanges', 'preferredTimeRanges', 'preferredGroups'];
const sameItem = (a, b) =>
  a.type === b.type &&
  (DAY_KINDS.includes(a.type) ? a.day === b.day : RANGE_KINDS.includes(a.type) ? a.day === b.day && a.start === b.start && a.end === b.end : a.group === b.group);
const valueText = (x, labels) => itemText(x.type, x.type === 'preferredGroups' ? x.group : DAY_KINDS.includes(x.type) ? x.day : x, labels).replace(`${KIND_TITLE[x.type]} · `, '');

/** Conflicts inside one full preference set (flat items): the same rules as validatePreferences. */
export function conflictsIn(items, labels = {}) {
  const out = [];
  const text = (x) => itemText(x.type, x.type === 'preferredGroups' ? x.group : DAY_KINDS.includes(x.type) ? x.day : x, labels);
  for (const p of items.filter((x) => x.type === 'preferredDays')) {
    for (const x of items.filter((y) => (y.type === 'avoidedDays' || y.type === 'desiredDaysOff') && y.day === p.day)) out.push(`${text(p)} conflicts with ${text(x)}`);
  }
  for (const p of items.filter((x) => x.type === 'preferredTimeRanges')) {
    for (const x of items.filter((y) => y.type === 'avoidedTimeRanges' && overlaps(p, y))) out.push(`${text(p)} overlaps ${text(x)}`);
  }
  return [...new Set(out)];
}

/**
 * The FULL new preference set = saved + changes (req 57), validated, with before -> after rows in the page's wording.
 *   change: { add?: [item], remove?: [item], replace?: [item], note? }  (item: { type, day?, fromSlot?, toSlot?, group? })
 *           replace = the saved items of the kinds it mentions are replaced by its items; other kinds are kept
 *   ctx:    { deadlineOpen, deadlineLabel, saved, groups }
 *   clean:  the page's own cleanPreferences (m08), used as a dry run so the proposal follows the exact Save rules
 * -> { ok, body (what the page's Save receives), changes: [{ label, before, after }], problems, conflicts, nothingChanges }
 */
export function buildPreferencesProposal(change, ctx, clean) {
  const labels = Object.fromEntries((ctx.groups ?? []).map((g) => [g.groupNumber, g.label]));
  if (!ctx.deadlineOpen) {
    return { ok: false, body: null, changes: [], problems: [`The advising deadline${ctx.deadlineLabel ? ` (${ctx.deadlineLabel})` : ''} has passed, so preferences can no longer be changed (req 57).`], conflicts: [] };
  }
  const parse = (list) => validatePreferences(list ?? [], { ...ctx, saved: null });
  const add = parse(change.add);
  const remove = parse(change.remove);
  const replace = parse(change.replace);
  const problems = [...add.problems.map((p) => `Add: ${p}`), ...remove.problems.map((p) => `Remove: ${p}`), ...replace.problems.map((p) => `Replace: ${p}`)];

  const before = flatten(ctx.saved);
  let after = [...before];
  const replacedKinds = new Set((change.replace ?? []).map((i) => i.type));
  after = after.filter((x) => !replacedKinds.has(x.type));
  for (const r of replace.valid) if (!after.some((x) => sameItem(x, r))) after.push(r);
  for (const r of remove.valid) {
    if (!after.some((x) => sameItem(x, r))) problems.push(`Remove: ${itemText(r.type, r.type === 'preferredGroups' ? r.group : DAY_KINDS.includes(r.type) ? r.day : r, labels)} is not saved`);
    after = after.filter((x) => !sameItem(x, r));
  }
  for (const r of add.valid) if (!after.some((x) => sameItem(x, r))) after.push(r);

  const conflicts = conflictsIn(after, labels);
  const strip = ({ text, saved, ...x }) => x;
  const listsOf = (items) => ({
    desiredDaysOff: items.filter((x) => x.type === 'desiredDaysOff').map((x) => x.day),
    avoidedDays: items.filter((x) => x.type === 'avoidedDays').map((x) => x.day),
    preferredDays: items.filter((x) => x.type === 'preferredDays').map((x) => x.day),
    avoidedTimeRanges: items.filter((x) => x.type === 'avoidedTimeRanges').map(({ day, start, end }) => ({ day, start, end })),
    preferredTimeRanges: items.filter((x) => x.type === 'preferredTimeRanges').map(({ day, start, end }) => ({ day, start, end })),
    preferredGroups: items.filter((x) => x.type === 'preferredGroups').map((x) => x.group),
  });
  const savedNote = ctx.saved?.note ?? '';
  const note = change.note !== undefined ? String(change.note) : savedNote;
  const body = { ...listsOf(after.map(strip)), note, priorityOrder: ctx.saved?.priorityOrder ?? [] };
  if (clean) {
    try {
      clean(body); // the page's own rules, dry run (it never writes)
    } catch (err) {
      problems.push(err?.message ?? 'These preferences would not be accepted');
    }
  }

  const changes = [];
  for (const kind of KINDS_ORDER) {
    const b = before.filter((x) => x.type === kind).map((x) => valueText(x, labels));
    const a = after.filter((x) => x.type === kind).map((x) => valueText(x, labels));
    if (b.join('|') !== a.join('|')) changes.push({ kind, label: KIND_TITLE[kind], before: b.join(', ') || 'none', after: a.join(', ') || 'none' });
  }
  if (note !== savedNote) changes.push({ kind: 'note', label: 'Note', before: savedNote || 'none', after: note || 'none' });
  const nothingChanges = changes.length === 0;
  return { ok: problems.length === 0 && conflicts.length === 0 && !nothingChanges, body, changes, problems, conflicts, nothingChanges };
}
