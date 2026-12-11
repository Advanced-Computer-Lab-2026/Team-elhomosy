import { defineTool, CARD } from '../../../contracts.js';
import { ApiError } from '../../../../utils/ApiError.js';
import { ROLES } from '../../../../constants/enums.js';
import { loadAttempts, mandatoryRemovalChecks } from '../../../../controllers/m10-academic.controller.js';
import { mandatoryCandidates } from '../../../../services/m09-schedule-rules.js';
import { canonicalCode } from '../../../services/coursePlanner.js';
import { createPending } from '../../../actions/store.js';
import { targetId } from '../../system/pages.js';
import { findAdvisingStudents, pickOne } from '../shared/students.js';
import { CASE_TO_REASON, PLACEHOLDER, draftReason, makeupOpen } from './draftRemovalReason.js';

/**
 * Hey Slotify, phase 4g (req 64): PROPOSES a mandatory-course removal request for one of the Advisor's OWN students.
 * The case is checked with the removal pop-up's own rules (mandatoryRemovalChecks in m10, read-only): a case that does
 * not apply, a course that is not mandatory, or a request already pending gives NO proposal, only the reason. A drafted
 * reason with a [YOUR REASON] placeholder gives no proposal either: the Advisor must say the reason. NOTHING is sent:
 * the request is created only if the Advisor's very next message is a clear yes (request_mandatory_removal).
 */

/** The pop-up's own labels (RemovalRequestModal REASONS). */
const REASON_LABEL = {
  wrong_designation_makeup: 'Wrong makeup designation',
  deferral_over_157_hours: 'Deferral: student completed more than 157 hours',
  deferral_restricted_pair: 'Deferral: restricted CS/Math/Physics pair this term',
  other: 'Other reason',
};
/** The real consequence (m10 create + m09 decideRemovalRequest), for the card. */
export const REMOVAL_CONSEQUENCE =
  "The request goes to the Coordinators, who are notified and decide. Until then the course stays mandatory and stays in the draft. If approved, it is no longer mandatory this term and is taken out of the draft (or a schedule ready for review); a processed schedule isn't changed. If rejected, it stays mandatory.";

export default defineTool({
  name: 'advisor_removal_propose',
  proposal: true,
  description:
    "PROPOSES a mandatory-course removal request (req 64) for one of the Advisor's OWN students: case makeup_eligibility, over_157_hours, restricted_pair or other. The Advisor states the student, the course, the case and (for restricted_pair / other, or to use their own words) the reason. It checks the case with the app's own rules; if it does not apply there is no proposal. NOTHING is sent: show the proposal and ask 'Should I send this?'; it is sent only if the Advisor's very next message is a clear yes (confirm_pending_action). The Coordinator decides, never you.",
  roles: [ROLES.ADVISOR],
  input: {
    type: 'object',
    properties: {
      studentQuery: { type: 'string', minLength: 2, maxLength: 60 },
      courseCode: { type: 'string', minLength: 3, maxLength: 20 },
      case: { type: 'string', enum: Object.keys(CASE_TO_REASON) },
      reason: { type: 'string', maxLength: 1000, description: "The Advisor's own reason, word for word (leave out to draft one)" },
    },
    required: ['studentQuery', 'courseCode', 'case'],
    additionalProperties: false,
  },

  async run(input, user, ctx) {
    if (user?.role !== ROLES.ADVISOR) throw new ApiError(403, 'Removal requests are sent by Advisors'); // the registry checks too
    const pick = pickOne(await findAdvisingStudents(input.studentQuery, { advisorId: user._id }), input.studentQuery, { mineOnly: true });
    if (pick.result) return pick.result;
    const s = pick.student;
    const [attempts, candidates] = await Promise.all([loadAttempts(s._id), mandatoryCandidates(s._id)]);
    const code = canonicalCode(input.courseCode, candidates.map((c) => c.courseCode));
    const reasonType = CASE_TO_REASON[input.case];
    const courseAttempts = attempts.filter((a) => a.courseCode === code);
    const own = input.reason?.trim();
    const reason = own || draftReason({ kase: input.case, name: s.fullName, code, completedHours: s.student.completedHours ?? 0, makeup: makeupOpen(courseAttempts, candidates.length) });
    const who = { name: s.fullName, studentId: s.student.studentId };
    if (reason.includes(PLACEHOLDER)) {
      return {
        summary: `No proposal yet: for ${input.case === 'other' ? 'an "other" reason' : 'a restricted pair'} only you know the reason. Tell me the reason in your own words (for a restricted pair, which courses), then I'll propose it.`,
        data: { proposed: false, needsReason: true, student: who, course: code, case: input.case },
      };
    }

    // the pop-up's own rules, read-only: no proposal when one of them fails
    let checked;
    try {
      checked = await mandatoryRemovalChecks(user, String(s._id), { courseCode: code, reasonType, reason });
    } catch (err) {
      if (!(err instanceof ApiError) || err.statusCode >= 500) throw err;
      const why = [err.message, ...(err.details?.errors ?? [])].join(': ').replace(/\.$/, '');
      return { summary: `No proposal: ${why}. Nothing was sent.`, data: { proposed: false, problem: why, student: who, course: code, case: input.case } };
    }

    const changes = [
      { label: 'Student', before: '', after: `${s.fullName} (${s.student.studentId})` },
      { label: 'Course', before: 'Mandatory', after: `${checked.code}: removal requested (Pending)` },
      { label: 'Reason type', before: '', after: REASON_LABEL[reasonType] },
      { label: 'Reason', before: '', after: reason },
      { label: 'What happens', before: 'No request', after: REMOVAL_CONSEQUENCE },
    ];
    const pending = createPending(user, 'request_mandatory_removal', { studentId: String(s._id), body: { courseCode: checked.code, reasonType, reason }, changes }, null, ctx ?? {});
    const summary = `Not sent yet. ${REMOVAL_CONSEQUENCE} Say yes to send it, or tell me what to change.`;
    return {
      summary: `Proposed: request the removal of ${checked.code} for ${s.fullName} (${REASON_LABEL[reasonType]}). ${own ? 'Your reason' : 'Drafted reason'}: "${reason}". Not sent yet. Ask: Should I send this?`,
      data: { proposed: true, actionId: pending.id, expiresAt: pending.expiresAt, student: who, course: checked.code, reasonType, reason, reasonIsDraft: !own },
      cards: [{ type: CARD.CONFIRM_ACTION, actionId: pending.id, title: `Request removal of ${checked.code}?`, summary, changes, expiresAt: pending.expiresAt }],
      // "watch it fill it in": the builder's Choose courses step -> ring the course -> open its removal pop-up with these
      // values (the page's own state; it sends nothing) -> ring Send request
      steps: [
        { op: 'open', to: `/advising-scheduling/${s._id}/courses` },
        { op: 'highlight', target: targetId('builder.course', checked.code) },
        { op: 'fill', target: 'removal.form', value: { courseCode: checked.code, reasonType, reason } },
        { op: 'highlight', target: 'removal.send' },
      ],
    };
  },
});
