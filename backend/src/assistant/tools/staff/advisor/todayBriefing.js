import { defineTool, CARD, ACTION_TYPES } from '../../../contracts.js';
import { ApiError } from '../../../../utils/ApiError.js';
import { ROLES, STUDENT_TYPES } from '../../../../constants/enums.js';
import { Notification, User } from '../../../../models/index.js';
import { findCurrentTerm } from '../../../../services/termDeadlines.js';
import { advisorQueue } from '../../../services/workQueue/advisor.js';
import { cairoNow, upcomingDeadlines } from '../../../services/studentContext.js';
import { plural } from '../shared/extraHours.js';

/**
 * Hey Slotify staff tool: "Brief me on today" for an Advisor (brief 8.2). READ-ONLY.
 *   the top 5 items of the advisor's own work queue (services/workQueue/advisor.js)
 *   the current term's deadlines in the next 7 days (Africa/Cairo, the app's deadline rule)
 *   the advisor's unread notifications and how many arrived today (Cairo day)
 *   how many of their own active advising students are in each workflow status (req 122 statuses)
 */

const TOP = 5;

/** Start of "today" in Cairo as a Date (Cairo midnight), from a moment. */
export function cairoMidnight(now = new Date()) {
  const { minutes } = cairoNow(now);
  const d = new Date(now.getTime() - minutes * 60 * 1000);
  d.setUTCSeconds(0, 0);
  return d;
}

export default defineTool({
  name: 'advisor_today_briefing',
  description:
    "The Advisor's day in one answer: the top 5 to-dos for their own advising students, deadlines in the next 7 days, new and " +
    'unread notifications, and how many of their students are in each workflow status. Use it for "brief me on today", ' +
    '"what is my day like", "anything urgent today".',
  roles: [ROLES.ADVISOR],
  input: { type: 'object', properties: {}, additionalProperties: false },

  async run(_input, user) {
    if (user?.role !== ROLES.ADVISOR) throw new ApiError(403, 'This briefing is for Advisors'); // the registry checks too
    const now = new Date();
    const [queue, term, unread, newToday, byStatus] = await Promise.all([
      advisorQueue({ advisorId: user._id, limit: TOP, now }),
      findCurrentTerm().lean(),
      Notification.countDocuments({ user: user._id, isRead: false }),
      Notification.countDocuments({ user: user._id, createdAt: { $gte: cairoMidnight(now) } }),
      User.aggregate([
        { $match: { role: ROLES.STUDENT, 'student.studentType': STUDENT_TYPES.ADVISING, 'student.assignedAdvisor': user._id, isActive: true } },
        { $group: { _id: { $ifNull: ['$student.workflow.status', 'Not Started'] }, count: { $sum: 1 } } },
        { $sort: { count: -1 } },
      ]),
    ]);
    const deadlines = term ? upcomingDeadlines(term, now, 7) : [];
    const statuses = byStatus.map((s) => ({ status: s._id || 'Not Started', count: s.count }));

    const top = queue.items.slice(0, TOP);
    const summary = [
      queue.counts.total ? `${plural(queue.counts.total, 'to-do')} (${queue.counts.high} high)` : 'No to-dos for your students',
      top[0] ? `first: ${top[0].title}` : null,
      deadlines.length ? `deadlines this week: ${deadlines.map((d) => `${d.name} ${d.daysLeft === 0 ? 'today' : `in ${plural(d.daysLeft, 'day')}`}`).join(', ')}` : 'no deadline in the next 7 days',
      `${plural(unread, 'unread notification')} (${newToday} new today)`,
    ]
      .filter(Boolean)
      .join('; ');

    return {
      summary: `${summary}.`,
      data: {
        today: cairoNow(now).dateKey,
        todos: { counts: queue.counts, top: top.map(({ title, detail, priority, reason, waitingDays }) => ({ title, detail, priority, reason, waitingDays })) },
        deadlines: deadlines.map(({ name, label, daysLeft }) => ({ name, date: label, daysLeft })),
        notifications: { unread, newToday },
        studentsByStatus: statuses,
        students: queue.students,
      },
      cards: [
        {
          type: CARD.CHECKLIST,
          title: 'Today',
          items: [
            ...top.map((i) => ({ label: i.title, done: false, detail: `${i.priority} · ${i.reason}` })),
            ...deadlines.map((d) => ({ label: `${d.name === 'swap' ? 'Swap' : 'Advising'} deadline ${d.daysLeft === 0 ? 'today' : `in ${plural(d.daysLeft, 'day')}`}`, done: false, detail: d.label })),
          ],
        },
        {
          type: CARD.STAT,
          title: 'Your advising students',
          items: [
            { label: 'Students', value: queue.students },
            { label: 'To-dos', value: queue.counts.total, ...(queue.counts.high && { tone: 'warning' }) },
            { label: 'Unread notifications', value: unread, hint: `${newToday} new today` },
            ...statuses.slice(0, 4).map((s) => ({ label: s.status, value: s.count })),
          ],
        },
      ],
      actions: [
        { type: ACTION_TYPES.OPEN, label: 'Open advising scheduling', to: '/advising-scheduling' },
        ...(unread ? [{ type: ACTION_TYPES.OPEN, label: 'Open notifications', to: '/notifications' }] : []),
      ],
    };
  },
});
