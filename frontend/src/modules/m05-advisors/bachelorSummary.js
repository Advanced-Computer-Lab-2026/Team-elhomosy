/**
 * MODULE 5 (req 59 shown on req 53's page): the numbers behind the "Bachelor" row's short line.
 * Req 59: "Bachelor-project eligibility requires completion of all courses from semesters 1-6 and all English courses
 * including RPW. A student with only one or two failed courses from semesters 1-6 remains eligible if all English
 * courses including RPW are complete."
 * Read from the eligibility response's bachelorReasons (Module 10's wording), frontend only.
 */

// The English courses, as Module 10 counts them (getBachelorEligibility's ENGLISH_CODES): not counted as semester 1-6
const ENGLISH = ['AS102', 'SM101', 'CPS402', 'RPW401'];
const norm = (c) => String(c ?? '').replace(/\s+/g, '').toUpperCase();
const codesAfter = (reasons, prefix) =>
  reasons
    .filter((r) => String(r).toLowerCase().startsWith(prefix))
    .flatMap((r) => String(r).slice(String(r).indexOf(':') + 1).split(','))
    .map((c) => c.trim())
    .filter(Boolean);

/**
 * { undeclared, semester: [code] }: the semester 1-6 courses that block the project (not completed, plus the failed
 * ones when there are more than two), without the English courses.
 */
export function bachelorSummary(reasons = []) {
  const undeclared = reasons.some((r) => /major not declared/i.test(r));
  const seen = new Set();
  const semester = [...codesAfter(reasons, 'semester 1-6 courses not completed'), ...codesAfter(reasons, 'more than two failed')].filter(
    (code) => !ENGLISH.includes(norm(code)) && !seen.has(norm(code)) && seen.add(norm(code))
  );
  return { undeclared, semester };
}
