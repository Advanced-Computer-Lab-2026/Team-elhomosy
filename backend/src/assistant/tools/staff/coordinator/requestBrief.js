import { defineTool, CARD, ACTION_TYPES } from '../../../contracts.js';
import { ApiError } from '../../../../utils/ApiError.js';
import { ROLES } from '../../../../constants/enums.js';
import { loadExtraHoursRequest, egp, plural } from '../shared/extraHours.js';
import { daysBetween } from '../../../services/workQueue/priority.js';

/**
 * Hey Slotify staff tool (Person B): "Tell me about EH-0056".
 * The facts of one extra-hours request and the app's OWN rule checks, taken from the same handler the request page
 * uses (Module 8, GET /api/templates/extra-hours/:id, reqs 84 and 87), so the assistant always agrees with the page.
 * It never recommends approving or rejecting: it lists facts and checks; the Coordinator decides.
 * READ-ONLY.
 */

export default defineTool({
  name: 'coordinator_request_brief',
  description:
    'The full picture of ONE extra-hours request, found by its reference (EH-0056): the student, the requesting advisor, ' +
    "the courses, hours and cost, how long it has waited, and the app's own approval checks (probation, the hour limit, " +
    'the cost, whether the draft still needs the hours) with any problems the app found. ' +
    'Use it for "tell me about EH-0056", "is EH-0049 ok to approve?", "what is wrong with EH-0050?". ' +
    'Report the facts and checks only: never tell the Coordinator to approve or reject.',
  roles: [ROLES.COORDINATOR],
  input: {
    type: 'object',
    properties: {
      reference: { type: 'string', minLength: 1, maxLength: 20, description: 'The request reference, e.g. EH-0056' },
    },
    required: ['reference'],
    additionalProperties: false,
  },

  async run(input, user) {
    if (user?.role !== ROLES.COORDINATOR) throw new ApiError(403, 'This brief is for the Coordinator'); // the registry checks too
    // Exactly what the request page receives (same rules, same permissions)
    const r = await loadExtraHoursRequest(input.reference, user);

    const pending = r.status === 'pending';
    const live = r.liveChecks ?? null; // only for pending requests: the checks an approval would run now
    const problems = live?.problems ?? [];
    const waitingDays = pending && r.submittedAt ? daysBetween(r.submittedAt) : null;
    const courses = (r.courses ?? []).map((c) => ({
      code: c.course?.code ?? '?',
      name: c.course?.name ?? '',
      hours: c.creditHours,
      kind: c.kind, // repeated | new
      subtotal: c.subtotal,
    }));
    const studentText = r.student ? `${r.student.fullName} (${r.student.studentId})` : 'Unknown student';
    const courseText = courses.map((c) => c.code).join(', ') || 'no courses';

    const data = {
      reference: r.reference,
      student: r.student
        ? { name: r.student.fullName, studentId: r.student.studentId, major: r.student.major, semester: r.student.currentSemester }
        : null,
      requestedBy: r.advisor?.fullName ?? null,
      courses,
      totalHours: r.totalHours,
      amount: r.amount,
      status: r.decision, // Pending | Approved | Rejected | Withdrawn
      settlementStatus: r.settlementStatus,
      submittedAt: r.submittedAt,
      waitingDays,
      decisionNote: r.decisionNote || null,
      checks: live
        ? {
            checkedNow: true,
            onProbation: live.onProbation,
            graduatingWithinYear: live.graduatingWithinYear,
            standardAllowance: live.standardAllowance,
            maxAllowed: live.maxAllowed,
            alreadyRequested: live.alreadyRequested,
            extraHoursAvailable: live.available,
            costMatchesPrices: live.costOk,
            draftChanged: live.draftChanged,
            hoursStillNeeded: live.stillNeeded,
            problems,
          }
        : { checkedNow: false, savedWhenSent: r.checks ?? null }, // decided requests keep the snapshot from when they were sent
    };

    let summary = `${r.reference}: ${studentText} asks for ${plural(r.totalHours, 'extra hour')} (${egp(r.amount)}) for ${courseText}, requested by ${r.advisor?.fullName ?? 'an advisor'}.`;
    if (pending) {
      summary += ` Pending for ${plural(waitingDays ?? 0, 'day')}.`;
      if (!live) summary += " The app's checks could not be run right now.";
      else if (problems.length === 0) summary += " The app's approval checks found no problems.";
      else summary += ` The app's approval checks found ${plural(problems.length, 'problem')}: ${problems.join('; ')}.`;
    } else {
      summary += ` It is already ${r.decision}${r.settlementStatus ? ` (${r.settlementStatus})` : ''}.`;
    }

    const cards = [
      {
        type: CARD.STAT,
        title: r.reference,
        items: [
          { label: 'Requested', value: `${r.totalHours} h` },
          { label: 'Cost', value: egp(r.amount) },
          ...(live ? [{ label: 'Extra hours available', value: live.available }] : []),
          { label: 'Status', value: r.decision },
        ],
      },
    ];
    if (live) {
      cards.push({
        type: CARD.CHECKLIST,
        title: "The app's approval checks",
        items: problems.length
          ? problems.map((p) => ({ label: p, done: false }))
          : [{ label: 'No problems found: probation, hour limit, cost and draft all pass', done: true }],
      });
    }

    return {
      summary,
      data,
      cards,
      actions: [{ type: ACTION_TYPES.OPEN, label: `Open ${r.reference}`, to: `/extra-hours-requests?open=${r._id}` }],
    };
  },
});
