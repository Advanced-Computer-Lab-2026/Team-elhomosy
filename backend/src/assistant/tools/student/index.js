import { defineTool, ACTION_TYPES, CARD } from '../../contracts.js';
import { ApiError } from '../../../utils/ApiError.js';
import { deadlineStatus, findCurrentTerm } from '../../../services/termDeadlines.js';
import { TZ, deadlineView as sharedDeadlineView } from '../../services/studentContext.js';
import gpaTools from './gpa.js';
import plannerTools from './planner.js';
import weekTools from './week.js';
import normalTools from './normal.js';
import advisingTools from './advising.js';

/**
 * Students' tools for "Hey Slotify" (student_ / normal_ / advising_). Owner: Person A.
 * Each entry comes from defineTool(); the registry merges this list with tools/staff.
 */

/** One deadline as the student sees it: the shared deadlineView (services/studentContext.js). field is kept for the call sites. */
const deadlineView = (term, name, _field, now) => sharedDeadlineView(term, name, now);

const describe = (title, d) =>
  !d.date ? `${title}: not set` : !d.open ? `${title} was ${d.label} (closed)` : d.daysLeft === 0 ? `${title} is today, ${d.label}` : `${title} is ${d.label} (${d.daysLeft} day${d.daysLeft === 1 ? '' : 's'} left)`;

const studentCurrentTerm = defineTool({
  name: 'student_current_term',
  description:
    "The current term (season and academic year) and its deadlines: the advising deadline (advising students' preferences and requests) and the swap deadline (normal students' group swaps), each with its date, whether it is still open and the days left (Africa/Cairo). Use for any question about the current term, deadlines or how much time is left.",
  roles: ['student'],
  input: { type: 'object', properties: {}, additionalProperties: false },
  run: async (_input, user) => {
    const term = await findCurrentTerm().lean();
    if (!term) throw new ApiError(409, 'No current term is set yet');
    const now = new Date();
    const status = deadlineStatus(term, now); // the app's own open / closed flags
    const advising = { ...deadlineView(term, 'advising', 'advisingDeadline', now), open: status.advisingOpen };
    const swap = { ...deadlineView(term, 'swap', 'swapDeadline', now), open: status.swapOpen };
    const name = `${term.season} ${term.academicYear}`;
    const isNormal = user.student?.studentType === 'normal';
    const mine = isNormal ? swap : advising; // the deadline that applies to this student, shown first

    return {
      summary: `The current term is ${name}. ${describe('The advising deadline', advising)}. ${describe('The swap deadline', swap)}.`,
      data: {
        term: { name, season: term.season, academicYear: term.academicYear, timeZone: TZ },
        advisingDeadline: advising,
        swapDeadline: swap,
        appliesToYou: isNormal ? 'swapDeadline' : 'advisingDeadline',
      },
      actions: [isNormal ? { type: ACTION_TYPES.OPEN, label: 'Open Swap groups', to: '/swap-groups' } : { type: ACTION_TYPES.OPEN, label: 'Open Scheduling preferences', to: '/preferences' }],
      cards: [
        {
          type: CARD.STAT,
          title: name,
          items: [
            { label: isNormal ? 'Swap deadline' : 'Advising deadline', value: mine.label ?? 'Not set', hint: mine.open ? `${mine.daysLeft} days left` : 'Closed', tone: mine.open ? (mine.daysLeft <= 3 ? 'warning' : 'neutral') : 'danger' },
            { label: isNormal ? 'Advising deadline' : 'Swap deadline', value: (isNormal ? advising : swap).label ?? 'Not set', hint: (isNormal ? advising : swap).open ? 'Open' : 'Closed' },
          ],
        },
      ],
    };
  },
});

export default [studentCurrentTerm, ...weekTools, ...gpaTools, ...plannerTools, ...normalTools, ...advisingTools];
