import { defineTool, CARD, ACTION_TYPES } from '../../../contracts.js';
import { ApiError } from '../../../../utils/ApiError.js';
import { ROLES } from '../../../../constants/enums.js';
import { termReadiness } from '../../../services/workQueue/admin.js';

/**
 * Hey Slotify staff tool (Person B): "Is the next term ready?", "Which offerings are still unpublished?",
 * "Any room clashes?", "Which courses are not offered this Spring?", "Which courses are missing information?"
 * The Administrator's term readiness checklist (services/workQueue/admin.js): 7 checks that reuse the app's own rules,
 * a readiness score, and a button to the page that fixes each problem. READ-ONLY.
 */

export default defineTool({
  name: 'admin_term_readiness',
  description:
    'Checks whether an academic term is ready for advising and returns a readiness score with 7 checks: the term and its dates, ' +
    'deadlines still open, every offering published, every offering has groups, no room or instructor clashes, every course of ' +
    "the term's season has an offering, and the course catalogue is complete (season, recommended semester, credit hours, " +
    'known prerequisites). Use it for "is the next term ready", "what is left to set up", "which offerings are unpublished", ' +
    '"any room clashes", "which courses are not offered this term", "which courses are missing a season". ' +
    'term: "next" (default, the term after the current one) or "current".',
  roles: [ROLES.ADMIN],
  input: {
    type: 'object',
    properties: {
      term: { type: 'string', enum: ['next', 'current'], description: 'Which term to check (default next)' },
    },
    additionalProperties: false,
  },

  async run(input, user) {
    if (user?.role !== ROLES.ADMIN) throw new ApiError(403, 'Term readiness is for the Administrator'); // the registry checks too
    const r = await termReadiness({ which: input.term ?? 'next' });
    const failing = r.checks.filter((c) => !c.ok);

    const name = r.term?.name ?? 'The term';
    const fellBack = input.term !== 'current' && r.which === 'current' && r.term ? ' (no later term exists yet, so this is the current term)' : '';
    const summary = !r.term
      ? 'No academic term exists yet. Create one on the Academic Terms page.'
      : failing.length === 0
        ? `${name}${fellBack} is ready: all ${r.total} checks pass.`
        : `${name}${fellBack} is ${r.score}% ready: ${failing.length} of ${r.total} checks fail. ${failing.map((c) => `${c.label}: ${c.detail}`).join('. ')}.`;

    // The links to fix the failing checks, one button per page (no duplicates)
    const pages = new Map();
    for (const c of failing) if (!pages.has(c.link.to)) pages.set(c.link.to, c.link);

    return {
      summary,
      data: {
        term: r.term,
        checked: r.which,
        score: r.score,
        passed: r.passed,
        total: r.total,
        checks: r.checks.map((c) => ({ check: c.label, ok: c.ok, detail: c.detail, items: c.items })),
      },
      cards: [
        { type: CARD.STAT, title: r.term ? `${r.term.name} readiness` : 'Term readiness', items: [{ label: 'Ready', value: `${r.score}%`, hint: `${r.passed} of ${r.total} checks pass`, ...(failing.length && { tone: r.score < 50 ? 'danger' : 'warning' }) }] },
        { type: CARD.CHECKLIST, title: 'Term setup checklist', items: r.checks.map((c) => ({ label: c.label, done: c.ok, detail: c.detail })) },
      ],
      actions: (pages.size ? [...pages.values()] : [{ label: 'Open academic terms', to: '/terms' }]).map((l) => ({ type: ACTION_TYPES.OPEN, ...l })),
    };
  },
});
