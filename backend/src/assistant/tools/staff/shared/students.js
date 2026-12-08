import { ApiError } from '../../../../utils/ApiError.js';
import { studentSearch } from '../../../../utils/query.js';
import { ROLES, STUDENT_TYPES } from '../../../../constants/enums.js';
import { User } from '../../../../models/index.js';
import { CARD } from '../../../contracts.js';

/**
 * Hey Slotify staff tools: find ONE advising student by name, student ID or email (the student lists' own search,
 * utils/query.js studentSearch). Active accounts only. READ-ONLY.
 */

export const MAX_MATCHES = 6;
export const STUDENT_BRIEF_FIELDS =
  'fullName student.studentId student.major student.currentSemester student.gpa student.academicStanding student.assignedAdvisor student.workflow student.completedHours';

/** Active advising students matching the query (own students only when advisorId is given), at most MAX_MATCHES + 1. */
export function findAdvisingStudents(query, { advisorId = null, fields = STUDENT_BRIEF_FIELDS } = {}) {
  return User.find(
    {
      role: ROLES.STUDENT,
      'student.studentType': STUDENT_TYPES.ADVISING,
      isActive: true,
      ...(advisorId && { 'student.assignedAdvisor': advisorId }),
      ...studentSearch(String(query).trim()),
    },
    fields
  )
    .limit(MAX_MATCHES + 1)
    .lean();
}

/**
 * One student from the matches, or a tool result asking which one (several), or a 404 (none).
 * -> { student } | { result }
 */
export function pickOne(matches, query, { mineOnly = false } = {}) {
  if (matches.length === 0) throw new ApiError(404, `${mineOnly ? 'None of your advising students matches' : 'No advising student matches'} "${query}"`);
  if (matches.length === 1) return { student: matches[0] };
  const shown = matches.slice(0, MAX_MATCHES);
  return {
    result: {
      summary: `${matches.length > MAX_MATCHES ? `More than ${MAX_MATCHES}` : matches.length} ${mineOnly ? 'of your students' : 'advising students'} match "${query}". Ask which one: ${shown.map((s) => `${s.fullName} (${s.student.studentId})`).join(', ')}.`,
      data: { matches: shown.map((s) => ({ name: s.fullName, studentId: s.student.studentId })) },
      cards: [{ type: CARD.LIST, title: 'Which student?', items: shown.map((s) => ({ label: s.fullName, detail: s.student.studentId, to: `/advising-students/${s._id}` })), total: matches.length }],
    },
  };
}

export const sameId = (a, b) => String(a?._id ?? a) === String(b?._id ?? b);
