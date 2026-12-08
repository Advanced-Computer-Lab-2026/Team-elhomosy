import { defineTool, CARD, ACTION_TYPES } from '../../../contracts.js';
import { ApiError } from '../../../../utils/ApiError.js';
import { ROLES } from '../../../../constants/enums.js';
import { GraduationPlan } from '../../../../models/index.js';
import { graduationPlanChecks } from '../../../../controllers/m10-academic.controller.js';
import { findAdvisingStudents, pickOne } from '../shared/students.js';

/**
 * Hey Slotify staff tool: "Can Rana's plan be submitted?" (brief 8.10). Req 107: "Submission is allowed only when every
 * remaining course is assigned to the next Winter, Spring or Summer term, or when the only unassigned failed course has an
 * approved exit-exam request." Req 103: seasons, prerequisite order, each term within the credit-hour limit. The checks are
 * the plan builder's own (graduationPlanChecks in m10, what Submit runs). ONLY plans this advisor created (reqs 106, 110:
 * "A draft is visible only to the Advisor who created it"). READ-ONLY.
 */

export default defineTool({
  name: 'advisor_graduation_check',
  description:
    "Checks the Advisor's OWN graduation plan for a student (found by name or student ID): its status, and for a draft whether " +
    'it can be submitted (req 107) with everything that blocks it: unassigned courses, seasons, prerequisites, credit limits, ' +
    'published offerings, the exit-exam exception. Use it for "can Rana\'s plan be submitted", "what is missing in her plan".',
  roles: [ROLES.ADVISOR],
  input: { type: 'object', properties: { query: { type: 'string', minLength: 2, maxLength: 60 } }, required: ['query'], additionalProperties: false },

  async run(input, user) {
    if (user?.role !== ROLES.ADVISOR) throw new ApiError(403, 'Plan checks are for Advisors'); // the registry checks too
    const pick = pickOne(await findAdvisingStudents(input.query), input.query);
    if (pick.result) return pick.result;
    const s = pick.student;
    const link = { type: ACTION_TYPES.OPEN, label: 'Open the graduation plan', to: `/advising-students/${s._id}/graduation-plan` };
    // reqs 106 / 110: only a plan THIS advisor created (never another advisor's draft)
    const plan = await GraduationPlan.findOne({ student: s._id, advisor: user._id }).sort({ createdAt: -1 }).lean();
    if (!plan) {
      return { summary: `You have no graduation plan for ${s.fullName}.`, data: { student: { name: s.fullName, studentId: s.student.studentId }, plan: null }, actions: [link] };
    }
    const terms = (plan.terms ?? []).map((t) => ({ season: t.season, year: t.year, courses: t.plannedCourses ?? [] }));
    const termText = terms.map((t) => `${t.season} ${t.year}: ${t.courses.length}`).join(', ');
    if (plan.status !== 'Draft') {
      const what = {
        Submitted: 'It was submitted and is waiting for the Coordinator (read-only, req 107).',
        Accepted: 'The Coordinator accepted it.',
        Rejected: `The Coordinator rejected it${plan.coordinatorNotes ? `: "${plan.coordinatorNotes}"` : ''}.`,
      }[plan.status] ?? '';
      return {
        summary: `Your plan for ${s.fullName} is ${plan.status}. ${what}`,
        data: { student: { name: s.fullName, studentId: s.student.studentId }, status: plan.status, terms, coordinatorNotes: plan.coordinatorNotes || null },
        actions: [link],
      };
    }
    const r = await graduationPlanChecks(s, terms, { isDraft: false }); // what Submit checks, read-only
    const blockers = [...r.errors, ...r.problems];
    const can = blockers.length === 0;
    return {
      summary: can
        ? `Your draft plan for ${s.fullName} passes every submit check (${termText} courses${r.exitExamCode ? `; ${r.exitExamCode} is covered by the approved exit exam` : ''}). You submit it on the plan page.`
        : `Your draft plan for ${s.fullName} cannot be submitted yet: ${blockers.slice(0, 6).join(' ')}${blockers.length > 6 ? ` (+${blockers.length - 6} more)` : ''}`,
      data: {
        student: { name: s.fullName, studentId: s.student.studentId },
        status: plan.status,
        canSubmit: can,
        blockers,
        unassigned: r.unassigned.map((i) => ({ key: i.planKey, name: i.courseName })),
        exitExamCourse: r.exitExamCode ?? null,
        terms,
      },
      cards: [
        {
          type: CARD.CHECKLIST,
          title: `Submit checks: ${s.fullName}`,
          items: can ? [{ label: 'Every submit check passes', done: true }] : blockers.slice(0, 25).map((b) => ({ label: b, done: false })),
        },
      ],
      actions: [link],
    };
  },
});
