import { defineTool, ACTION_TYPES, CARD } from '../../contracts.js';
import { canTakeCourse, planNextTerm } from '../../services/coursePlanner.js';

/**
 * Course planner tools (Person A), ADVISING students only. Suggestions: the Advisor builds the schedule (reqs 62-72).
 */

const ID = '^[0-9a-fA-F]{24}$';
const codeList = { type: 'array', maxItems: 10, items: { type: 'string', maxLength: 20 } };
const preferencesAction = { type: ACTION_TYPES.OPEN, label: 'Open Scheduling preferences', to: '/preferences' };
const historyAction = { type: ACTION_TYPES.OPEN, label: 'Open Academic history', to: '/academic-history' };
const egp = (n) => `EGP ${Number(n).toLocaleString('en-US')}`;

const nameOf = (c) => (c.code.startsWith('ELECTIVE') ? 'an elective' : c.code === 'BACHELOR-PROJECT' ? 'the bachelor project' : c.code);
const bundleText = (b) =>
  b.courses.length
    ? `${b.courses.map(nameOf).join(', ')} (${b.totalHours} of ${b.allowance} h)${b.warnings.length ? ` — ${b.warnings.join(' ')}` : ''}`
    : 'nothing fits';

const cardTerm = (b) => ({
  label: b.label,
  hours: b.totalHours,
  allowance: b.allowance,
  courses: b.courses.map((c) => ({ code: c.code, name: c.name, creditHours: c.creditHours, kind: c.kind, why: c.why, warnings: c.warnings, estimate: c.estimate })),
  warnings: b.warnings,
  info: b.info,
  bachelorHumanities: b.bachelorHumanities,
  leftOut: b.leftOut,
});

const advisingCoursePlan = defineTool({
  name: 'advising_course_plan',
  description:
    "Suggests courses for the advising student's next term (or termId) as three bundles: 'Fastest to graduate' (up to the credit allowance), 'Balanced' (avoids stacking the hardest / heaviest courses) and 'Lighter load' (about 75%). Checks remaining courses, prerequisites, what is offered, mandatory failed courses first, the allowance, timetable clashes and the bachelor project rules; explains each course and gives 'Be careful' warnings from student estimates (never official, never a reason to drop a course). include / exclude are course codes for what-if questions. Suggestions only: the advisor builds the schedule.",
  roles: ['student'],
  studentTypes: ['advising'],
  input: {
    type: 'object',
    properties: { termId: { type: 'string', pattern: ID }, include: codeList, exclude: codeList },
    additionalProperties: false,
  },
  run: async (input, user) => {
    const plan = await planNextTerm(user._id, { viewer: user, termId: input.termId ?? null, include: input.include ?? [], exclude: input.exclude ?? [] });
    const { fastest, balanced, lighter } = plan.bundles;
    const whatIf = plan.whatIf.map((w) => `${w.code}: ${w.reason}`).join('; ');
    const huma = fastest.bachelorHumanities;
    return {
      summary: `Suggestion for ${plan.target.label} (allowance ${plan.allowance} h, based on semester ${plan.semester} next term). Fastest to graduate: ${bundleText(fastest)}. Balanced: ${bundleText(balanced)}. Lighter load: ${bundleText(lighter)}.${huma.length ? ` With the bachelor project, ${huma.map((h) => h.code).join(', ')} would be extra hours (about ${egp(fastest.bachelorHumanitiesCost)}, needs your advisor's request and payment).` : ''}${whatIf ? ` What-if: ${whatIf}.` : ''} Difficulty and workload are student estimates. Your advisor builds the schedule; add your wishes to the note in Scheduling preferences.`,
      data: {
        target: plan.target,
        semester: plan.semester,
        allowance: plan.allowance,
        fastest,
        balanced,
        lighter,
        notPossible: plan.notPossible,
        whatIf: plan.whatIf,
        extraHours: plan.extraHours,
        notes: plan.notes,
      },
      actions: [preferencesAction, historyAction],
      cards: [
        {
          type: CARD.COURSE_PLAN,
          title: `Suggestion: ${plan.target.label}`,
          target: plan.target.label,
          estimated: !fastest.clashChecked,
          allowance: plan.allowance,
          semester: plan.semester,
          terms: [cardTerm(fastest), cardTerm(balanced), cardTerm(lighter)],
          estimateLabel: 'student estimates',
          leftOut: plan.notPossible.slice(0, 25),
          extraHours: plan.extraHours,
          notes: plan.notes,
        },
      ],
    };
  },
});

const advisingCanITake = defineTool({
  name: 'advising_can_i_take',
  description:
    "Can the advising student take one course next term? Checks each hard rule (remaining, how far ahead, prerequisites, offered, allowance, fits with the other suggested courses), gives the course's student estimate (difficulty, project) and 'Be careful' warnings together with their mandatory courses, and returns the prerequisite chain. 'No' only when a hard rule fails. Suggestion only.",
  roles: ['student'],
  studentTypes: ['advising'],
  input: {
    type: 'object',
    properties: { code: { type: 'string', minLength: 3, maxLength: 20, description: 'A course code, e.g. CSEN 701' }, termId: { type: 'string', pattern: ID } },
    required: ['code'],
    additionalProperties: false,
  },
  run: async (input, user) => {
    const r = await canTakeCourse(user._id, input.code, { viewer: user, termId: input.termId ?? null });
    const failed = r.rules.filter((x) => !x.ok);
    const term = r.target?.label ?? 'next term';
    return {
      summary: !r.canTake
        ? `Suggestion: ${r.code} does not look possible in ${term}: ${failed.map((x) => x.detail).join('; ')}.`
        : r.warnings.length
          ? `Suggestion: you can take ${r.code} in ${term} (every rule passes), but be careful: ${r.warnings.map((w) => w.replace(/^Be careful: /, '')).join(' ')} (student estimates). Your advisor decides; mention it in your Scheduling preferences note.`
          : `Suggestion: you can take ${r.code} in ${term}: every rule passes.${r.estimate ? ` Student estimate: ${r.estimate.difficulty}${r.estimate.project ? `, ${r.estimate.project} project` : ''}.` : ''} Your advisor decides; mention it in your Scheduling preferences note.`,
      data: r,
      actions: [preferencesAction],
      cards: [
        {
          type: CARD.CHECKLIST,
          title: `${r.code}${r.name ? ` · ${r.name}` : ''} in ${term}`,
          items: [
            ...r.rules.map((x) => ({ label: x.rule, done: x.ok, detail: x.detail })),
            ...(r.estimate
              ? [{ label: 'student estimate', done: true, detail: `${r.estimate.difficulty}${r.estimate.project ? ` · ${r.estimate.project} project` : ''}${r.estimate.notes ? ` · ${r.estimate.notes}` : ''} (not official)` }]
              : []),
            ...r.warnings.map((w) => ({ label: 'be careful', done: true, detail: w })),
          ],
        },
      ],
    };
  },
});

export default [advisingCoursePlan, advisingCanITake];
