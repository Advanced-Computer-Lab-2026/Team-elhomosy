import { defineTool, CARD, ACTION_TYPES } from '../../../contracts.js';
import { ApiError } from '../../../../utils/ApiError.js';
import { ROLES } from '../../../../constants/enums.js';
import { Course } from '../../../../models/index.js';
import { catalogueGaps } from '../../../services/workQueue/admin.js';

/**
 * Hey Slotify staff tool: courses missing required information (brief 10.4). Reqs 18-20: "Each course includes its code,
 * name, credit hours, course type (core, elective, huma), faculty/major, recommended semester, offering season and
 * prerequisites." Also prerequisites that are not in the catalogue. READ-ONLY.
 */
export default defineTool({
  name: 'admin_catalogue_gaps',
  description:
    'Courses in the catalogue that miss required information (name, credit hours, course type, faculty, recommended semester, ' +
    'offering season) or name a prerequisite that is not in the catalogue. Use it for "which courses are missing information", ' +
    '"are all prerequisites valid".',
  roles: [ROLES.ADMIN],
  input: { type: 'object', properties: { limit: { type: 'integer', minimum: 1, maximum: 25 } }, additionalProperties: false },
  async run(input, user) {
    if (user?.role !== ROLES.ADMIN) throw new ApiError(403, 'Catalogue checks are for the Administrator'); // the registry checks too
    const courses = await Course.find({}, 'code name faculty courseType creditHours offeringSeasons recommendedFor prerequisites').limit(2000).lean();
    const gaps = catalogueGaps(courses);
    const shown = gaps.slice(0, input.limit ?? 10);
    return {
      summary: gaps.length
        ? `${gaps.length} of ${courses.length} courses miss information: ${shown.map((g) => `${g.code} (${g.why.join(', ')})`).join('; ')}${gaps.length > shown.length ? '; …' : ''}.`
        : `All ${courses.length} courses have every required field and known prerequisites.`,
      data: { courses: courses.length, total: gaps.length, gaps: shown },
      cards: shown.length ? [{ type: CARD.LIST, title: 'Courses with missing information', total: gaps.length, items: shown.map((g) => ({ label: `${g.code}${g.name ? ` · ${g.name}` : ''}`, detail: g.why.join(', ') })) }] : undefined,
      actions: [{ type: ACTION_TYPES.OPEN, label: 'Open the course catalogue', to: '/courses' }],
    };
  },
});
