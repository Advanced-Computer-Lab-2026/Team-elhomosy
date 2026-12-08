import { defineTool, CARD, ACTION_TYPES } from '../../../contracts.js';
import { ApiError } from '../../../../utils/ApiError.js';
import { ROLES } from '../../../../constants/enums.js';
import { loadAttempts, removalReasonProblem } from '../../../../controllers/m10-academic.controller.js';
import { mandatoryCandidates } from '../../../../services/m09-schedule-rules.js';
import { canonicalCode } from '../../../services/coursePlanner.js';
import { findAdvisingStudents, pickOne } from '../shared/students.js';

/**
 * Hey Slotify staff tool: "Help me write the reason for removing PHYS 202 for Ali" (brief 8.9). Req 64: "Valid cases
 * include an incorrect mandatory designation due to first- or second-makeup eligibility, or deferral when the student
 * completed more than 157 hours or would otherwise take restricted pairs of CS, Math or Physics courses in the same term.
 * Students always receive a first makeup. A second makeup is available only when the student has one or two failed courses."
 * The case is checked with the removal page's own rule (removalReasonProblem in m10). Only the student's own advisor
 * requests a removal. It returns a DRAFT reason the advisor edits and sends in the builder's removal pop-up; it never
 * submits. READ-ONLY.
 */

/** The tool's cases -> the removal request's reasonType (MandatoryRemovalRequest / the pop-up's REASONS). */
export const CASE_TO_REASON = Object.freeze({
  makeup_eligibility: 'wrong_designation_makeup',
  over_157_hours: 'deferral_over_157_hours',
  restricted_pair: 'deferral_restricted_pair',
  other: 'other',
});
export const PLACEHOLDER = '[YOUR REASON]';
const MAX_REASON = 500;

/** Pure: which makeup is still open for this course ("first" | "second" | null), the same reading as removalReasonProblem. */
export function makeupOpen(attempts, failedCount) {
  const hasFirst = attempts.some((a) => a.season === 'First Makeup');
  const hasSecond = attempts.some((a) => a.season === 'Second Makeup');
  if (!hasFirst && !hasSecond) return 'first';
  if (hasFirst && !hasSecond && failedCount <= 2) return 'second';
  return null;
}

/** Pure: a short, neutral draft reason (at least 10 characters; a placeholder where only the advisor knows the reason). */
export function draftReason({ kase, name, code, completedHours, makeup, extra }) {
  const more = extra ? ` ${extra}` : '';
  const text = {
    makeup_eligibility: `${code} is marked mandatory, but ${name} is still eligible for a ${makeup ?? PLACEHOLDER} makeup in this course (req 64), so it should not be mandatory this term.${more}`,
    over_157_hours: `${name} has completed ${completedHours} credit hours (more than 157), so ${code} can be deferred (req 64).${more}`,
    restricted_pair: `Taking ${code} this term would put ${name} in a restricted pair of CS, Math or Physics courses in the same term, so it should be deferred (req 64). The pair: ${extra || PLACEHOLDER}.`,
    other: `${code}: ${extra || PLACEHOLDER}`,
  }[kase];
  return text.slice(0, MAX_REASON);
}

export default defineTool({
  name: 'advisor_draft_removal_reason',
  description:
    "Drafts the reason for a mandatory-course removal request for one of the Advisor's OWN students: case makeup_eligibility, " +
    'over_157_hours, restricted_pair or other (req 64). It first checks the case with the app\'s own rule (completed hours, ' +
    'makeups, failed-course count) and returns a short draft the Advisor edits and sends in the schedule builder\'s removal ' +
    'pop-up. It never submits. Pass anything the Advisor wants said as extraContext.',
  roles: [ROLES.ADVISOR],
  input: {
    type: 'object',
    properties: {
      studentQuery: { type: 'string', minLength: 2, maxLength: 60 },
      courseCode: { type: 'string', minLength: 3, maxLength: 20 },
      case: { type: 'string', enum: Object.keys(CASE_TO_REASON) },
      extraContext: { type: 'string', maxLength: 300 },
    },
    required: ['studentQuery', 'courseCode', 'case'],
    additionalProperties: false,
  },

  async run(input, user) {
    if (user?.role !== ROLES.ADVISOR) throw new ApiError(403, 'Removal reasons are drafted for Advisors'); // the registry checks too
    const pick = pickOne(await findAdvisingStudents(input.studentQuery, { advisorId: user._id }), input.studentQuery, { mineOnly: true });
    if (pick.result) return pick.result;
    const s = pick.student;
    const [attempts, candidates] = await Promise.all([loadAttempts(s._id), mandatoryCandidates(s._id)]);
    const code = canonicalCode(input.courseCode, candidates.map((c) => c.courseCode));
    const candidate = candidates.find((c) => c.courseCode === code);
    if (!candidate) throw new ApiError(400, `${input.courseCode} is not a failed or unattended course of ${s.fullName}, so it is not mandatory`);

    const reasonType = CASE_TO_REASON[input.case];
    const courseAttempts = attempts.filter((a) => a.courseCode === code);
    const problem = removalReasonProblem(s, reasonType, { attempts: courseAttempts }, candidates.length); // the page's own rule
    const facts = { completedHours: s.student.completedHours ?? 0, failedOrUnattendedCourses: candidates.length, attempts: courseAttempts.map((a) => `${a.season} ${a.academicYear}: ${a.status === 'unattended' ? 'Unattended' : a.grade ?? a.status}`) };
    const link = `/advising-scheduling/${s._id}/courses`;
    if (problem) {
      return {
        summary: `This case does not apply to ${s.fullName} for ${code}: ${problem} No reason was drafted; choose another case or explain it as "other".`,
        data: { student: { name: s.fullName, studentId: s.student.studentId }, course: code, case: input.case, applies: false, problem, facts },
        actions: [{ type: ACTION_TYPES.OPEN, label: 'Open the schedule builder', to: link }],
      };
    }
    const text = draftReason({ kase: input.case, name: s.fullName, code, completedHours: facts.completedHours, makeup: makeupOpen(courseAttempts, candidates.length), extra: input.extraContext?.trim() });
    const needsReason = text.includes(PLACEHOLDER);
    return {
      summary: `Draft removal reason for ${code} (${s.fullName}) is ready to edit${needsReason ? `; it has a ${PLACEHOLDER} placeholder for what only you know` : ''}. You send it from the removal pop-up in the schedule builder; the Coordinator decides.`,
      data: { student: { name: s.fullName, studentId: s.student.studentId }, course: code, case: input.case, reasonType, applies: true, draft: text, needsReason, facts },
      cards: [{ type: CARD.DRAFT_TEXT, title: `Draft removal reason: ${code}`, text, field: 'reason', to: link }],
      actions: [{ type: ACTION_TYPES.PREFILL, label: 'Use this reason', to: link, prefill: { field: 'reason', value: text } }],
    };
  },
});
