import client from '../../../api/client';

/**
 * API service for Module 9: Schedule Viewing
 */

export const m09Api = {
  /**
   * Fetch the weekly schedule for the current user or a specific student.
   * @param {string} [studentId] - Optional student ID for staff views.
   */
  fetchSchedule: async (studentId) => {
    const endpoint = studentId
      ? `/schedules/student/${studentId}`
      : `/schedules/me`;
    const { data } = await client.get(endpoint);
    return data.data;
  },

  /**
   * Fetch the list of courses in the schedule.
   * @param {string} [studentId] - Optional student ID for staff views.
   */
  fetchCourses: async (studentId) => {
    const endpoint = studentId
      ? `/schedules/student/${studentId}/courses`
      : `/schedules/me/courses`;
    const { data } = await client.get(endpoint);
    return data.items;
  },

  /**
   * Fetch detailed information for a specific course in the schedule.
   * @param {string} courseId - The ID of the course.
   * @param {string} [studentId] - Optional student ID for staff views.
   */
  fetchCourseDetail: async (courseId, studentId) => {
    const endpoint = studentId
      ? `/schedules/student/${studentId}/courses/${courseId}`
      : `/schedules/me/courses/${courseId}`;
    const { data } = await client.get(endpoint);
    return data.data;
  }
};
