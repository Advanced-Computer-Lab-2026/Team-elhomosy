import { defineTool, CARD, ACTION_TYPES } from '../../../contracts.js';
import { ApiError } from '../../../../utils/ApiError.js';
import { ROLES, STUDENT_TYPES } from '../../../../constants/enums.js';
import { User, SwapRequest, SWAP_STATUSES } from '../../../../models/index.js';
import { findCurrentTerm, advisingState } from '../../../../services/termDeadlines.js';

/**
 * Hey Slotify staff tool (Person B), for Advisors, the Coordinator and the Administrator:
 * "How many days until the advising deadline?", "When is the swap deadline?", "What is still open before it?"
 * The current term's deadlines (Module 6, reqs 16-17), counted with the app's own rule (services/termDeadlines.js:
 * a deadline stays open for the whole of its day), plus what each deadline still affects, scoped to the role:
 *   Advisor      their own advising students whose schedule is not Processed yet
 *   Coordinator  every advising student not Processed yet, and the open group-swap requests
 *   Admin        the same counts as the Coordinator (read-only)
 * READ-ONLY.
 */

const STAFF = [ROLES.ADVISOR, ROLES.COORDINATOR, ROLES.ADMIN];
const PROCESSED = 'Processed';

const dayText = (date) =>
  new Date(date).toLocaleDateString('en-GB', { timeZone: 'UTC', weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });

/** A deadline as the app sees it. advisingState() holds the rule; it works for any date given as advisingDeadline. */
function deadlineInfo(date) {
  if (!date) return null;
  const s = advisingState({ advisingDeadline: date });
  return { date, dateText: dayText(date), passed: s.level === 'passed', closingSoon: s.level === 'closing', daysLeft: s.daysLeft, daysOver: s.daysOver };
}

function deadlineText(name, d) {
  if (!d) return `There is no ${name} deadline set.`;
  if (d.passed) return `The ${name} deadline (${d.dateText}) passed ${d.daysOver === 1 ? '1 day' : `${d.daysOver} days`} ago.`;
  if (d.daysLeft === 1) return `The ${name} deadline is today (${d.dateText}); it closes at the end of the day.`;
  return `The ${name} deadline is ${d.dateText}: ${d.daysLeft} days left, counting that day.`;
}

export default defineTool({
  name: 'staff_deadlines',
  description:
    "The current term's deadlines (advising deadline, swap deadline, teaching dates) with the days left, and what each " +
    'deadline still affects for this user: for an Advisor, their advising students whose schedule is not processed yet; ' +
    'for the Coordinator and Administrator, all unprocessed advising schedules and open group-swap requests. ' +
    'Use it for "how many days until the advising deadline?", "when is the swap deadline?", "what is still open before the deadline?".',
  roles: STAFF,
  input: { type: 'object', properties: {}, additionalProperties: false },

  async run(_input, user) {
    if (!STAFF.includes(user?.role)) throw new ApiError(403, 'Deadline summaries are for staff'); // the registry checks too

    const term = await findCurrentTerm();
    if (!term) {
      return {
        summary: 'No current term is set, so there are no deadlines yet. An Administrator sets the current term on the Academic Terms page.',
        data: { term: null },
        ...(user.role === ROLES.ADMIN && { actions: [{ type: ACTION_TYPES.OPEN, label: 'Open academic terms', to: '/terms' }] }),
      };
    }

    const advising = deadlineInfo(term.advisingDeadline);
    const swap = deadlineInfo(term.swapDeadline);
    const isAdvisor = user.role === ROLES.ADVISOR;

    // What the deadlines still affect (role-scoped counts, read-only)
    const advisingStudents = {
      role: ROLES.STUDENT,
      'student.studentType': STUDENT_TYPES.ADVISING,
      isActive: true,
      ...(isAdvisor && { 'student.assignedAdvisor': user._id }),
    };
    const [unprocessed, openSwaps] = await Promise.all([
      User.countDocuments({ ...advisingStudents, 'student.workflow.status': { $ne: PROCESSED } }),
      isAdvisor ? Promise.resolve(null) : SwapRequest.countDocuments({ term: term._id, status: SWAP_STATUSES.OPEN }),
    ]);

    const whose = isAdvisor ? 'of your advising students' : 'advising students';
    let summary = `${term.season} ${term.academicYear}. ${deadlineText('advising', advising)}`;
    if (advising) summary += ` ${unprocessed} ${whose} ${unprocessed === 1 ? 'does' : 'do'} not have a processed schedule yet.`;
    summary += ` ${deadlineText('swap', swap)}`;
    if (swap && openSwaps !== null) summary += ` ${openSwaps} group-swap ${openSwaps === 1 ? 'request is' : 'requests are'} still open.`;

    const data = {
      term: {
        name: `${term.season} ${term.academicYear}`,
        termStart: term.termStart,
        termEnd: term.termEnd,
        teachingStart: term.teachingStart,
        teachingEnd: term.teachingEnd,
      },
      advisingDeadline: advising,
      swapDeadline: swap,
      unprocessedAdvisingSchedules: unprocessed, // Advisor: only their own students
      scope: isAdvisor ? 'my advising students' : 'all advising students',
      openSwapRequests: openSwaps, // null for Advisors (normal students' swaps are not theirs)
    };

    const left = (d) => (!d ? 'not set' : d.passed ? 'passed' : d.daysLeft === 1 ? 'today' : `${d.daysLeft} days`);
    const tone = (d) => (!d ? undefined : d.passed ? 'danger' : d.closingSoon ? 'warning' : undefined);
    const cards = [
      {
        type: CARD.STAT,
        title: `${term.season} ${term.academicYear} deadlines`,
        items: [
          { label: 'Advising deadline', value: left(advising), hint: advising?.dateText, tone: tone(advising) },
          { label: 'Swap deadline', value: left(swap), hint: swap?.dateText, tone: tone(swap) },
          { label: isAdvisor ? 'My schedules not processed' : 'Schedules not processed', value: unprocessed },
          ...(openSwaps !== null ? [{ label: 'Open swap requests', value: openSwaps }] : []),
        ],
      },
    ];

    const actions =
      user.role === ROLES.ADMIN
        ? [{ type: ACTION_TYPES.OPEN, label: 'Open academic terms', to: '/terms' }]
        : [{ type: ACTION_TYPES.OPEN, label: 'Open advising scheduling', to: '/advising-scheduling' }];

    return { summary, data, cards, actions };
  },
});
