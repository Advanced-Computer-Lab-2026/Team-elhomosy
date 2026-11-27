import { SEASON_OPTIONS } from './termUtils.js';

// ---------------------------------------------------------------------------------
// These values MUST match backend/src/constants/enums.js (COURSE_TYPES, MAJORS,
// FACULTIES, SEASONS), including capital letters. If the backend rejects a value,
// fix it here, in one place.
// ---------------------------------------------------------------------------------
export const COURSE_TYPE_OPTIONS = [
  { value: 'core', label: 'Core' },
  { value: 'elective', label: 'Elective' },
  { value: 'huma', label: 'Huma' },
];
export const MAJOR_OPTIONS = ['CS', 'DMET'];
export const FACULTY_OPTIONS = ['MET'];
export const SEMESTER_OPTIONS = Array.from({ length: 10 }, (_, i) => String(i + 1));
export { SEASON_OPTIONS };

export const ROW_HEIGHT = 56; // the Course catalogue's fixed row height (px); rows per page = what fits (useFitRows)

export const typeLabel = (value) => COURSE_TYPE_OPTIONS.find((o) => o.value === value)?.label ?? value;

/** Badge colours from the wireframe: Core blue, Elective green, Huma yellow. */
export const typeTone = (value) => ({ core: 'info', elective: 'success', huma: 'warning' })[value] ?? 'neutral';

/** Table "Major" column: CS, DMET or CS/DMET (falls back to the faculty). */
export const majorLabel = (course) => (course.majors?.length ? course.majors.join('/') : course.faculty || '–');

/** Table "Sem" column: one number when it is the same everywhere, otherwise "CS 7 · DMET 5". */
export function semesterLabel(course) {
  const rec = course.recommendedFor || [];
  if (!rec.length) return '–';
  const semesters = [...new Set(rec.map((r) => r.semester))];
  return semesters.length === 1 ? String(semesters[0]) : rec.map((r) => `${r.major} ${r.semester}`).join(' · ');
}

// ------------------------------------------------------------------ form helpers

export const blankForm = () => ({
  code: '',
  name: '',
  lectureHours: '',
  tutorialHours: '',
  labHours: '',
  creditHours: '',
  courseType: '',
  faculty: FACULTY_OPTIONS[0],
  recommendedFor: [{ major: '', semester: '' }],
  offeringSeasons: [],
  prerequisites: [],
});

/** Course document -> form values (numbers become text for the inputs). */
export function formFromCourse(course) {
  return {
    code: course.code ?? '',
    name: course.name ?? '',
    lectureHours: String(course.lectureHours ?? 0),
    tutorialHours: String(course.tutorialHours ?? 0),
    labHours: String(course.labHours ?? 0),
    creditHours: String(course.creditHours ?? ''),
    courseType: course.courseType ?? '',
    faculty: course.faculty ?? FACULTY_OPTIONS[0],
    recommendedFor: course.recommendedFor?.length
      ? course.recommendedFor.map((r) => ({ major: r.major, semester: String(r.semester) }))
      : [{ major: '', semester: '' }],
    offeringSeasons: [...(course.offeringSeasons || [])],
    prerequisites: [...(course.prerequisites || [])],
  };
}

/** lecture + tutorial + lab, the way the backend and the curriculum sheet calculate it. */
export const sumHours = (form) =>
  Number(form.lectureHours || 0) + Number(form.tutorialHours || 0) + Number(form.labHours || 0);

/** Returns { field: message } for anything wrong. Empty object = valid. The backend validates again. */
export function validateCourseForm(form) {
  const errors = {};
  if (!form.code.trim()) errors.code = 'Enter the course code, e.g. CSEN 704';
  if (!form.name.trim()) errors.name = 'Enter the course name';
  if (!form.courseType) errors.courseType = 'Choose a course type';
  if (form.creditHours === '' || Number(form.creditHours) < 0) errors.creditHours = 'Enter the credit hours';

  const rows = form.recommendedFor;
  const complete = rows.filter((r) => r.major && r.semester);
  const partial = rows.some((r) => (r.major || r.semester) && !(r.major && r.semester));
  if (partial) errors.recommendedFor = 'Choose both a major and a semester for each row';
  else if (complete.length === 0) errors.recommendedFor = 'Add at least one major and semester';

  if (form.offeringSeasons.length === 0) errors.offeringSeasons = 'Choose at least one offering season';
  return errors;
}

/** Form values -> the JSON the backend expects. */
export function buildPayload(form) {
  return {
    code: form.code.trim(),
    name: form.name.trim(),
    lectureHours: Number(form.lectureHours || 0),
    tutorialHours: Number(form.tutorialHours || 0),
    labHours: Number(form.labHours || 0),
    creditHours: Number(form.creditHours),
    courseType: form.courseType,
    faculty: form.faculty,
    recommendedFor: form.recommendedFor
      .filter((r) => r.major && r.semester)
      .map((r) => ({ major: r.major, semester: Number(r.semester) })),
    offeringSeasons: form.offeringSeasons,
    prerequisites: form.prerequisites,
  };
}
