import api from '../../api/client';

/** MODULE 11, slice 4: the advisor's meetings. */
export async function fetchMeetings(search, signal) {
  const { data } = await api.get('/appointments/meetings', { params: search ? { search } : {}, signal });
  return data;
}

/** { meeting, brief } */
export async function fetchMeeting(id, signal) {
  const { data } = await api.get(`/appointments/meetings/${id}`, { signal });
  return data;
}

export async function saveMeetingNote(id, body) {
  const { data } = await api.patch(`/appointments/meetings/${id}/note`, body);
  return data;
}

export async function markMissed(id) {
  const { data } = await api.patch(`/appointments/meetings/${id}/missed`);
  return data;
}

// ---------------------------------------------------------------- advisor redesign: meeting page + "meeting started"

/** Starts a booked meeting (early too). Returns { meeting, brief }. */
export async function startMeeting(id) {
  const { data } = await api.patch(`/appointments/meetings/${id}/start`);
  return data;
}

/** The planning data: { studentId, draftCourses, canAdd, removals, removable, weak, allowance, maxWithExtra, loadRule, hasDraft, draftStatus }. */
export async function fetchMeetingPlan(id, signal) {
  const { data } = await api.get(`/appointments/meetings/${id}/plan`, { signal });
  return data;
}

/** "End meeting & save": met + note + plan. body: { advisorNote, plan: { addedToDraft, agreed, removalsRequested, hours, weakCount } } */
export async function endMeeting(id, body) {
  const { data } = await api.patch(`/appointments/meetings/${id}/end`, body);
  return data;
}

/** The advisor cancels a booked meeting that has not started (the student is notified). */
export async function cancelMeetingAsAdvisor(id) {
  const { data } = await api.patch(`/appointments/meetings/${id}/cancel`);
  return data;
}

/** Req 64 through Module 10's endpoint. body: { courseCode, reasonType, reason (10+ characters) }. */
export async function requestMandatoryRemoval(studentId, body) {
  const { data } = await api.post(`/academic/${studentId}/mandatory-removal`, body);
  return data;
}
