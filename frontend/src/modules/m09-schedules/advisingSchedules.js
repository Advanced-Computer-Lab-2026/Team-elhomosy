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

/** Req 80: draft -> ready for student review. Returns the refreshed { schedule }; 409 with details.issues if invalid. */
export async function markScheduleReady(id) {
  const { data } = await api.post(`/schedules/advising-schedules/${id}/ready`);
  return data;
}

/** Req 81: ready for student review -> processed. 409 with details.issues or details.blockers when blocked. */
export async function processAdvisingSchedule(id) {
  const { data } = await api.post(`/schedules/advising-schedules/${id}/process`);
  return data;
}

/** Req 82: processed -> draft (version + 1). reason is required (400 without it). */
export async function reopenAdvisingSchedule(id, reason) {
  const { data } = await api.post(`/schedules/advising-schedules/${id}/reopen`, { reason });
  return data;
}

/** A Ready schedule back to a draft (version + 1). reason: 10 to 500 characters. 409 when a slot change request is pending. */
export async function backToDraftAdvisingSchedule(id, reason) {
  const { data } = await api.post(`/schedules/advising-schedules/${id}/back-to-draft`, { reason });
  return data;
}

/** The longest reopening reason the backend accepts. */
export const REOPEN_REASON_MAX = 500;

/** StudentSchedule.status -> the label StatusBadge colours (config/statusTones.js). */
export const SCHEDULE_STATUS_LABELS = { draft: 'Draft', ready_for_review: 'Ready for Student Review', processed: 'Processed' };
export const scheduleStatusLabel = (s) => SCHEDULE_STATUS_LABELS[s] ?? s;

/** Validation issue types (req 79) -> the heading the details page groups them under. */
export const ISSUE_TYPE_LABELS = {
  no_courses: 'No courses selected',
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

/**
 * The details response's entries -> the sessions Module 8's WeekGrid draws
 * ({ day, startTime, endTime, room, code, name, type, color }), one colour per course. Only CHOSEN groups are drawn,
 * so WeekGrid outlines two classes in the same slot in red (a clash).
 * (m09's toWeekSessions in schedule.js reads the student API's other shape: courses[].slots with a slot number.)
 */
export const entriesToWeekSessions = (entries = []) =>
  entries.flatMap((e, courseIdx) =>
    e.slots
      .filter((slot) => slot.group)
      .flatMap((slot) =>
        slot.group.sessions.map((s) => ({
          day: s.day,
          startTime: s.startTime,
          endTime: s.endTime,
          room: s.room,
          code: e.course.code,
          name: e.course.name,
          type: slot.type,
          color: courseIdx % 5,
        }))
      )
  );
