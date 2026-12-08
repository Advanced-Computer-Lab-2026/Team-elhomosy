import { defineTool, CARD, ACTION_TYPES } from '../../../contracts.js';
import { ApiError } from '../../../../utils/ApiError.js';
import { studentSearch } from '../../../../utils/query.js';
import { ROLES, STUDENT_TYPES } from '../../../../constants/enums.js';
import { User, StudentSchedule } from '../../../../models/index.js';
import { findCurrentTerm } from '../../../../services/termDeadlines.js';
import { getAdvisingSchedule } from '../../../../controllers/m09-advising-schedules.controller.js';
import { callHandler } from '../shared/callHandler.js';

/**
 * Hey Slotify staff tool (Person B): "What's wrong with Malak's draft?", "Can I mark it ready?", "Why can't I process it?"
 * One advising student's schedule for the current term, exactly as the Review step sees it: the schedule details
 * handler of Module 9 (GET /api/schedules/advising-schedules/:id, reqs 79-82) runs validateSchedule (every validation
 * issue) and processBlockers (pending requests), and says whether the schedule can be marked ready or processed.
 * Only the advisor's own students (the handler refuses others, like the page). READ-ONLY.
 */

const MAX_MATCHES = 6;
const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const STATUS_WORDS = { draft: 'Draft', ready_for_review: 'Ready for student review', processed: 'Processed' };

export default defineTool({
  name: 'advisor_draft_issues',
  description:
    "Checks ONE of the Advisor's own students' schedule for this term, found by name or student ID, exactly like the Review step: " +
    'every validation issue (clashes, missing groups, full groups, prerequisites, credit hours, missing mandatory courses, ' +
    'unpublished offerings), the selected / allowed / extra credit hours, the courses and which groups are still missing, ' +
    'whether it can be marked ready, and what still blocks processing (pending slot changes, unsettled extra hours). ' +
    'Use it for "what is wrong with Malak\'s draft", "can I mark Youssef\'s schedule ready", "why can\'t I process Ali\'s schedule", ' +
    '"how many hours are in her draft", "are there any clashes".',
  roles: [ROLES.ADVISOR],
  input: {
    type: 'object',
    properties: {
      query: { type: 'string', minLength: 2, maxLength: 60, description: "The student's name (or part of it) or student ID" },
    },
    required: ['query'],
    additionalProperties: false,
  },

  async run(input, user) {
    if (user?.role !== ROLES.ADVISOR) throw new ApiError(403, 'Schedule checks here are for Advisors'); // the registry checks too

    // 1) Which student? Only the advisor's own students have schedules they can check.
    const matches = await User.find(
      { role: ROLES.STUDENT, 'student.studentType': STUDENT_TYPES.ADVISING, 'student.assignedAdvisor': user._id, ...studentSearch(input.query.trim()) },
      'fullName student.studentId'
    )
      .limit(MAX_MATCHES + 1)
      .lean();
    if (matches.length === 0) throw new ApiError(404, `None of your advising students matches "${input.query}"`);
    if (matches.length > 1) {
      const shown = matches.slice(0, MAX_MATCHES);
      return {
        summary: `${matches.length > MAX_MATCHES ? `More than ${MAX_MATCHES}` : matches.length} of your students match "${input.query}". Ask which one: ${shown.map((s) => `${s.fullName} (${s.student.studentId})`).join(', ')}.`,
        data: { matches: shown.map((s) => ({ name: s.fullName, studentId: s.student.studentId })) },
        cards: [{ type: CARD.LIST, title: 'Which student?', items: shown.map((s) => ({ label: s.fullName, detail: s.student.studentId, to: `/advising-students/${s._id}` })), total: matches.length }],
      };
    }
    const s = matches[0];
    const id = String(s._id);
    const scheduleLink = (step) => ({ type: ACTION_TYPES.OPEN, label: 'Open schedule', to: `/advising-scheduling/${id}/${step}` });

    // 2) Their advising schedule for the current term
    const term = await findCurrentTerm();
    if (!term) throw new ApiError(409, 'No current term is set');
    const found = await StudentSchedule.findOne({ student: s._id, term: term._id, kind: 'advising' }, '_id').lean();
    if (!found) {
      return {
        summary: `${s.fullName} has no schedule yet this term, so there is nothing to check. The first step is choosing the courses.`,
        data: { student: { name: s.fullName, studentId: s.student.studentId }, schedule: null },
        actions: [scheduleLink('courses')],
      };
    }

    // 3) Exactly what the Review step receives (same validation, same blockers, same permissions)
    const body = await callHandler(getAdvisingSchedule, { params: { id: String(found._id) }, user });
    const sch = body?.schedule;
    if (!sch?.validation) throw new ApiError(500, 'The schedule page changed its data, so this check needs an update');
    const v = sch.validation;
    const t = sch.totals ?? {};

    const courses = (sch.entries ?? []).map((e) => ({
      code: e.course?.code ?? '?',
      creditHours: e.course?.creditHours ?? null,
      mandatory: e.isMandatory,
      missingGroups: e.slots.filter((x) => !x.group).map((x) => x.type), // e.g. ['tutorial']
      extraHours: e.extraHours ?? null,
    }));
    const data = {
      student: { name: s.fullName, studentId: s.student.studentId },
      status: STATUS_WORDS[sch.status] ?? sch.status,
      workflow: sch.student?.workflow ?? null,
      hours: { selected: t.creditHours, allowance: t.allowance, extra: t.extra, pendingExtra: t.pendingExtra ?? 0, limit: t.limit },
      issues: v.issues.map((i) => ({ type: i.type, course: i.courseCode ?? null, message: i.message })),
      notes: v.notes,
      blockers: v.blockers.map((b) => b.message),
      canMarkReady: v.canMarkReady,
      readyReason: v.readyReason,
      canProcess: v.canProcess,
      processReason: v.processReason,
      courses,
    };

    // 4) Summary: what is wrong, then what can be done next
    const status = STATUS_WORDS[sch.status] ?? sch.status;
    let summary = `${s.fullName}'s schedule (${status}): ${plural(courses.length, 'course')}, ${t.creditHours ?? '?'} of ${t.allowance ?? '?'} allowed credit hours${t.extra ? ` plus ${t.extra} extra` : ''}. `;
    summary += v.issues.length
      ? `${plural(v.issues.length, 'validation issue')}: ${v.issues.map((i) => i.message).join('; ')}. `
      : 'No validation issues. ';
    if (sch.status === 'draft') summary += v.canMarkReady ? 'It can be marked ready for student review.' : `It cannot be marked ready yet: ${v.readyReason}.`;
    else if (sch.status === 'ready_for_review') summary += v.canProcess ? 'It can be processed now.' : `It cannot be processed yet: ${v.blockers.length ? v.blockers.map((b) => b.message).join('; ') : v.processReason}.`;
    else summary += v.canReopen ? 'It is processed; it can still be reopened with a reason.' : `It is processed${v.reopenReason ? `; ${v.reopenReason}` : ''}.`;

    const checklist = [
      ...(v.issues.length ? v.issues.map((i) => ({ label: i.message, done: false })) : [{ label: 'No validation issues', done: true }]),
      ...(sch.status === 'ready_for_review' ? (v.blockers.length ? v.blockers.map((b) => ({ label: b.message, done: false })) : [{ label: 'Nothing blocks processing', done: true }]) : []),
    ];

    return {
      summary,
      data,
      cards: [
        {
          type: CARD.STAT,
          title: `${s.fullName}'s schedule`,
          items: [
            { label: 'Status', value: status },
            { label: 'Credit hours', value: `${t.creditHours ?? '?'} / ${t.allowance ?? '?'}` },
            ...(t.extra ? [{ label: 'Extra hours', value: t.extra }] : []),
            { label: 'Issues', value: v.issues.length, ...(v.issues.length && { tone: 'danger' }) },
          ],
        },
        { type: CARD.CHECKLIST, title: 'The Review step’s checks', items: checklist },
      ],
      actions: [scheduleLink('review')],
    };
  },
});
