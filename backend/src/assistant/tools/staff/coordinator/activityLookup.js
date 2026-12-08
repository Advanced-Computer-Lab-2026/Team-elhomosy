import { defineTool, CARD, ACTION_TYPES } from '../../../contracts.js';
import { ApiError } from '../../../../utils/ApiError.js';
import { escapeRegex } from '../../../../utils/query.js';
import { ROLES } from '../../../../constants/enums.js';
import { ScheduleActivity, SCHEDULE_ACTIONS } from '../../../../models/ScheduleActivity.js';
import { dateRange } from './financialSummary.js';

/**
 * Hey Slotify staff tool: the schedule activity history (brief 9.9). Req 123: "Each entry shows the student ID, action,
 * schedule version, staff member's full name, GUC email..." Req 124: filter by action type and date range. Req 125: search
 * by a student ID or the staff member's name or GUC email. Coordinator and Administrator (req 123 and the Activity history
 * page, /activity-history, allow both). READ-ONLY (the history is insert-only and written only by logActivity).
 */

const ACTION_WORDS = { processed: 'Processed', reopened: 'Reopened', back_to_draft: 'Back to draft', extra_hours_removed: 'Extra hours removed' }; // m01 activity.js labels
const DATE = '^\\d{4}-\\d{2}-\\d{2}$';

export default defineTool({
  name: 'coordinator_activity_lookup',
  description:
    'Searches the schedule activity history (processing, reopening, back to draft, extra hours removed): by student ID ' +
    '(studentQuery, e.g. 64-12345), by staff name or GUC email (staffQuery), by action, and between two dates (YYYY-MM-DD). ' +
    'Each entry: student ID, action, schedule version, staff name and email, reason, date. Use it for "what happened to ' +
    '64-12345\'s schedule this week", "what did Dr. Mansour reopen".',
  roles: [ROLES.COORDINATOR, ROLES.ADMIN],
  input: {
    type: 'object',
    properties: {
      studentQuery: { type: 'string', minLength: 2, maxLength: 20, description: 'A student ID or part of it' },
      staffQuery: { type: 'string', minLength: 2, maxLength: 60, description: "The staff member's name or GUC email" },
      action: { type: 'string', enum: Object.values(SCHEDULE_ACTIONS) },
      from: { type: 'string', pattern: DATE },
      to: { type: 'string', pattern: DATE },
      limit: { type: 'integer', minimum: 1, maximum: 25 },
    },
    additionalProperties: false,
  },

  async run(input, user) {
    if (![ROLES.COORDINATOR, ROLES.ADMIN].includes(user?.role)) throw new ApiError(403, 'The activity history is for the Coordinator and the Administrator'); // the registry checks too
    const rx = (s) => new RegExp(escapeRegex(s.trim()), 'i');
    const filter = {
      ...dateRange(input.from, input.to),
      ...(input.action && { action: input.action }),
      ...(input.studentQuery && { studentId: rx(input.studentQuery) }),
      ...(input.staffQuery && { $or: [{ 'staffSnapshot.fullName': rx(input.staffQuery) }, { 'staffSnapshot.email': rx(input.staffQuery) }] }),
    };
    const limit = input.limit ?? 10;
    const [total, rows] = await Promise.all([
      ScheduleActivity.countDocuments(filter),
      ScheduleActivity.find(filter, 'studentId action scheduleVersion staffSnapshot reason createdAt').sort({ createdAt: -1 }).limit(limit).lean(),
    ]);
    const when = (d) => new Date(d).toLocaleString('en-GB', { timeZone: 'Africa/Cairo', day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
    const entries = rows.map((r) => ({
      studentId: r.studentId,
      action: ACTION_WORDS[r.action] ?? r.action,
      version: r.scheduleVersion,
      staff: r.staffSnapshot?.fullName ?? null,
      staffEmail: r.staffSnapshot?.email ?? null,
      reason: r.reason ?? null,
      date: when(r.createdAt),
    }));
    return {
      summary: total
        ? `${total} history ${total === 1 ? 'entry' : 'entries'}${total > rows.length ? ` (latest ${rows.length})` : ''}: ${entries.slice(0, 5).map((e) => `${e.date} ${e.studentId} ${e.action} v${e.version} by ${e.staff}`).join('; ')}.`
        : 'No activity history entries match.',
      data: { total, entries },
      cards: entries.length
        ? [{ type: CARD.LIST, title: 'Schedule activity history', total, items: entries.map((e) => ({ label: `${e.studentId} · ${e.action} · v${e.version}`, detail: `${e.staff} (${e.staffEmail}) · ${e.date}${e.reason ? ` · ${e.reason}` : ''}`, status: e.action })) }]
        : undefined,
      actions: [{ type: ACTION_TYPES.OPEN, label: 'Open activity history', to: '/activity-history' }],
    };
  },
});
