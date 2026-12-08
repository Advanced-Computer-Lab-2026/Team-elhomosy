import { defineTool, CARD, ACTION_TYPES } from '../../../contracts.js';
import { ApiError } from '../../../../utils/ApiError.js';
import { ACADEMIC_STANDING, ROLES, STUDENT_TYPES } from '../../../../constants/enums.js';
import { SchedulingPreference, StudentSchedule, User } from '../../../../models/index.js';
import { findCurrentTerm } from '../../../../services/termDeadlines.js';

/**
 * Hey Slotify staff tool: "Which of my students are blocked / on probation / haven't sent preferences / have no draft?"
 * (brief 8.3). Req 50: "Advisors can view all advising students, including students assigned to other Advisors. Show each
 * student's assigned Advisor, workflow status, blocking step and last update time." READ-ONLY. Active accounts only.
 */

export const FILTERS = ['blocked', 'probation', 'no_preferences', 'no_draft', 'ready', 'processed', 'reopened', 'all'];

/**
 * The exact meaning of each filter, as a query on the student plus (no_preferences / no_draft) a set of student ids to
 * leave out. Statuses are the app's own names (ADVISING_WORKFLOW_STATUSES).
 */
export const FILTER_RULES = Object.freeze({
  blocked: { 'student.workflow.status': { $in: ['Change Request Pending', 'Pending Approval', 'Awaiting Payment Choice'] } },
  probation: { 'student.academicStanding': ACADEMIC_STANDING.PROBATION },
  ready: { 'student.workflow.status': { $in: ['Ready for Student Review', 'Ready to Process'] } },
  processed: { 'student.workflow.status': 'Processed' },
  reopened: { 'student.workflow.status': 'Reopened' },
  no_preferences: {}, // + not in the term's SchedulingPreference students
  no_draft: {}, // + not in the term's advising StudentSchedule students
  all: {},
});

const LABEL = {
  blocked: 'waiting on a request (slot change, extra hours approval or payment choice)',
  probation: 'on probation',
  no_preferences: 'without scheduling preferences this term',
  no_draft: 'without a schedule this term',
  ready: 'ready (for student review or to process)',
  processed: 'with a processed schedule',
  reopened: 'with a reopened schedule',
  all: '',
};

export default defineTool({
  name: 'advisor_find_students',
  description:
    'Lists advising students by situation: blocked (waiting on a slot change, extra-hours approval or payment choice), probation, ' +
    'no_preferences, no_draft (no schedule this term), ready, processed, reopened or all. scope "mine" (default) = my own ' +
    'students; "all" = every advising student (advisors may view all, req 50). Shows workflow status, blocking step, advisor and ' +
    'last update. Use it for "which of my students are on probation", "who has no draft yet", "who hasn\'t sent preferences".',
  roles: [ROLES.ADVISOR],
  input: {
    type: 'object',
    properties: {
      filter: { type: 'string', enum: FILTERS },
      scope: { type: 'string', enum: ['mine', 'all'] },
      limit: { type: 'integer', minimum: 1, maximum: 25 },
    },
    required: ['filter'],
    additionalProperties: false,
  },

  async run(input, user) {
    if (user?.role !== ROLES.ADVISOR) throw new ApiError(403, 'This list is for Advisors'); // the registry checks too
    const { filter, scope = 'mine', limit = 10 } = input;
    const base = {
      role: ROLES.STUDENT,
      'student.studentType': STUDENT_TYPES.ADVISING,
      isActive: true,
      ...(scope === 'mine' && { 'student.assignedAdvisor': user._id }),
      ...FILTER_RULES[filter],
    };
    if (filter === 'no_preferences' || filter === 'no_draft') {
      const term = await findCurrentTerm().lean();
      if (!term) throw new ApiError(409, 'No current term is set');
      const have =
        filter === 'no_preferences'
          ? await SchedulingPreference.distinct('student', { term: term._id })
          : await StudentSchedule.distinct('student', { term: term._id, kind: 'advising' });
      base._id = { $nin: have };
    }
    const [total, students] = await Promise.all([
      User.countDocuments(base),
      User.find(base, 'fullName student.studentId student.workflow student.assignedAdvisor student.academicStanding student.gpa')
        .populate('student.assignedAdvisor', 'fullName')
        .sort({ 'student.workflow.updatedAt': 1 })
        .limit(limit)
        .lean(),
    ]);
    const rows = students.map((s) => ({
      name: s.fullName,
      studentId: s.student.studentId,
      status: s.student.workflow?.status || 'Not Started',
      blockingStep: s.student.workflow?.blockingStep ?? null,
      lastUpdate: s.student.workflow?.updatedAt ?? null,
      advisor: s.student.assignedAdvisor?.fullName ?? null,
      ...(filter === 'probation' && { gpa: s.student.gpa ?? null }),
      link: `/advising-students/${s._id}`,
    }));
    const who = scope === 'mine' ? 'of your advising students' : 'advising students';
    return {
      summary: total
        ? `${total} ${who} ${filter === 'all' ? '' : `${total === 1 ? 'is' : 'are'} ${LABEL[filter]}`}${total > rows.length ? ` (showing ${rows.length}, oldest update first)` : ''}: ${rows.map((r) => `${r.name} (${r.status})`).join(', ')}.`.replace(/\s+/g, ' ')
        : `None ${who} ${filter === 'all' ? 'found' : `${LABEL[filter].startsWith('with') ? '' : 'are '}${LABEL[filter]}`}.`.replace(/\s+/g, ' '),
      data: { filter, scope, total, students: rows },
      cards: rows.length
        ? [
            {
              type: CARD.LIST,
              title: `Students ${LABEL[filter] || '(all)'}`,
              total,
              items: rows.map((r) => ({ label: `${r.name} (${r.studentId})`, detail: `${r.status}${r.blockingStep ? ` · ${r.blockingStep}` : ''}${scope === 'all' && r.advisor ? ` · ${r.advisor}` : ''}`, status: r.status, to: r.link })),
            },
          ]
        : undefined,
      actions: [{ type: ACTION_TYPES.OPEN, label: 'Open advising students', to: '/advising-students' }],
    };
  },
});
