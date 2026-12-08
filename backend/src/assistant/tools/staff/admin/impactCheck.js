import { defineTool, CARD, ACTION_TYPES } from '../../../contracts.js';
import { ApiError } from '../../../../utils/ApiError.js';
import { ROLES, STUDENT_TYPES } from '../../../../constants/enums.js';
import { ExtraHoursRequest, MandatoryRemovalRequest, SlotChangeRequest, SwapRequest, SWAP_STATUSES, SLOT_CHANGE_STATUSES, Term, User } from '../../../../models/index.js';
import { advisingState, isDeadlinePassed } from '../../../../services/termDeadlines.js';

/**
 * Hey Slotify staff tool: "What happens if I move the swap deadline to 10 Dec?" (brief 10.7). Reqs 16 / 17: "Affected
 * actions are blocked after their applicable deadline." It NEVER changes the date: it checks the new date with the Term
 * model's own rules (validate(), no save), applies the app's deadline rule (open for the whole day) and counts what the
 * change affects. What each deadline blocks is taken from the code:
 *   swap      new swap requests and completing swaps (m08); Open requests become Expired (expireOverdue)
 *   advising  saving preferences (m08), slot-change requests (m07), appointment booking without a reason (m11),
 *             advising-deadline reminders stop (services/deadlineReminders.js)
 * READ-ONLY.
 */

const FIELD = { advising: 'advisingDeadline', swap: 'swapDeadline', teaching_end: 'teachingEnd', term_end: 'termEnd' };
const DATE = '^\\d{4}-\\d{2}-\\d{2}$';
const BLOCKS = {
  swap: 'new swap requests and completing swaps are refused, and Open swap requests become Expired',
  advising: 'saving scheduling preferences, new slot-change requests and booking advising appointments without a reason are refused; deadline reminders stop',
};
const day = (d) => new Date(d).toLocaleDateString('en-GB', { timeZone: 'UTC', weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });

/** Pure: how a deadline would stand on its new date (the app's rule). */
export function deadlineAfter(term, name, newDate, now = new Date()) {
  if (name !== 'advising' && name !== 'swap') return null;
  const moved = { ...term, [FIELD[name]]: newDate };
  const passed = isDeadlinePassed(moved, name, now);
  const s = advisingState({ advisingDeadline: newDate }, now);
  return { passed, daysLeft: passed ? 0 : s.daysLeft };
}

export default defineTool({
  name: 'admin_impact_check',
  description:
    'What would happen if a date of the current term moved (deadline: advising, swap, teaching_end or term_end; newDate YYYY-MM-DD): ' +
    "whether the new date is valid (the term's own rules), whether the deadline would be open or already passed, and how many open " +
    'requests / unprocessed schedules it affects. It never changes the date. Use it for "what happens if I move the swap deadline to 10 Dec".',
  roles: [ROLES.ADMIN],
  input: {
    type: 'object',
    properties: { deadline: { type: 'string', enum: Object.keys(FIELD) }, newDate: { type: 'string', pattern: DATE } },
    required: ['deadline', 'newDate'],
    additionalProperties: false,
  },
  async run(input, user) {
    if (user?.role !== ROLES.ADMIN) throw new ApiError(403, 'Impact checks are for the Administrator'); // the registry checks too
    const term = await Term.findOne({ isCurrent: true }).lean();
    if (!term) throw new ApiError(404, 'No current term is set');
    const newDate = new Date(`${input.newDate}T00:00:00.000Z`); // dates are stored as that day in UTC
    if (Number.isNaN(newDate.getTime())) throw new ApiError(400, 'newDate is not a real date');
    const field = FIELD[input.deadline];
    const name = `${term.season} ${term.academicYear}`;

    // the Term model's own date rules, without saving
    const problems = [];
    try {
      await new Term({ ...term, [field]: newDate }).validate();
    } catch (err) {
      for (const e of Object.values(err?.errors ?? {})) problems.push(e.message);
      if (!problems.length) problems.push(err?.message ?? 'The new date is not valid');
    }

    const after = deadlineAfter(term, input.deadline, newDate);
    const before = deadlineAfter(term, input.deadline, term[field]);
    const counts = {};
    if (input.deadline === 'swap') {
      counts.openSwapRequests = await SwapRequest.countDocuments({ term: term._id, status: SWAP_STATUSES.OPEN });
    }
    if (input.deadline === 'advising') {
      const [unprocessed, slotChanges, removals, extraHours] = await Promise.all([
        User.countDocuments({ role: ROLES.STUDENT, 'student.studentType': STUDENT_TYPES.ADVISING, isActive: true, 'student.workflow.status': { $ne: 'Processed' } }),
        SlotChangeRequest.countDocuments({ term: term._id, status: SLOT_CHANGE_STATUSES.PENDING }),
        MandatoryRemovalRequest.countDocuments({ term: term._id, status: 'Pending' }),
        ExtraHoursRequest.countDocuments({ status: 'pending', $or: [{ term: term._id }, { term: null }] }),
      ]);
      Object.assign(counts, { unprocessedAdvisingStudents: unprocessed, pendingSlotChanges: slotChanges, pendingRemovals: removals, pendingExtraHours: extraHours });
    }

    const label = { advising: 'advising deadline', swap: 'swap deadline', teaching_end: 'teaching end', term_end: 'term end' }[input.deadline];
    let effect = '';
    if (after) {
      effect = after.passed
        ? ` With ${day(newDate)} the ${label} would already be PASSED: ${BLOCKS[input.deadline]}.`
        : ` With ${day(newDate)} it would stay open ${after.daysLeft === 1 ? 'until the end of that day' : `for ${after.daysLeft} days, counting that day`} (now: ${before?.passed ? 'passed' : `${before?.daysLeft} days left`}). After it, ${BLOCKS[input.deadline]}.`;
    }
    const countText = Object.keys(counts).length ? ` It affects: ${Object.entries(counts).map(([k, v]) => `${v} ${k.replace(/([A-Z])/g, ' $1').toLowerCase()}`).join(', ')}.` : '';
    return {
      summary: problems.length
        ? `${name}: ${day(newDate)} is not a valid ${label}: ${problems.join('; ')}. Nothing was changed.`
        : `${name}: moving the ${label} from ${term[field] ? day(term[field]) : 'not set'} to ${day(newDate)} is valid.${effect}${countText} Nothing was changed: you edit the term on Academic terms.`,
      data: { term: name, deadline: input.deadline, current: term[field] ? day(term[field]) : null, proposed: day(newDate), valid: problems.length === 0, problems, after, counts },
      cards: [
        {
          type: CARD.CHECKLIST,
          title: `Impact: ${label} → ${day(newDate)}`,
          items: [
            { label: problems.length ? 'Not a valid date for this term' : 'Valid for this term', done: problems.length === 0, detail: problems.join('; ') || undefined },
            ...(after ? [{ label: after.passed ? 'Would already be passed' : `Would stay open ${after.daysLeft} days`, done: !after.passed }] : []),
            ...Object.entries(counts).map(([k, v]) => ({ label: `${v} ${k.replace(/([A-Z])/g, ' $1').toLowerCase()}`, done: v === 0 })),
          ],
        },
      ],
      actions: [{ type: ACTION_TYPES.OPEN, label: 'Open academic terms', to: '/terms' }],
    };
  },
});
