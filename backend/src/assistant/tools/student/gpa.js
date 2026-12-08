import { defineTool, ACTION_TYPES, CARD } from '../../contracts.js';
import { ApiError } from '../../../utils/ApiError.js';
import { LETTERS, PROBATION_GPA, PROBATION_GPA_TARGET } from '../../../utils/grades.js';
import { inputsFor, planGrades, retakeImpact } from '../../services/gpaCoach.js';

/**
 * GPA coach tools (Person A). They only compute: the model asks the student for the target and the expected grades.
 * GUC scale: lower is better (0.7 best, 5.0 worst); probation = GPA >= 3.70, so "off probation" = 3.69.
 */

const fmt = (n) => (n === null || n === undefined ? '—' : Number(n).toFixed(2));
const list = (courses) => courses.map((c) => `${c.code} (${c.creditHours} h)`).join(', ');
const historyAction = { type: ACTION_TYPES.OPEN, label: 'Open Academic history', to: '/academic-history' };
const scheduleAction = { type: ACTION_TYPES.OPEN, label: 'Open Weekly schedule', to: '/my-schedule' };

// ---------------------------------------------------------------- student_gpa_status

const studentGpaStatus = defineTool({
  name: 'student_gpa_status',
  description:
    "The student's current GPA (GUC scale, lower is better), academic standing, how far it is from probation (3.70), the credit hours so far and this term's courses with their credit hours. Use before any GPA goal question.",
  roles: ['student'],
  input: { type: 'object', properties: {}, additionalProperties: false },
  run: async (_input, user) => {
    const inputs = await inputsFor(user);
    const gpa = inputs.currentGpa;
    const onProbation = gpa !== null && gpa >= PROBATION_GPA;
    const distance = gpa === null ? null : Math.round((PROBATION_GPA - gpa) * 100) / 100; // > 0: margin below probation
    const termHours = inputs.termCourses.reduce((n, c) => n + c.creditHours, 0);

    const summary =
      gpa === null
        ? 'There is no GPA on record yet.'
        : `The GPA is ${fmt(gpa)} (lower is better). ${
            onProbation ? `That is on probation: probation is 3.70 or higher, so it must drop by ${fmt(-distance + 0.01)} to reach 3.69.` : `That is ${fmt(distance)} below the probation line of 3.70.`
          } ${inputs.pastHours} credit hours so far. ${inputs.termCourses.length ? `This term (${inputs.termName}): ${list(inputs.termCourses)}, ${termHours} h.` : 'No courses are in the schedule this term.'}`;

    return {
      summary,
      data: {
        gpa,
        standing: onProbation ? 'probation' : (inputs.standing ?? 'good'),
        probationLine: PROBATION_GPA,
        distanceToProbation: distance,
        pastHours: inputs.pastHours,
        term: inputs.termName,
        termHours,
        termCourses: inputs.termCourses.map(({ code, name, creditHours }) => ({ code, name, creditHours })),
      },
      actions: [user.student?.studentType === 'advising' ? historyAction : scheduleAction],
      cards: [
        {
          type: CARD.STAT,
          title: 'GPA',
          items: [
            { label: 'GPA', value: fmt(gpa), hint: 'Lower is better', tone: onProbation ? 'danger' : 'neutral' },
            { label: 'To probation (3.70)', value: distance === null ? '—' : onProbation ? 'On probation' : fmt(distance), tone: onProbation ? 'danger' : distance !== null && distance < 0.3 ? 'warning' : 'neutral' },
            { label: 'This term', value: `${termHours} h`, hint: `${inputs.termCourses.length} courses` },
          ],
        },
      ],
    };
  },
});

// ---------------------------------------------------------------- student_gpa_goal

const studentGpaGoal = defineTool({
  name: 'student_gpa_goal',
  description:
    "Calculates what this term's grades must be to reach a GPA target (GUC scale, lower is better). Give target (0.7-5.0) or goal 'off_probation' (= 3.69). expected = grades the student already expects in some courses (kept fixed). Returns the needed term average, the outcome (reachable / already_safe / impossible), a suggested minimum grade per remaining course and the resulting GPA. Also use it for what-if questions: put every course in expected.",
  roles: ['student'],
  input: {
    type: 'object',
    properties: {
      target: { type: 'number', minimum: 0.7, maximum: 5.0, description: 'The GPA to reach (lower is better)' },
      goal: { type: 'string', enum: ['off_probation'], description: 'Instead of a number: off_probation = 3.69' },
      expected: {
        type: 'array',
        maxItems: 15,
        description: 'Grades the student expects, e.g. [{ "code": "CSEN 701", "grade": "B" }]',
        items: {
          type: 'object',
          properties: { code: { type: 'string', maxLength: 20 }, grade: { type: 'string', enum: [...LETTERS] } },
          required: ['code', 'grade'],
          additionalProperties: false,
        },
      },
    },
    additionalProperties: false,
  },
  run: async (input, user) => {
    if (input.target === undefined && input.goal === undefined) throw new ApiError(400, 'Give a target GPA or the goal off_probation');
    const target = input.target ?? PROBATION_GPA_TARGET;
    const inputs = await inputsFor(user);
    if (!inputs.termCourses.length) throw new ApiError(409, 'There are no courses in the schedule this term, so a goal cannot be calculated');

    const codes = new Set(inputs.termCourses.map((c) => c.code));
    const expected = input.expected ?? [];
    const seen = new Set();
    for (const e of expected) {
      if (!codes.has(e.code)) throw new ApiError(400, `${e.code} is not one of the courses this term (${[...codes].join(', ')})`);
      if (seen.has(e.code)) throw new ApiError(400, `${e.code} is given twice`);
      seen.add(e.code);
    }

    const plan = planGrades({ target, inputs, locked: expected });
    const free = plan.grades.filter((g) => !g.locked);
    const summary = {
      reachable: `To reach ${fmt(target)} (lower is better), this term's courses need an average of ${fmt(plan.needed)} or better. Suggested minimum grades: ${free.map((g) => `${g.code} ${g.grade}`).join(', ')}. With these grades the GPA would be ${fmt(plan.resultingGpa)}.`,
      already_safe: `Even with D (the lowest passing grade) in ${expected.length ? 'every other course' : 'every course'}, the GPA would be ${fmt(plan.resultingGpa)}, which already meets ${fmt(target)}.`,
      impossible: free.length
        ? `Even with A+ in ${expected.length ? 'every other course' : 'every course'}, the GPA would be ${fmt(plan.bestGpa)}, so ${fmt(target)} cannot be reached this term.`
        : `With these grades the GPA would be ${fmt(plan.resultingGpa)}, which does not reach ${fmt(target)}.`,
    }[plan.outcome];
    const finalSummary = plan.outcome === 'reachable' && !free.length ? `With these grades the GPA would be ${fmt(plan.resultingGpa)}, which meets ${fmt(target)}.` : summary;

    return {
      summary: finalSummary,
      data: {
        target,
        currentGpa: inputs.currentGpa,
        pastHours: inputs.pastHours,
        neededAverage: plan.needed,
        outcome: plan.outcome,
        resultingGpa: plan.resultingGpa,
        bestGpa: plan.bestGpa,
        courses: plan.grades.map((g) => ({ code: g.code, creditHours: g.creditHours, grade: g.grade, locked: g.locked })),
      },
      cards: [
        {
          type: CARD.GPA_CALCULATOR,
          title: input.goal === 'off_probation' && input.target === undefined ? 'Off probation (3.69)' : `Target ${fmt(target)}`,
          currentGpa: inputs.currentGpa,
          hours: inputs.pastHours,
          target,
          neededAverage: plan.needed,
          outcome: plan.outcome,
          resultingGpa: plan.resultingGpa,
          ...(plan.bestGpa !== null && { bestGpa: plan.bestGpa }),
          courses: plan.grades.map((g) => ({ code: g.code, creditHours: g.creditHours, ...(g.locked ? { grade: g.grade, locked: true } : { suggested: g.grade }) })),
        },
      ],
    };
  },
});

// ---------------------------------------------------------------- advising_gpa_retakes

const advisingGpaRetakes = defineTool({
  name: 'advising_gpa_retakes',
  description:
    "For an advising student: the courses whose newest result is F, FA, D or D+ and how much the GPA would improve (go down) if each is retaken with a C, B or A; notes when a makeup exam may be possible. Information only: the advisor decides what to register.",
  roles: ['student'],
  studentTypes: ['advising'],
  input: { type: 'object', properties: {}, additionalProperties: false },
  run: async (_input, user) => {
    const rows = await retakeImpact(user);
    if (!rows.length) {
      return {
        summary: 'No course has F, FA, D or D+ as its newest result, so no retake would improve the GPA.',
        data: { courses: [] },
        actions: [historyAction],
      };
    }
    const top = rows[0];
    return {
      summary: `Suggestion: ${top.code} (${top.grade}) helps the GPA most if retaken: about ${fmt(top.gains.A)} lower with an A, ${fmt(top.gains.B)} with a B, ${fmt(top.gains.C)} with a C. ${rows.length} course${rows.length === 1 ? '' : 's'} in total. Your advisor decides what to register.`,
      data: { courses: rows },
      actions: [historyAction],
      cards: [
        {
          type: CARD.LIST,
          title: 'Suggestion: retakes that lower the GPA most',
          total: rows.length,
          items: rows.map((r) => ({
            label: `${r.code} · ${r.grade} (${r.term})`,
            detail: `GPA lower by ${fmt(r.gains.A)} with A · ${fmt(r.gains.B)} with B · ${fmt(r.gains.C)} with C${r.makeupInfo ? ` · ${r.makeupInfo}` : ''}`,
            status: r.grade,
          })),
        },
      ],
    };
  },
});

export default [studentGpaStatus, studentGpaGoal, advisingGpaRetakes];
