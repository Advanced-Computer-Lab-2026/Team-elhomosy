import { defineTool, CARD, ACTION_TYPES } from '../../../contracts.js';
import { ApiError } from '../../../../utils/ApiError.js';
import { ROLES, STUDENT_TYPES } from '../../../../constants/enums.js';
import { ExitExamRequest, ExtraHoursRequest, GraduationPlan, MandatoryRemovalRequest, StudentSchedule, User } from '../../../../models/index.js';
import { findCurrentTerm } from '../../../../services/termDeadlines.js';
import { AWAITING_TYPES } from '../../../../controllers/m01-dashboard.controller.js';

/**
 * Hey Slotify staff tool: which advisors have the most open work (brief 9.10). Per advisor in the advising system: their
 * active advising students, how many have no schedule this term, how many are Ready to Process, and the requests they sent
 * that wait for the Coordinator (the pending-work dashboard's own "waiting" rules, req 122). It only reads; no messages are
 * sent. READ-ONLY.
 */

const rule = (type) => AWAITING_TYPES.find((t) => t.type === type).match;
const REQUESTS = [
  ['extra_hours', ExtraHoursRequest],
  ['mandatory_removal', MandatoryRemovalRequest],
  ['exit_exam', ExitExamRequest],
  ['graduation_plan', GraduationPlan],
];

/** Pure: per advisor, the total open work (not started + ready to process + requests waiting), largest first. */
export const byOpenWork = (rows) =>
  [...rows].map((r) => ({ ...r, openWork: r.notStarted + r.readyToProcess + r.requestsWaiting })).sort((a, b) => b.openWork - a.openWork || a.name.localeCompare(b.name));

export default defineTool({
  name: 'coordinator_advisor_overview',
  description:
    'Per advisor in the advising system: active advising students, schedules not started this term, schedules Ready to Process, ' +
    'and their requests waiting for the Coordinator (extra hours, removals, exit exams, graduation plans), most open work first. ' +
    'Use it for "which advisors have the most open work", "how is Dr. Mansour doing".',
  roles: [ROLES.COORDINATOR],
  input: { type: 'object', properties: { limit: { type: 'integer', minimum: 1, maximum: 25 } }, additionalProperties: false },

  async run(input, user) {
    if (user?.role !== ROLES.COORDINATOR) throw new ApiError(403, 'This overview is for the Coordinator'); // the registry checks too
    const term = await findCurrentTerm().lean();
    const advisors = await User.find({ role: ROLES.ADVISOR, isActive: true, 'advisor.inAdvisingSystem': true }, 'fullName').limit(200).lean();
    const ids = advisors.map((a) => a._id);
    const students = await User.find({ role: ROLES.STUDENT, 'student.studentType': STUDENT_TYPES.ADVISING, isActive: true, 'student.assignedAdvisor': { $in: ids } }, 'student.assignedAdvisor student.workflow.status').lean();
    const withSchedule = term ? new Set((await StudentSchedule.distinct('student', { term: term._id, kind: 'advising', student: { $in: students.map((s) => s._id) } })).map(String)) : new Set();
    const waiting = await Promise.all(REQUESTS.map(([type, Model]) => Model.aggregate([{ $match: { ...rule(type), advisor: { $in: ids } } }, { $group: { _id: '$advisor', count: { $sum: 1 } } }])));
    const reqCount = new Map();
    for (const list of waiting) for (const g of list) reqCount.set(String(g._id), (reqCount.get(String(g._id)) ?? 0) + g.count);

    const rows = byOpenWork(
      advisors.map((a) => {
        const mine = students.filter((s) => String(s.student.assignedAdvisor) === String(a._id));
        return {
          name: a.fullName,
          students: mine.length,
          notStarted: mine.filter((s) => !withSchedule.has(String(s._id))).length,
          readyToProcess: mine.filter((s) => s.student.workflow?.status === 'Ready to Process').length,
          requestsWaiting: reqCount.get(String(a._id)) ?? 0,
        };
      })
    );
    const shown = rows.slice(0, input.limit ?? 10);
    return {
      summary: rows.length
        ? `${rows.length} advisors in the advising system. Most open work: ${shown.slice(0, 5).map((r) => `${r.name} (${r.openWork}: ${r.notStarted} not started, ${r.readyToProcess} ready to process, ${r.requestsWaiting} requests waiting)`).join('; ')}.`
        : 'No advisor is in the advising system.',
      data: { term: term ? `${term.season} ${term.academicYear}` : null, advisors: shown, total: rows.length },
      cards: shown.length
        ? [{ type: CARD.LIST, title: 'Open work per advisor', total: rows.length, items: shown.map((r) => ({ label: `${r.name} · ${r.students} students`, detail: `${r.notStarted} not started · ${r.readyToProcess} ready to process · ${r.requestsWaiting} requests waiting`, status: String(r.openWork) })) }]
        : undefined,
      actions: [{ type: ACTION_TYPES.OPEN, label: 'Open advisors', to: '/advisors' }],
    };
  },
});
