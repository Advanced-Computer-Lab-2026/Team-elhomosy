import { defineTool, CARD, ACTION_TYPES } from '../../../contracts.js';
import { ApiError } from '../../../../utils/ApiError.js';
import { ROLES } from '../../../../constants/enums.js';
import { loadExtraHoursRequest, egp, plural } from '../shared/extraHours.js';

/**
 * Hey Slotify staff tool (Person B): "Draft a rejection note for EH-0049".
 * Writes a DRAFT response note for an extra-hours decision (req 87 requires a note) from the request's facts and the
 * app's own approval checks. The Coordinator chooses the decision; the tool never picks it, never submits anything:
 * "Use this note" only fills the note box on the request page, and the Coordinator presses Approve or Reject.
 * Without a real reason the draft keeps a [YOUR REASON] placeholder instead of inventing one. READ-ONLY.
 */

const MAX_NOTE = 1000; // the request page's limit (Module 8)
const PLACEHOLDER = '[YOUR REASON]';

export default defineTool({
  name: 'coordinator_draft_decision_note',
  description:
    'Drafts the response note for a decision the Coordinator has ALREADY chosen on one extra-hours request (EH-0049): ' +
    'decision "approve" or "reject". The draft uses the request facts and the app\'s approval checks; the Coordinator ' +
    'edits it and submits it on the request page. Use it for "draft a rejection note for EH-0049" or "write the approval ' +
    'note for EH-0048". If the user has not said approve or reject, ask them; never choose the decision yourself. ' +
    'Pass anything extra the user wants said as extraContext.',
  roles: [ROLES.COORDINATOR],
  input: {
    type: 'object',
    properties: {
      reference: { type: 'string', minLength: 1, maxLength: 20, description: 'The request reference, e.g. EH-0049' },
      decision: { type: 'string', enum: ['approve', 'reject'], description: "The Coordinator's own decision" },
      tone: { type: 'string', enum: ['short', 'detailed'], description: 'short = one or two sentences (default)' },
      extraContext: { type: 'string', maxLength: 400, description: 'Anything the Coordinator asked to add to the note' },
    },
    required: ['reference', 'decision'],
    additionalProperties: false,
  },

  async run(input, user) {
    if (user?.role !== ROLES.COORDINATOR) throw new ApiError(403, 'Decision notes are for the Coordinator'); // the registry checks too
    const { decision, tone = 'short' } = input;
    const extra = input.extraContext?.trim() ?? '';

    const r = await loadExtraHoursRequest(input.reference, user);
    if (r.status !== 'pending') throw new ApiError(409, `${r.reference} is already ${r.decision}, so it needs no decision note`);

    const problems = r.liveChecks?.problems ?? [];
    const student = r.student?.fullName ?? 'the student';
    const courses = (r.courses ?? []).map((c) => c.course?.code).filter(Boolean).join(', ') || 'the requested courses';
    const hoursText = `${plural(r.totalHours, 'extra hour')} for ${courses} (${egp(r.amount)})`;

    // The page refuses an approval while the app's checks list a problem (req 87), so a note would not help.
    if (decision === 'approve' && problems.length) {
      return {
        summary:
          `${r.reference} cannot be approved right now: the app's approval checks list ${plural(problems.length, 'problem')} ` +
          `(${problems.join('; ')}). The request page refuses an approval until they are fixed. No note was drafted.`,
        data: { reference: r.reference, decision, drafted: false, problems },
        actions: [{ type: ACTION_TYPES.OPEN, label: `Open ${r.reference}`, to: `/extra-hours-requests?open=${r._id}` }],
      };
    }

    let text;
    if (decision === 'approve') {
      text = `Approved: ${student} may take ${hoursText}.`;
      if (tone === 'detailed') text += ' The request is within the extra-hours limit, the student is not on probation and the cost matches the extra-hours prices. The student can now choose how to pay.';
    } else {
      const why = problems.length ? problems.join('; ') : extra || PLACEHOLDER;
      text = `Rejected: ${hoursText} for ${student} cannot be approved. Reason: ${why}.`;
      if (tone === 'detailed') text += ' Please review the draft schedule and send a new request if it is still needed.';
    }
    if (extra && !(decision === 'reject' && !problems.length)) text += ` ${extra}`; // added once, never twice
    text = text.replace(/\.\.$/, '.').slice(0, MAX_NOTE);
    const needsReason = text.includes(PLACEHOLDER);

    return {
      summary:
        `Draft ${decision === 'approve' ? 'approval' : 'rejection'} note for ${r.reference} is ready to edit` +
        (needsReason ? `; it has a ${PLACEHOLDER} placeholder because the app's checks found no problem to cite.` : '.') +
        ' The Coordinator still reviews it and presses the decision button.',
      data: { reference: r.reference, decision, drafted: true, note: text, needsReason, problemsCited: problems },
      cards: [{ type: CARD.DRAFT_TEXT, title: `Draft note for ${r.reference}`, text, field: 'note', to: `/extra-hours-requests?open=${r._id}` }],
      actions: [
        { type: ACTION_TYPES.PREFILL, label: 'Use this note', to: `/extra-hours-requests?open=${r._id}`, prefill: { field: 'note', value: text } },
      ],
    };
  },
});
