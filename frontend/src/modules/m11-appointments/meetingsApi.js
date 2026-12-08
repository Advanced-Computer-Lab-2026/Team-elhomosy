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
