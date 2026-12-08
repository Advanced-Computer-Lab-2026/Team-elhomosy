import { defineTool, CARD, ACTION_TYPES } from '../../../contracts.js';
import { ApiError } from '../../../../utils/ApiError.js';
import { ROLES, STUDENT_TYPES } from '../../../../constants/enums.js';
import { StudentSchedule, Term, User } from '../../../../models/index.js';
import { AWAITING_TYPES } from '../../../../controllers/m01-dashboard.controller.js';

/**
 * Hey Slotify staff tool: the system in one answer (brief 10.9): the current term, active students per type, this term's
 * schedules by kind and status, and the requests waiting per type (the pending-work dashboard's own rules, req 122).
 * The Administrator is read-only in schedules (req 31). READ-ONLY.
 */
const STATUS_WORDS = { draft: 'Draft', ready_for_review: 'Ready for Student Review', processed: 'Processed' };

export default defineTool({
  name: 'admin_system_overview',
  description:
    'A dashboard in one answer: the current term, how many active normal and advising students, how many schedules this term per ' +
    'kind and status, and how many requests are waiting per type. Use it for "give me an overview", "how is the system doing".',
  roles: [ROLES.ADMIN],
  input: { type: 'object', properties: {}, additionalProperties: false },
  async run(_input, user) {
    if (user?.role !== ROLES.ADMIN) throw new ApiError(403, 'The system overview is for the Administrator'); // the registry checks too
    const term = await Term.findOne({ isCurrent: true }).lean();
    const [students, schedules, waiting] = await Promise.all([
      User.aggregate([{ $match: { role: ROLES.STUDENT, isActive: true } }, { $group: { _id: '$student.studentType', count: { $sum: 1 } } }]),
      term ? StudentSchedule.aggregate([{ $match: { term: term._id } }, { $group: { _id: { kind: '$kind', status: '$status' }, count: { $sum: 1 } } }]) : [],
      Promise.all(AWAITING_TYPES.map((t) => t.model.countDocuments(t.match))),
    ]);
    const perType = Object.fromEntries(students.map((s) => [s._id ?? 'unknown', s.count]));
    const sched = schedules.map((s) => ({ kind: s._id.kind, status: STATUS_WORDS[s._id.status] ?? s._id.status, count: s.count })).sort((a, b) => a.kind.localeCompare(b.kind) || b.count - a.count);
    const requests = AWAITING_TYPES.map((t, i) => ({ type: t.type, label: t.label, waitingOn: t.waitingOn, count: waiting[i] }));
    const name = term ? `${term.season} ${term.academicYear}` : null;
    return {
      summary: `${name ? `Current term ${name}` : 'No current term is set'}. Active students: ${perType[STUDENT_TYPES.NORMAL] ?? 0} normal, ${perType[STUDENT_TYPES.ADVISING] ?? 0} advising. ${
        sched.length ? `Schedules this term: ${sched.map((s) => `${s.count} ${s.kind} ${s.status}`).join(', ')}.` : ''
      } Waiting: ${requests.filter((r) => r.count).map((r) => `${r.count} ${r.label.toLowerCase()}`).join(', ') || 'nothing'}.`,
      data: { term: name, students: { normal: perType[STUDENT_TYPES.NORMAL] ?? 0, advising: perType[STUDENT_TYPES.ADVISING] ?? 0 }, schedules: sched, requestsWaiting: requests },
      cards: [
        { type: CARD.STAT, title: name ?? 'No current term', items: [{ label: 'Normal students', value: perType[STUDENT_TYPES.NORMAL] ?? 0 }, { label: 'Advising students', value: perType[STUDENT_TYPES.ADVISING] ?? 0 }, ...requests.filter((r) => r.count).map((r) => ({ label: r.label, value: r.count, hint: `waiting on ${r.waitingOn}` }))] },
        ...(sched.length ? [{ type: CARD.LIST, title: 'Schedules this term', items: sched.map((s) => ({ label: `${s.kind} · ${s.status}`, detail: String(s.count) })) }] : []),
      ],
      actions: [{ type: ACTION_TYPES.OPEN, label: 'Open academic terms', to: '/terms' }],
    };
  },
});
