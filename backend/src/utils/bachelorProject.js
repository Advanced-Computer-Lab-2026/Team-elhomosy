/** Req 60: rules for a schedule that contains the bachelor project. */
export const BACHELOR_PROJECT_SEASONS = ["Winter", "Spring"];
export const BACHELOR_MAX_CORE = 2;
export const BACHELOR_MAX_HUMA = 2;
export const BACHELOR_MAX_COURSES = 4;

/** Humanities (German courses, Seminar, Intro to Management, Project Management) have courseType "huma". */
export const isHumanities = (course) => course?.courseType === "huma";

/**
 * courses: the Course documents (or { code, courseType }) of the schedule's entries.
 * Returns a list of problems; an empty list means the schedule may contain the bachelor project.
 */
export function checkBachelorCourseLimits(courses) {
  const core = courses.filter((c) => c?.courseType === "core").length;
  const huma = courses.filter(isHumanities).length;
  const problems = [];
  if (core > BACHELOR_MAX_CORE)
    problems.push(
      `With the bachelor project a student may take at most ${BACHELOR_MAX_CORE} core courses (this schedule has ${core}).`,
    );
  if (huma > BACHELOR_MAX_HUMA)
    problems.push(
      `With the bachelor project a student may take at most ${BACHELOR_MAX_HUMA} humanities courses (this schedule has ${huma}).`,
    );
  if (courses.length > BACHELOR_MAX_COURSES)
    problems.push(
      `With the bachelor project a student may take at most ${BACHELOR_MAX_COURSES} other courses (this schedule has ${courses.length}).`,
    );
  return problems;
}
