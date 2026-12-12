import { defineTool, CARD, ACTION_TYPES } from '../../../contracts.js';
import { ApiError } from '../../../../utils/ApiError.js';
import { ROLES } from '../../../../constants/enums.js';
import { CourseOffering, Term } from '../../../../models/index.js';
import { offeringIssuesOf } from '../../../services/workQueue/admin.js';

/**
 * Hey Slotify staff tool: the problems of a term's course offerings (brief 10.3; reqs 22-27: "A course offering ... includes
 * ... assigned instructor(s), eligible major/semester groups, publication status, and all lecture, tutorial and lab groups";
 * "Only published offerings appear during schedule creation"). Clashes use the offering form's own check (findConflicts,
 * computed: they are not stored). READ-ONLY.
 */
const ID = '^[0-9a-fA-F]{24}$';
const MAX = 10;
const list = (a) => a.slice(0, MAX).join(', ') + (a.length > MAX ? ` (+${a.length - MAX} more)` : '');

export default defineTool({
  name: 'admin_offering_issues',
  description:
    'The problems of the course offerings of the current term (or termId): unpublished offerings, offerings without groups, room or ' +
    'instructor clashes, groups with 0 capacity and offerings with no instructor. Use it for "which offerings are unpublished", ' +
    '"any room clashes", "which offerings have no instructor".',
  roles: [ROLES.ADMIN],
  input: { type: 'object', properties: { termId: { type: 'string', pattern: ID } }, additionalProperties: false },
  async run(input, user) {
    if (user?.role !== ROLES.ADMIN) throw new ApiError(403, 'Offering checks are for the Administrator'); // the registry checks too
    const term = input.termId ? await Term.findById(input.termId).lean() : await Term.findOne({ isCurrent: true }).lean();
    if (!term) throw new ApiError(404, input.termId ? 'Term not found' : 'No current term is set');
    const offerings = await CourseOffering.find({ term: term._id }, 'course isPublished instructors groups').populate('course', 'code').limit(1000).lean();
    const r = offeringIssuesOf(offerings);
    const name = `${term.season} ${term.academicYear}`;
    const rows = [
      ['Unpublished', r.unpublished],
      ['No groups (cannot be published)', r.noGroups],
      ['Room or instructor clashes', r.conflicts.map((c) => `${c.group}: ${c.message}`)],
      ['Groups with 0 capacity', r.zeroCapacity],
      ['No instructor', r.noInstructor],
    ];
    const problems = rows.filter(([, a]) => a.length);
    return {
      summary: problems.length
        ? `${name} (${offerings.length} offerings): ${problems.map(([label, a]) => `${label} ${a.length}`).join(', ')}. ${problems.map(([label, a]) => `${label}: ${list(a)}`).join('. ')}.`
        : `${name}: no problem found in its ${offerings.length} offerings.`,
      data: { term: name, offerings: offerings.length, unpublished: r.unpublished, noGroups: r.noGroups, conflicts: r.conflicts.slice(0, 25), zeroCapacity: r.zeroCapacity, noInstructor: r.noInstructor },
      cards: [{ type: CARD.CHECKLIST, title: `${name} offerings`, items: rows.map(([label, a]) => ({ label, done: a.length === 0, detail: a.length ? list(a) : 'None' })) }],
      actions: [{ type: ACTION_TYPES.OPEN, label: 'Open course offerings', to: '/offerings' }],
    };
  },
});
