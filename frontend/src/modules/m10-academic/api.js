import api from "../../api/client";

/**
 * MODULE 10: every call to the academic API lives in this file, so the pages never write URLs themselves.
 * studentId = 'me' for the logged-in advising student, or the student's _id for advisors / coordinators.
 */

/** Summary, completed / current / remaining courses and the years that have a transcript (req 54). */
export async function fetchHistory(studentId) {
  const { data } = await api.get(`/academic/${studentId}/history`);
  return data;
}

/** Failed / unattended courses that are mandatory-course candidates (req 61, advisors and coordinators only). */
export async function fetchMandatoryCandidates(studentId) {
  const { data } = await api.get(`/academic/${studentId}/mandatory-candidates`);
  return data;
}

/** One academic year's transcript, e.g. year = '2024/2025' (req 55). Returns { student, academicYear, sections }. */
export async function fetchTranscript(studentId, year) {
  const { data } = await api.get(`/academic/${studentId}/transcript`, {
    params: { year },
  });
  return data;
}
/** Advising reason, credit-hour allowance, workflow status and bachelor-project eligibility (req 59, advisors, coordinators and administrators only). */
export async function fetchEligibility(studentId) {
  const { data } = await api.get(`/academic/${studentId}/eligibility`);
  return data;
}
/** Create a graduation plan as a private draft (req 103, the student's advisor only). terms: [{ season, year, courses: [planKey] }] */
/** The newest graduation plan this user may see for the student, or { plan: null } (reqs 103, 106). */
export async function fetchGraduationPlan(studentId) {
  const { data } = await api.get(`/academic/${studentId}/graduation-plan`);
  return data;
}

/** Save a graduation plan as a private draft. draft: true = unfinished (req 106), false = complete (req 103). */
export async function createGraduationPlan(
  studentId,
  terms,
  { draft = false } = {},
) {
  const { data } = await api.post(`/academic/${studentId}/graduation-plan`, {
    terms,
    draft,
  });
  return data;
}
/** Add the bachelor project to the student's draft schedule, or change its season (req 60). season: 'Winter' | 'Spring' */
export async function setBachelorProject(studentId, season) {
  const { data } = await api.put(`/academic/${studentId}/bachelor-project`, {
    season,
  });
  return data;
}
