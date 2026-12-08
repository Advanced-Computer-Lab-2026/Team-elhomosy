import { defineTool, CARD, ACTION_TYPES } from '../../../contracts.js';
import { ApiError } from '../../../../utils/ApiError.js';
import { studentSearch } from '../../../../utils/query.js';
import { ROLES, STUDENT_TYPES } from '../../../../constants/enums.js';
import { User } from '../../../../models/index.js';
import { AWAITING_TYPES } from '../../../../controllers/m01-dashboard.controller.js';
import { getAdvisingEligibility, getMandatoryCandidates } from '../../../../controllers/m10-academic.controller.js';
import { getStudentPreferences } from '../../../../controllers/m08-templates.controller.js';
import { getExtraHoursOptions } from '../../../../controllers/m08-extra-hours.controller.js';
import { callHandler } from '../shared/callHandler.js';

/**
 * Hey Slotify staff tool (Person B): "Brief me on Youssef". Everything an Advisor needs about ONE advising student,
 * taken from the pages' own handlers so the brief always agrees with them (READ-ONLY):
 *   eligibility       Module 10, req 59: workflow status, advising reasons, credit allowance, bachelor eligibility
 *   mandatory courses Module 10, req 61: never passed, latest attempt failed or unattended (minus approved removals)
 *   preferences       Module 8, req 58: the submitted scheduling preferences
 *   extra hours       Module 8, req 83: how many extra hours are possible now (the student's OWN advisor only)
 *   waiting requests  the pending-work dashboard's rules (req 122), for this student
 * Each part is optional: if one cannot be read (for example extra hours for another advisor's student), the rest
 * still comes back and the brief says what is missing.
 */

const MAX_MATCHES = 6;
const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const sameId = (a, b) => String(a?._id ?? a) === String(b?._id ?? b);

/** Runs one page handler; a refusal or failure becomes { unavailable: reason } instead of failing the whole brief. */
async function part(handler, req) {
  try {
    return await callHandler(handler, req);
  } catch (err) {
    return { unavailable: err?.message ?? 'Could not be read' };
  }
}

/** The ACTIVE advising students matching a name or student ID (as the student lists search: ID, name or email). */
function findStudents(query) {
  return User.find(
    { role: ROLES.STUDENT, 'student.studentType': STUDENT_TYPES.ADVISING, isActive: true, ...studentSearch(query) },
    'fullName student.studentId student.major student.currentSemester student.gpa student.academicStanding student.assignedAdvisor student.workflow'
  )
    .limit(MAX_MATCHES + 1)
    .lean();
}

/** This student's open requests, counted with the pending-work dashboard's own rules (one count per kind). */
async function waitingRequests(studentId) {
  const counts = await Promise.all(AWAITING_TYPES.map((t) => t.model.countDocuments({ ...t.match, student: studentId })));
  return AWAITING_TYPES.map((t, i) => ({ type: t.type, label: t.label, waitingOn: t.waitingOn, count: counts[i] })).filter((r) => r.count > 0);
}

export default defineTool({
  name: 'advisor_student_brief',
  description:
    'A full brief on ONE advising student, found by name or student ID: GPA and academic standing (probation), semester and ' +
    'major, advising reasons, workflow status and what is blocking it, the credit-hour allowance, the mandatory courses ' +
    '(failed or unattended), the submitted scheduling preferences, how many extra hours are possible (own students only), ' +
    'bachelor-project eligibility and any open requests. Use it for "brief me on Youssef", "is Malak on probation?", ' +
    '"how many hours can 58-10231 take?", "which courses must Ali take?", "what does Malak prefer?", "can Jomana get extra hours?".',
  roles: [ROLES.ADVISOR],
  input: {
    type: 'object',
    properties: {
      query: { type: 'string', minLength: 2, maxLength: 60, description: "The student's name (or part of it) or student ID, e.g. Youssef or 58-10231" },
    },
    required: ['query'],
    additionalProperties: false,
  },

  async run(input, user) {
    if (user?.role !== ROLES.ADVISOR) throw new ApiError(403, 'Student briefs are for Advisors'); // the registry checks too

    // 1) Which student? Several matches: list them and let the model ask which one.
    const matches = await findStudents(input.query.trim());
    if (matches.length === 0) throw new ApiError(404, `No advising student matches "${input.query}"`);
    if (matches.length > 1) {
      const shown = matches.slice(0, MAX_MATCHES);
      return {
        summary: `${matches.length > MAX_MATCHES ? `More than ${MAX_MATCHES}` : matches.length} advising students match "${input.query}". Ask which one: ${shown.map((s) => `${s.fullName} (${s.student.studentId})`).join(', ')}.`,
        data: { matches: shown.map((s) => ({ name: s.fullName, studentId: s.student.studentId, mine: sameId(s.student.assignedAdvisor, user._id) })) },
        cards: [{ type: CARD.LIST, title: 'Which student?', items: shown.map((s) => ({ label: s.fullName, detail: s.student.studentId, to: `/advising-students/${s._id}` })), total: matches.length }],
      };
    }

    const s = matches[0];
    const id = String(s._id);
    const mine = sameId(s.student.assignedAdvisor, user._id);

    // 2) The facts, from the pages' own handlers (all read-only GETs), side by side
    const [eligibility, mandatory, prefs, extra, waiting] = await Promise.all([
      part(getAdvisingEligibility, { params: { studentId: id }, user }),
      part(getMandatoryCandidates, { params: { studentId: id }, query: { limit: '100' }, user }),
      part(getStudentPreferences, { params: { studentId: id }, user }),
      mine ? part(getExtraHoursOptions, { params: { studentId: id }, user }) : Promise.resolve({ unavailable: "Only the student's own advisor can check extra hours" }),
      waitingRequests(s._id),
    ]);

    const mandatoryCourses = mandatory.unavailable
      ? null
      : mandatory.items.map((c) => ({ code: c.courseCode, name: c.courseName, creditHours: c.creditHours, why: c.reason, when: c.whenLabel, removalRequest: c.removal?.status ?? null }));
    const limits = extra.unavailable ? null : extra.limits;

    const data = {
      student: {
        name: s.fullName,
        studentId: s.student.studentId,
        major: s.student.major,
        semester: s.student.currentSemester,
        gpa: s.student.gpa ?? null, // GUC scale: 0.7 best, 5.0 worst; probation from 3.70
        academicStanding: s.student.academicStanding,
        isMyStudent: mine,
      },
      workflow: { status: s.student.workflow?.status || 'Not Started', blockingStep: s.student.workflow?.blockingStep ?? null },
      eligibility: eligibility.unavailable
        ? { unavailable: eligibility.unavailable }
        : {
            advisingReasons: eligibility.advisingReasons,
            creditAllowance: eligibility.creditAllowance,
            standardAllowance: eligibility.standardAllowance,
            onProbation: eligibility.onProbation,
            bachelorEligibility: eligibility.bachelorEligibility,
            bachelorReasons: eligibility.bachelorReasons,
          },
      mandatoryCourses: mandatoryCourses ?? { unavailable: mandatory.unavailable },
      preferences: prefs.unavailable ? { unavailable: prefs.unavailable } : (prefs.preferences ?? 'Not submitted for this term'),
      extraHours: limits
        ? {
            onProbation: limits.onProbation,
            graduatingWithinYear: limits.graduatingWithinYear,
            standardAllowance: limits.standardAllowance,
            maxAllowed: limits.maxAllowed,
            alreadyRequested: limits.alreadyRequested,
            availableNow: limits.available,
            rule: limits.reason,
            draftHours: extra.draft?.draftHours ?? null,
            hasPendingRequest: extra.hasPending,
            pricesPerHour: extra.prices, // EGP: repeated / new
          }
        : { unavailable: extra.unavailable },
      waitingRequests: waiting,
    };

    // 3) A short factual summary; the model answers follow-ups from `data`
    const parts = [`${s.fullName} (${s.student.studentId}), ${s.student.major} semester ${s.student.currentSemester}`];
    parts.push(s.student.gpa != null ? `GPA ${s.student.gpa}${eligibility.onProbation ? ', on probation' : ''}` : 'no GPA yet');
    parts.push(`workflow ${data.workflow.status}${data.workflow.blockingStep ? ` (${data.workflow.blockingStep})` : ''}`);
    if (!eligibility.unavailable) parts.push(`allowance ${eligibility.creditAllowance} credit hours`);
    if (mandatoryCourses) parts.push(mandatoryCourses.length ? `${plural(mandatoryCourses.length, 'mandatory course')}: ${mandatoryCourses.map((c) => c.code).join(', ')}` : 'no mandatory courses');
    if (limits) parts.push(limits.onProbation ? 'no extra hours (on probation)' : `up to ${plural(limits.available, 'extra hour')} possible now`);
    parts.push(prefs.preferences ? 'preferences submitted' : 'no preferences submitted');
    if (waiting.length) parts.push(`open: ${waiting.map((w) => `${w.count} ${w.label.toLowerCase()}`).join(', ')}`);
    const summary = `${parts.join('; ')}.${mine ? '' : ' Not your assigned student: extra-hours limits are only shown to their own advisor.'}`;

    const facts = [
      { label: 'Workflow', value: data.workflow.status },
      ...(eligibility.unavailable ? [] : [{ label: 'Allowance', value: `${eligibility.creditAllowance} h` }, { label: 'Bachelor project', value: eligibility.bachelorEligibility }]),
      ...(mandatoryCourses ? [{ label: 'Mandatory courses', value: mandatoryCourses.length ? mandatoryCourses.map((c) => c.code).join(', ') : 'None' }] : []),
      ...(limits ? [{ label: 'Extra hours possible', value: limits.onProbation ? 'None (probation)' : `${limits.available} h` }] : []),
      { label: 'Preferences', value: prefs.preferences ? 'Submitted' : 'Not submitted' },
      ...(waiting.length ? [{ label: 'Open requests', value: waiting.map((w) => `${w.count} ${w.label}`).join(', ') }] : []),
    ];

    return {
      summary,
      data,
      cards: [
        {
          type: CARD.STUDENT_BRIEF,
          student: { name: s.fullName, studentId: s.student.studentId, major: s.student.major, semester: s.student.currentSemester, ...(s.student.gpa != null && { gpa: s.student.gpa }), status: data.workflow.status },
          facts,
          to: `/advising-students/${id}`,
        },
      ],
      actions: [
        { type: ACTION_TYPES.OPEN, label: `Open ${s.fullName.split(' ')[0]}'s page`, to: `/advising-students/${id}` },
        ...(mine ? [{ type: ACTION_TYPES.OPEN, label: 'Open schedule', to: `/advising-students/${id}/schedule` }] : []),
      ],
    };
  },
});
