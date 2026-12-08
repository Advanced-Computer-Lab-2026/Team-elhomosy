import { defineTool, CARD, ACTION_TYPES } from '../../../contracts.js';
import { ApiError } from '../../../../utils/ApiError.js';
import { ROLES } from '../../../../constants/enums.js';
import { planNextTerm } from '../../../services/coursePlanner.js';
import { findAdvisingStudents, pickOne } from '../shared/students.js';

/**
 * Hey Slotify staff tool: "Suggest courses for Malak next term" (brief 8.7). A THIN wrapper around Person A's course
 * planner: planNextTerm(studentId, { viewer: user }) in services/coursePlanner.js does everything (hard rules of reqs
 * 62-72, the viewer check of reqs 50 / 53). Nothing is copied here. Every result is "Suggestion — you decide". READ-ONLY.
 */

const LABEL = 'Suggestion — you decide';
const ID = '^[0-9a-fA-F]{24}$';
const short = (c) => (c.code === 'BACHELOR-PROJECT' ? 'bachelor project' : c.code.startsWith('ELECTIVE') ? 'an elective' : c.code);

export default defineTool({
  name: 'advisor_course_suggestions',
  description:
    "Suggested courses for an advising student's next term (or termId), found by name or student ID: the course planner's " +
    'three bundles (Fastest to graduate, Balanced, Lighter load) within the allowance, mandatory courses first, with reasons ' +
    'and "Be careful" warnings (student estimates). Always a suggestion: the advisor decides and builds the schedule.',
  roles: [ROLES.ADVISOR],
  input: {
    type: 'object',
    properties: { query: { type: 'string', minLength: 2, maxLength: 60 }, termId: { type: 'string', pattern: ID } },
    required: ['query'],
    additionalProperties: false,
  },

  async run(input, user) {
    if (user?.role !== ROLES.ADVISOR) throw new ApiError(403, 'Course suggestions here are for Advisors'); // the registry checks too
    const pick = pickOne(await findAdvisingStudents(input.query), input.query);
    if (pick.result) return pick.result;
    const s = pick.student;
    const plan = await planNextTerm(s._id, { viewer: user, termId: input.termId ?? null });
    const { fastest, balanced, lighter } = plan.bundles;
    const line = (b) => `${b.label}: ${b.courses.map(short).join(', ') || 'nothing fits'} (${b.totalHours} of ${b.allowance} h)${b.warnings.length ? ` — ${b.warnings.join(' ')}` : ''}`;
    const term = (b) => ({
      label: b.label,
      hours: b.totalHours,
      allowance: b.allowance,
      courses: b.courses.map((c) => ({ code: c.code, name: c.name, creditHours: c.creditHours, kind: c.kind, why: c.why, warnings: c.warnings, estimate: c.estimate })),
      warnings: b.warnings,
      info: b.info,
      bachelorHumanities: b.bachelorHumanities,
      leftOut: b.leftOut,
    });
    return {
      summary: `${LABEL}. For ${s.fullName} in ${plan.target.label} (allowance ${plan.allowance} h, based on semester ${plan.semester}): ${line(fastest)}. ${line(balanced)}. ${line(lighter)}.`,
      data: { label: LABEL, student: { name: s.fullName, studentId: s.student.studentId }, ...plan },
      cards: [
        {
          type: CARD.COURSE_PLAN,
          title: `${LABEL}: ${s.fullName}, ${plan.target.label}`,
          target: plan.target.label,
          estimated: !fastest.clashChecked,
          allowance: plan.allowance,
          semester: plan.semester,
          terms: [term(fastest), term(balanced), term(lighter)],
          leftOut: plan.notPossible.slice(0, 25),
          extraHours: plan.extraHours,
          notes: [LABEL, ...plan.notes],
          estimateLabel: 'student estimates',
        },
      ],
      actions: [{ type: ACTION_TYPES.OPEN, label: 'Open the schedule builder', to: `/advising-scheduling/${s._id}/courses` }],
    };
  },
});
