/**
 * MODULE 7: how many weekly sessions a group needs. This is the SAME rule the server checks
 * (backend/src/services/offeringRules.js, expectedSessions). The screen uses it to show the right
 * number of session rows; the server still has the final word.
 *
 *   1) From the course's hours, "2 hours = 1 session": a 4-hour tutorial meets twice a week.
 *   2) If the course has 0 hours for this type (0 can mean "not filled in"), the other groups of the
 *      same type in this offering decide: all tutorials of a course meet the same number of times.
 *   3) Otherwise (the first group of that type, no hours known) there is no rule: returns null.
 */

const timesWord = (n) => (n === 1 ? 'once' : n === 2 ? 'twice' : `${n} times`);
const sessionsWord = (n) => `${n} session${n === 1 ? '' : 's'}`;

export function expectedSessions(offering, type, ignoreGroupId) {
  const code = offering?.course?.code || 'This course';
  const hours = offering?.course?.[`${type}Hours`];
  if (typeof hours === 'number' && hours > 0) {
    const count = Math.max(1, Math.ceil(hours / 2));
    return { count, message: `${code} ${type}s are ${hours} hours a week, so each ${type} group meets ${timesWord(count)} (${sessionsWord(count)})` };
  }
  const sibling = (offering?.groups ?? []).find((g) => g.type === type && !(ignoreGroupId != null && String(g._id) === String(ignoreGroupId)));
  if (sibling) {
    const count = sibling.sessions?.length ?? 1;
    return { count, message: `${code} ${type}s meet ${timesWord(count)} a week (like ${type} ${sibling.groupNumber}), so this group needs ${sessionsWord(count)}` };
  }
  return null;
}