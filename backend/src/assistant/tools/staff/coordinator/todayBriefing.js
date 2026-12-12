import { defineTool, CARD, ACTION_TYPES } from '../../../contracts.js';
import { ApiError } from '../../../../utils/ApiError.js';
import { ROLES, STUDENT_TYPES } from '../../../../constants/enums.js';
import { User } from '../../../../models/index.js';
import { findCurrentTerm } from '../../../../services/termDeadlines.js';
import { coordinatorQueue, COORDINATOR_TYPES } from '../../../services/workQueue/coordinator.js';
import { termHotspots } from '../../../services/workQueue/capacity.js';
import { upcomingDeadlines } from '../../../services/studentContext.js';
import { plural } from '../shared/extraHours.js';

/**
 * Hey Slotify staff tool: the Coordinator's day (brief 9.2). READ-ONLY. Totals per decision type with the oldest of each,
 * items waiting 3 days or more (the queue's "high" threshold), deadlines in the next 7 days (Africa/Cairo), advising
 * students with no advisor (req 14), and full / nearly full groups (reqs 75-78).
 */

const OLD_DAYS = 3;
const WORDS = { slot_change: 'slot changes', removal: 'removals', extra_hours: 'extra-hours requests', graduation_plan: 'graduation plans', exit_exam: 'exit exams' };

/** Pure: per type { count, oldest: { title, waitingDays } }, and the items waiting OLD_DAYS or more. */
export function perType(items) {
  const byType = Object.fromEntries(COORDINATOR_TYPES.map((t) => [t, { count: 0, oldest: null }]));
  for (const i of items) {
    const b = byType[i.type];
    if (!b) continue;
    b.count += 1;
    if (!b.oldest || (i.waitingDays ?? 0) > (b.oldest.waitingDays ?? 0)) b.oldest = { title: i.title, waitingDays: i.waitingDays ?? 0 };
  }
  return { byType, old: items.filter((i) => (i.waitingDays ?? 0) >= OLD_DAYS) };
}

export default defineTool({
  name: 'coordinator_today_briefing',
  description:
    "The Coordinator's day in one answer: decisions waiting per type with the oldest of each, items waiting 3+ days, deadlines in " +
    'the next 7 days, advising students without an advisor, and full or nearly full groups. Use it for "brief me on today", ' +
    '"what is urgent", "how is the advising season going".',
  roles: [ROLES.COORDINATOR],
  input: { type: 'object', properties: {}, additionalProperties: false },

  async run(_input, user) {
    if (user?.role !== ROLES.COORDINATOR) throw new ApiError(403, 'This briefing is for the Coordinator'); // the registry checks too
    const now = new Date();
    const [queue, term, unassigned] = await Promise.all([
      coordinatorQueue({ limit: Number.MAX_SAFE_INTEGER, now }),
      findCurrentTerm().lean(),
      User.countDocuments({ role: ROLES.STUDENT, 'student.studentType': STUDENT_TYPES.ADVISING, isActive: true, 'student.assignedAdvisor': null }),
    ]);
    const { byType, old } = perType(queue.items);
    const deadlines = term ? upcomingDeadlines(term, now, 7) : [];
    const capacity = term ? await termHotspots(term._id) : { hot: [] };
    const full = capacity.hot.filter((h) => h.full).length;

    const typeText = COORDINATOR_TYPES.filter((t) => byType[t].count).map((t) => `${byType[t].count} ${WORDS[t]}`).join(', ');
    const summary = [
      queue.counts.total ? `${plural(queue.counts.total, 'decision')} waiting (${typeText})` : 'No decisions waiting',
      old.length ? `${old.length} waited ${OLD_DAYS}+ days` : null,
      deadlines.length ? `deadlines this week: ${deadlines.map((d) => `${d.name} ${d.daysLeft === 0 ? 'today' : `in ${plural(d.daysLeft, 'day')}`}`).join(', ')}` : 'no deadline in the next 7 days',
      unassigned ? `${plural(unassigned, 'advising student')} without an advisor` : null,
      capacity.hot.length ? `${plural(capacity.hot.length, 'group')} at 90%+ (${full} full)` : null,
    ]
      .filter(Boolean)
      .join('; ');

    return {
      summary: `${summary}.`,
      data: {
        counts: queue.counts,
        byType,
        waitingThreeDaysOrMore: old.slice(0, 10).map(({ title, waitingDays, reference }) => ({ title, waitingDays, reference })),
        deadlines: deadlines.map(({ name, label, daysLeft }) => ({ name, date: label, daysLeft })),
        unassignedStudents: unassigned,
        capacity: { hotGroups: capacity.hot.length, full, top: capacity.hot.slice(0, 5).map(({ course, type, groupNumber, seatsLeft, percent }) => ({ course, type, groupNumber, seatsLeft, percent })) },
      },
      cards: [
        {
          type: CARD.CHECKLIST,
          title: 'Today',
          items: [
            ...COORDINATOR_TYPES.filter((t) => byType[t].count).map((t) => ({ label: `${byType[t].count} ${WORDS[t]}`, done: false, detail: byType[t].oldest ? `oldest waited ${plural(byType[t].oldest.waitingDays, 'day')}` : '' })),
            ...deadlines.map((d) => ({ label: `${d.name === 'swap' ? 'Swap' : 'Advising'} deadline ${d.daysLeft === 0 ? 'today' : `in ${plural(d.daysLeft, 'day')}`}`, done: false, detail: d.label })),
            ...(unassigned ? [{ label: `${plural(unassigned, 'student')} without an advisor`, done: false }] : []),
          ],
        },
        {
          type: CARD.STAT,
          title: 'Advising season',
          items: [
            { label: 'Decisions waiting', value: queue.counts.total, ...(queue.counts.high && { tone: 'warning' }) },
            { label: `Waiting ${OLD_DAYS}+ days`, value: old.length },
            { label: 'Without an advisor', value: unassigned },
            { label: 'Groups 90%+ full', value: capacity.hot.length, hint: `${full} full` },
          ],
        },
      ],
      actions: [{ type: ACTION_TYPES.OPEN, label: 'Open pending work', to: '/pending-work' }],
    };
  },
});
