/** MODULE 4: small display helpers for the Students pages. */

export const STUDENT_TYPE_LABELS = { normal: 'Normal', advising: 'Advising' };
export const studentTypeLabel = (t) => STUDENT_TYPE_LABELS[t] ?? t;

export const ACADEMIC_STANDING_LABELS = { good: 'Good standing', probation: 'Probation' };
