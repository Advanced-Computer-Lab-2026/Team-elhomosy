/**
 * Calculates the maximum allowed credit hours for an advising student.
 *
 * @param {number} currentSemester - The student's current semester (e.g., 3, 5, 8)
 * @param {string} academicStanding - e.g., 'Regular', 'Good', 'Probation'
 * @returns {number} The calculated credit hour allowance.
 */
export function getCreditAllowance(currentSemester, academicStanding) {
  let baseAllowance = 24; // Default for semesters 8+

  // Determine base allowance based on semester rules
  if (currentSemester <= 4) {
    baseAllowance = 34;
  } else if (currentSemester <= 6) {
    baseAllowance = 30;
  } else if (currentSemester === 7) {
    baseAllowance = 28;
  }

  // Apply probation penalty: 25% fewer credit hours, rounded up to the nearest whole number
  const isProbation =
    academicStanding && academicStanding.toLowerCase() === "probation";

  if (isProbation) {
    return Math.ceil(baseAllowance * 0.75);
  }

  return baseAllowance;
}
