/**
 * MODULE 10: labels and colours for the advising student's Academic history page.
 * Course results are not workflow statuses (config/statusTones.js), so their tones are decided here.
 */

/** Grade chip tone, GUC scale (0.7 best, 5.0 worst): A+ to C- good, D+ and D low, F / FA / unattended failed. */
export function gradeTone(grade, status) {
  if (status === 'unattended' || grade === 'F' || grade === 'FA') return 'danger';
  if (grade === 'D+' || grade === 'D') return 'warning';
  return 'success';
}

export const RESULT_LABELS = { passed: 'Passed', failed: 'Failed', unattended: 'Unattended', in_progress: 'In progress' };
export const RESULT_TONES = { passed: 'success', failed: 'danger', unattended: 'danger', in_progress: 'info' };

export const STANDING_LABELS = { good: 'Good standing', probation: 'Probation' };

/** "3.12", or "—" when there is none */
export const formatGpa = (gpa) => (gpa != null ? Number(gpa).toFixed(2) : '—');

/** GUC GPA scale: 0.7 is the best, 5.0 the worst; a GPA of 3.70 or above means probation (same as the backend's
 *  constants/enums.js PROBATION_GPA, which the frontend cannot import). */
export const GPA_BEST = 0.7;
export const GPA_WORST = 5.0;
export const PROBATION_GPA = 3.7;
