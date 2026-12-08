import { defineTool, CARD, ACTION_TYPES } from '../../../contracts.js';
import { ApiError } from '../../../../utils/ApiError.js';
import { ROLES } from '../../../../constants/enums.js';
import { getStudentPreferences } from '../../../../controllers/m08-templates.controller.js';
import { findCurrentTerm } from '../../../../services/termDeadlines.js';
import { KIND_TITLE, flatten, itemText, preferenceGroups } from '../../../services/preferencesHelper.js';
import { callHandler } from '../shared/callHandler.js';
import { findAdvisingStudents, pickOne } from '../shared/students.js';

/**
 * Hey Slotify staff tool: "What does Malak prefer?" (brief 8.6). Req 58: "Show the latest submitted preferences, their
 * priority order and last update time." Any advising student (reqs 50, 53). The preferences come from the page's own
 * handler (getStudentPreferences, GET /api/templates/preferences/:studentId); the wording is the Preferences page's
 * (services/preferencesHelper.js: KIND_TITLE / itemText, the backend copies of frontend preferences.js). READ-ONLY.
 */

const ORDER = ['desiredDaysOff', 'avoidedDays', 'preferredDays', 'avoidedTimeRanges', 'preferredTimeRanges', 'preferredGroups'];
const DAY_KINDS = ['desiredDaysOff', 'avoidedDays', 'preferredDays'];

/** Pure: the preferences as [{ kind, title, items: [text] }] in the student's priority order (then any kind it misses). */
export function preferencesInOrder(prefs, labels = {}) {
  if (!prefs) return [];
  const flat = flatten(prefs);
  const filled = ORDER.filter((k) => flat.some((x) => x.type === k));
  const order = [...(prefs.priorityOrder ?? []).filter((k) => filled.includes(k)), ...filled.filter((k) => !(prefs.priorityOrder ?? []).includes(k))];
  return order.map((kind) => ({
    kind,
    title: KIND_TITLE[kind],
    items: flat
      .filter((x) => x.type === kind)
      .map((x) => itemText(kind, kind === 'preferredGroups' ? x.group : DAY_KINDS.includes(kind) ? x.day : x, labels).replace(`${KIND_TITLE[kind]} · `, '')),
  }));
}

const when = (d) => (d ? new Date(d).toLocaleString('en-GB', { timeZone: 'Africa/Cairo', day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : null);

export default defineTool({
  name: 'advisor_preferences_summary',
  description:
    "An advising student's latest submitted scheduling preferences (found by name or student ID), in their priority order, " +
    'with the note and the last update time, in the same words as the Preferences page. Use it for "what does Malak prefer", ' +
    '"does Youssef have a day off", "did Jomana send preferences".',
  roles: [ROLES.ADVISOR],
  input: { type: 'object', properties: { query: { type: 'string', minLength: 2, maxLength: 60 } }, required: ['query'], additionalProperties: false },

  async run(input, user) {
    if (user?.role !== ROLES.ADVISOR) throw new ApiError(403, 'This summary is for Advisors'); // the registry checks too
    const pick = pickOne(await findAdvisingStudents(input.query), input.query);
    if (pick.result) return pick.result;
    const s = pick.student;
    const body = await callHandler(getStudentPreferences, { params: { studentId: String(s._id) }, user });
    const term = await findCurrentTerm().lean();
    const groups = term ? await preferenceGroups(s, term) : [];
    const labels = Object.fromEntries(groups.map((g) => [g.groupNumber, g.label]));
    const prefs = body?.preferences ?? null;
    const ordered = preferencesInOrder(prefs, labels);
    const link = { type: ACTION_TYPES.OPEN, label: `Open ${s.fullName.split(' ')[0]}'s preferences`, to: `/advising-students/${s._id}/preferences` };
    if (!prefs || (!ordered.length && !prefs.note)) {
      return {
        summary: `${s.fullName} (${s.student.studentId}) has not submitted scheduling preferences for this term. A student without preferences can still get a schedule (req 58).`,
        data: { student: { name: s.fullName, studentId: s.student.studentId }, submitted: false },
        actions: [link],
      };
    }
    const updated = when(prefs.updatedAt);
    return {
      summary: `${s.fullName}'s preferences, most important first: ${ordered.map((k, i) => `${i + 1}. ${k.title}: ${k.items.join(', ')}`).join('; ')}${prefs.note ? `. Note: "${prefs.note}"` : ''}. Last updated ${updated}.`,
      data: { student: { name: s.fullName, studentId: s.student.studentId }, submitted: true, priorities: ordered, note: prefs.note || null, lastUpdated: updated, open: body.open },
      cards: [
        {
          type: CARD.LIST,
          title: `${s.fullName}: preferences (updated ${updated})`,
          items: [...ordered.map((k, i) => ({ label: `${i + 1}. ${k.title}`, detail: k.items.join(', ') })), ...(prefs.note ? [{ label: 'Note', detail: prefs.note }] : [])],
        },
      ],
      actions: [link],
    };
  },
});
