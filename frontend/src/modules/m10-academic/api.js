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

/** Submitted, accepted, and legacy rejected plans; drafts remain private (reqs 110-112). */
export async function fetchSubmittedGraduationPlans(params = {}) {
  const { data } = await api.get("/academic/graduation-plans", { params });
  return data;
}

/** Advisor choices for the Coordinator's graduation-plan filters (req 111). */
export async function fetchGraduationPlanFilterOptions() {
  const { data } = await api.get("/academic/graduation-plans/filter-options");
  return data;
}

/** Coordinator decision; rejection returns the plan to a private draft (req 113). */
export async function decideGraduationPlan(planId, decision, note) {
  const { data } = await api.put(
    `/academic/graduation-plans/${planId}/decision`,
    { decision, note },
  );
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
/** Update my graduation plan while it is a draft (req 104). */
export async function updateGraduationPlan(
  studentId,
  terms,
  { draft = false } = {},
) {
  const { data } = await api.put(`/academic/${studentId}/graduation-plan`, {
    terms,
    draft,
  });
  return data;
}

/** Delete my graduation plan while it is a draft (req 105). */
export async function deleteGraduationPlan(studentId) {
  const { data } = await api.delete(`/academic/${studentId}/graduation-plan`);
  return data;
}
/** Submit my graduation plan (req 107). terms = my latest choices, saved and submitted together. */
export async function submitGraduationPlan(studentId, terms) {
  const { data } = await api.post(
    `/academic/${studentId}/graduation-plan/submit`,
    { terms },
  );
  return data;
}

/** The newest exit-exam request I may see, and the one failed course an exit exam could cover (reqs 108, 109). */
export async function fetchExitExam(studentId) {
  const { data } = await api.get(`/academic/${studentId}/exit-exam`);
  return data;
}

/** Request an exit exam (req 108). body: { courseCode, reasonType: 'not_offered' | 'no_valid_placement', reason } */
export async function requestExitExam(studentId, body) {
  const { data } = await api.post(`/academic/${studentId}/exit-exam`, body);
  return data;
}

/** The Coordinator approves or rejects an exit-exam request with a response note (req 109). decision: 'Approved' | 'Rejected' */
export async function decideExitExam(studentId, requestId, decision, note) {
  const { data } = await api.put(
    `/academic/${studentId}/exit-exam/${requestId}/decision`,
    { decision, note },
  );
  return data;
}
/** Request the removal of a mandatory course (req 64). body: { courseCode, reasonType, reason } */
export async function requestMandatoryRemoval(studentId, body) {
  const { data } = await api.post(
    `/academic/${studentId}/mandatory-removal`,
    body,
  );
  return data;
}

/** Exit-exam requests list: the Coordinator sees all, an Advisor the ones they made (reqs 108-109). */
export async function fetchExitExamRequests(queryString = "") {
  const { data } = await api.get(`/academic/exit-exams?${queryString}`);
  return data;
}
