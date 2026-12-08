import { defineTool, CARD, ACTION_TYPES } from '../../../contracts.js';
import { ApiError } from '../../../../utils/ApiError.js';
import { ROLES } from '../../../../constants/enums.js';
import { AcademicRecord, Course } from '../../../../models/index.js';
import { getExtraHoursOptions } from '../../../../controllers/m08-extra-hours.controller.js';
import { canonicalCode } from '../../../services/coursePlanner.js';
import { extraHourPrice } from '../../student/advising.js';
import { callHandler } from '../shared/callHandler.js';
import { findAdvisingStudents, pickOne } from '../shared/students.js';
import { egp, plural } from '../shared/extraHours.js';

/**
 * Hey Slotify staff tool: "Can Jomana get 3 extra hours? How much would MATH 401 cost?" (brief 8.8). Req 83: "Probation
 * students cannot receive extra hours. Other students may not exceed 34 total hours. A student not graduating within one
 * year may add at most three hours above the standard allowance... Repeated-course hours cost EGP 1,000 each; new-course
 * hours cost EGP 800 each." The limits come from the request page's own handler (getExtraHoursOptions: the student's OWN
 * advisor only, like the page); prices from EXTRA_HOUR_PRICES. Requests are made in the schedule builder. READ-ONLY.
 */

/** Pure: the itemized cost of courses. options = the handler's course options (with kind / pricePerHour), else the rule. */
export function itemizedCost(codes, options, fallback) {
  return codes.map((code) => {
    const o = options.find((x) => x.code === code);
    if (o) return { code, name: o.name, hours: o.creditHours, kind: o.kind, pricePerHour: o.pricePerHour, subtotal: o.creditHours * o.pricePerHour, source: 'request page options' };
    const f = fallback.get(code);
    if (!f) return { code, unknown: true };
    const p = extraHourPrice(f.repeated);
    return { code, name: f.name, hours: f.creditHours, kind: p.kind, pricePerHour: p.perHour, subtotal: f.creditHours * p.perHour, source: 'price rule' };
  });
}

export default defineTool({
  name: 'advisor_extra_hours_check',
  description:
    "Checks extra hours for one of the Advisor's OWN advising students (found by name or student ID): whether extra hours are " +
    'allowed (req 83: none on probation; at most 3 above the allowance, or up to 34 when graduating within one year), how many ' +
    'more are possible now, whether `hours` fits, and the itemized cost of `codes` (repeated EGP 1,000 / new EGP 800 per hour). ' +
    'Requests are made in the schedule builder. Use it for "can Jomana get 3 extra hours", "how much would MATH 401 cost".',
  roles: [ROLES.ADVISOR],
  input: {
    type: 'object',
    properties: {
      query: { type: 'string', minLength: 2, maxLength: 60 },
      hours: { type: 'integer', minimum: 1, maximum: 10 },
      codes: { type: 'array', maxItems: 6, items: { type: 'string', minLength: 3, maxLength: 20 } },
    },
    required: ['query'],
    additionalProperties: false,
  },

  async run(input, user) {
    if (user?.role !== ROLES.ADVISOR) throw new ApiError(403, 'Extra-hours checks are for Advisors'); // the registry checks too
    const pick = pickOne(await findAdvisingStudents(input.query, { advisorId: user._id }), input.query, { mineOnly: true });
    if (pick.result) return pick.result;
    const s = pick.student;
    const body = await callHandler(getExtraHoursOptions, { params: { studentId: String(s._id) }, user });
    const { limits, draft } = body;

    // the courses asked about: the handler's options first; any other code priced with the same rule (failed before = repeated)
    const catalogue = await Course.find().select('code name creditHours').lean();
    const codes = (input.codes ?? []).map((c) => canonicalCode(c, catalogue.map((x) => x.code)));
    const missing = codes.filter((c) => !(body.courses ?? []).some((o) => o.code === c));
    const fallback = new Map();
    for (const code of missing) {
      const c = catalogue.find((x) => x.code === code);
      if (!c) continue;
      const repeated = Boolean(await AcademicRecord.exists({ student: s._id, courseCode: code, status: { $in: ['failed', 'unattended'] } }));
      fallback.set(code, { name: c.name, creditHours: c.creditHours, repeated });
    }
    const items = itemizedCost(codes, body.courses ?? [], fallback);
    const total = items.reduce((n, i) => n + (i.subtotal ?? 0), 0);

    const allowed = !limits.onProbation && limits.available > 0;
    const fits = input.hours ? allowed && input.hours <= limits.available : null;
    const rule = limits.onProbation
      ? `${s.fullName} is on probation, so extra hours are not allowed (req 83).`
      : `${s.fullName} can get up to ${plural(limits.available, 'more extra hour')} now (allowance ${limits.standardAllowance} h, at most ${limits.maxAllowed} h in total: ${limits.reason.toLowerCase()}${limits.alreadyRequested ? `; ${limits.alreadyRequested} h already requested` : ''}).`;
    const ask = input.hours ? ` ${input.hours} extra ${input.hours === 1 ? 'hour' : 'hours'}: ${fits ? 'within the limit' : 'NOT within the limit'}.` : '';
    const cost = items.length ? ` Cost: ${items.map((i) => (i.unknown ? `${i.code} not found` : `${i.code} ${i.hours} h × ${egp(i.pricePerHour)} (${i.kind}) = ${egp(i.subtotal)}`)).join('; ')}${items.length > 1 ? `; total ${egp(total)}` : ''}.` : '';

    return {
      summary: `${rule}${ask}${cost} Requests are made in the schedule builder${draft?.editable ? '' : ' while the schedule is a draft'}.`,
      data: {
        student: { name: s.fullName, studentId: s.student.studentId },
        allowed,
        onProbation: limits.onProbation,
        graduatingWithinYear: limits.graduatingWithinYear,
        standardAllowance: limits.standardAllowance,
        maxAllowed: limits.maxAllowed,
        alreadyRequested: limits.alreadyRequested,
        availableNow: limits.available,
        askedHours: input.hours ?? null,
        fits,
        draft: { exists: draft?.exists, status: draft?.status ?? null, draftHours: draft?.draftHours ?? null, editable: draft?.editable },
        cost: { items, total },
        prices: body.prices,
        hasPendingRequest: body.hasPending,
      },
      cards: [
        {
          type: CARD.STAT,
          title: `Extra hours: ${s.fullName}`,
          items: [
            { label: 'Possible now', value: limits.onProbation ? 'None (probation)' : `${limits.available} h`, ...(allowed ? {} : { tone: 'danger' }) },
            { label: 'Allowance', value: `${limits.standardAllowance} h`, hint: `max ${limits.maxAllowed} h` },
            ...(items.length ? [{ label: 'Cost', value: egp(total) }] : []),
          ],
        },
      ],
      actions: [{ type: ACTION_TYPES.OPEN, label: 'Open the schedule builder', to: `/advising-scheduling/${s._id}/courses` }],
    };
  },
});
