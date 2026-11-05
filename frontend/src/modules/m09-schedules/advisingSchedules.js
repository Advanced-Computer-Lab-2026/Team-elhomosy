import api from '../../api/client';

/**
 * MODULE 9 (reqs 79-82): advising students' schedules and their lifecycle.
 * API calls and display helpers for the list and details pages. Lists return { items, total, page, limit, term }.
 */

/** List. queryString from useUrlFilters (search, status, advisor, major, page, limit). */
export async function fetchAdvisingSchedules(queryString) {
  const { data } = await api.get(`/schedules/advising-schedules?${queryString}`);
  return data;
}

/** { advisors: [{ _id, fullName }] } for the Coordinator's Advisor chip (empty for an Advisor). */
export async function fetchAdvisingFilterOptions() {
  const { data } = await api.get('/schedules/advising-schedules/filter-options');
  return data;
}

/** Req 79. Returns { schedule } with entries, totals and validation. */
export async function fetchAdvisingSchedule(id) {
  const { data } = await api.get(`/schedules/advising-schedules/${id}`);
  return data;
}

/** StudentSchedule.status -> the label StatusBadge colours (config/statusTones.js). */
export const SCHEDULE_STATUS_LABELS = { draft: 'Draft', ready_for_review: 'Ready for Student Review', processed: 'Processed' };
export const scheduleStatusLabel = (s) => SCHEDULE_STATUS_LABELS[s] ?? s;

/** Validation issue types (req 79) -> the heading the details page groups them under. */
export const ISSUE_TYPE_LABELS = {
  missing_slot: 'Missing slots',
  unpublished: 'Unpublished offerings',
  clash: 'Timetable clashes',
  over_capacity: 'Groups over capacity',
  prerequisite: 'Prerequisites not passed',
  credit_hours: 'Credit hours over the allowance',
  missing_mandatory: 'Missing mandatory courses',
};

export const SLOT_TYPE_LABELS = { lecture: 'Lecture', tutorial: 'Tutorial', lab: 'Lab' };
export const STANDING_LABELS = { good: 'Good standing', probation: 'Probation' };

/** "Sun 10:00–11:30 · C7.202" */
export const sessionText = (s) => `${s.day.slice(0, 3)} ${s.startTime}–${s.endTime} · ${s.room}`;
