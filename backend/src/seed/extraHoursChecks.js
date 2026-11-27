import { ACADEMIC_STANDING, PROBATION_GPA } from '../constants/enums.js';
import { getCreditAllowance } from '../utils/advising.js';

/**
 * The req 83 eligibility checks saved on a seeded extra-hours request, computed with the same rules as
 * controllers/m08-extra-hours.controller.js (limitsFor), so every seeded request shows its checks (req 84) and they
 * match what the API would have saved:
 *  - probation (standing "probation" or GPA 3.70 or above): no extra hours
 *  - standard allowance by semester (34 / 30 / 28 / 24), 25% less on probation
 *  - graduating within one year: up to 34 in total; otherwise at most 3 above the standard allowance (never above 34)
 * student = a User document with its `student` part; requestedHours = the hours of this request.
 */
const MAX_TOTAL_HOURS = 34;
const NOT_GRADUATING_EXTRA = 3;

export function extraHoursChecks(student, requestedHours, { graduatingWithinYear = false } = {}) {
  const s = student.student ?? {};
  const onProbation = s.academicStanding === ACADEMIC_STANDING.PROBATION || (s.gpa ?? 0) >= PROBATION_GPA;
  const standardAllowance = getCreditAllowance(s.currentSemester, s.academicStanding);
  const maxAllowed = onProbation
    ? standardAllowance
    : graduatingWithinYear
      ? MAX_TOTAL_HOURS
      : Math.min(MAX_TOTAL_HOURS, standardAllowance + NOT_GRADUATING_EXTRA);
  return { standardAllowance, maxAllowed, requestedHours, onProbation, graduatingWithinYear };
}

/** True when the request passes every check (what the API requires before it saves a request). */
export const passesChecks = (c) => !c.onProbation && c.standardAllowance + c.requestedHours <= c.maxAllowed;
