import { defineTool, CARD, ACTION_TYPES } from '../../../contracts.js';
import { ApiError } from '../../../../utils/ApiError.js';
import { ROLES, STUDENT_TYPES } from '../../../../constants/enums.js';
import { User } from '../../../../models/index.js';

/**
 * Hey Slotify staff tool: advising students with no advisor and each advisor's load (brief 9.6). Req 14: the Coordinator
 * "assign[s] or reassign[s] an advisor to an advising student". It never assigns: "lowest load" is only a labelled
 * suggestion; the Coordinator assigns in Advising scheduling (the Assign advisor pop-up). READ-ONLY.
 */

const LIMIT = 25;

/** Pure: advisors sorted by load (fewest students first, then name). */
export const byLoad = (advisors) => [...advisors].sort((a, b) => a.students - b.students || a.name.localeCompare(b.name));

export default defineTool({
  name: 'coordinator_unassigned_students',
  description:
    'Advising students who have no advisor yet, and how many students each advisor in the advising system has, so the ' +
    'Coordinator can choose who to assign. Use it for "who has no advisor", "which advisor has the fewest students". ' +
    'It never assigns anyone.',
  roles: [ROLES.COORDINATOR],
  input: { type: 'object', properties: {}, additionalProperties: false },

  async run(_input, user) {
    if (user?.role !== ROLES.COORDINATOR) throw new ApiError(403, 'This list is for the Coordinator'); // the registry checks too
    const base = { role: ROLES.STUDENT, 'student.studentType': STUDENT_TYPES.ADVISING, isActive: true };
    const [total, students, advisors, loads] = await Promise.all([
      User.countDocuments({ ...base, 'student.assignedAdvisor': null }),
      User.find({ ...base, 'student.assignedAdvisor': null }, 'fullName student.studentId student.major student.currentSemester').sort({ fullName: 1 }).limit(LIMIT).lean(),
      User.find({ role: ROLES.ADVISOR, isActive: true, 'advisor.inAdvisingSystem': true }, 'fullName').lean(),
      User.aggregate([
        { $match: { ...base, 'student.assignedAdvisor': { $ne: null } } },
        { $group: { _id: '$student.assignedAdvisor', count: { $sum: 1 } } },
      ]),
    ]);
    const count = new Map(loads.map((l) => [String(l._id), l.count]));
    const load = byLoad(advisors.map((a) => ({ name: a.fullName, students: count.get(String(a._id)) ?? 0 })));
    const lowest = load[0];
    const suggestion = total && lowest ? `Suggestion — you decide: ${lowest.name} has the fewest students (${lowest.students}).` : '';
    return {
      summary: total
        ? `${total} advising ${total === 1 ? 'student has' : 'students have'} no advisor: ${students.slice(0, 8).map((s) => `${s.fullName} (${s.student.studentId})`).join(', ')}${total > 8 ? ', …' : ''}. ${suggestion}`
        : 'Every active advising student has an advisor.',
      data: {
        total,
        students: students.map((s) => ({ name: s.fullName, studentId: s.student.studentId, major: s.student.major, semester: s.student.currentSemester, link: `/advising-scheduling/${s._id}/courses` })),
        advisorLoad: load,
        suggestion: suggestion || null,
      },
      cards: [
        ...(students.length ? [{ type: CARD.LIST, title: 'Without an advisor', total, items: students.map((s) => ({ label: `${s.fullName} (${s.student.studentId})`, detail: `${s.student.major} · semester ${s.student.currentSemester}`, to: `/advising-scheduling/${s._id}/courses` })) }] : []),
        { type: CARD.LIST, title: 'Advisor load (students assigned)', items: load.map((a) => ({ label: a.name, detail: `${a.students} ${a.students === 1 ? 'student' : 'students'}` })) },
      ],
      actions: [{ type: ACTION_TYPES.OPEN, label: 'Open advising scheduling', to: '/advising-scheduling' }],
    };
  },
});
