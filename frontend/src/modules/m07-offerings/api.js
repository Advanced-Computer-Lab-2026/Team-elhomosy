import api from '../../api/client';

/**
 * MODULE 7: every call to the offerings API lives in this file,
 * so the pages never write URLs themselves.
 * Each function returns what the screen needs, or throws. Show the error with errorMessage(err).
 */

// ---------------------------------------------------------------- viewing (req 23)

/**
 * The list for the left panel.
 * `queryString` comes straight from useUrlFilters, e.g. "search=math&status=draft&page=1&limit=20".
 * Returns { items, total, page, limit, term }.
 */
export async function fetchOfferings(queryString = '') {
  const { data } = await api.get(`/offerings?${queryString}`);
  return data;
}

/** One offering with all its groups, for the right panel. */
export async function fetchOffering(id) {
  const { data } = await api.get(`/offerings/${id}`);
  return data.offering;
}

// ---------------------------------------------------------------- creating (req 22)

/** Every term, newest first, with the current one marked. Returns { items: [{ _id, name, isCurrent, ... }] }. */
export async function fetchTerms() {
  const { data } = await api.get('/offerings/terms');
  return data;
}

/** Courses that have NO offering in that term yet (the current term when termId is empty). Returns { items, total, term }. */
export async function fetchAvailableCourses(termId) {
  const { data } = await api.get('/offerings/available-courses', { params: termId ? { term: termId } : {} });
  return data;
}

/** body: { courseId, termId?, instructors: [name], eligibleGroups: [{ major, semester }] }. Returns the new (draft) offering. */
export async function createOffering(body) {
  const { data } = await api.post('/offerings', body); // body may also hold groups: [...] and publish: true
  return data.offering;
}

/** The New offering pop-up's check before its review step (nothing is saved). Returns { ok, alreadyExists, problems }. */
export async function validateNewOffering(body) {
  const { data } = await api.post('/offerings/validate', body);
  return data;
}

/** group: { type, groupNumber, maxCapacity, sessions: [{ day, startTime, endTime, room }] }. Returns the updated offering. */
export async function addGroup(offeringId, group) {
  const { data } = await api.post(`/offerings/${offeringId}/groups`, group);
  return data.offering;
}

/** Several groups at once, all or nothing: groups = [{ type, groupNumber, maxCapacity, sessions }]. Returns the updated offering. */
export async function addGroups(offeringId, groups) {
  const { data } = await api.post(`/offerings/${offeringId}/groups/bulk`, { groups });
  return data.offering;
}

// ---------------------------------------------------------------- editing (req 25)

/** Same body as addGroup. Returns the updated offering. */
export async function updateGroup(offeringId, groupId, group) {
  const { data } = await api.put(`/offerings/${offeringId}/groups/${groupId}`, group);
  return data.offering;
}

/** changes: { instructors?, eligibleGroups? } (send only what changes). Returns the updated offering. */
export async function updateOffering(offeringId, changes) {
  const { data } = await api.put(`/offerings/${offeringId}`, changes);
  return data.offering;
}

// ---------------------------------------------------------------- deleting (req 26)

/** Returns the updated offering (without that group). */
export async function deleteGroup(offeringId, groupId) {
  const { data } = await api.delete(`/offerings/${offeringId}/groups/${groupId}`);
  return data.offering;
}

export async function deleteOffering(offeringId) {
  await api.delete(`/offerings/${offeringId}`);
}

// ---------------------------------------------------------------- publishing (req 27)

/** All or nothing: if one offering is blocked, nothing changes. Returns { updated, isPublished }. */
export async function setPublished(offeringIds, isPublished) {
  const { data } = await api.patch('/offerings/publish', { offeringIds, isPublished });
  return data;
}

// ---------------------------------------------------------------- Demand Forecast

/**
 * Expected students against seats for every course of one term (the term being prepared when termId is empty).
 * An estimate. Returns { term, live, totals: { short, tight, enough }, courses: [{ code, expected, low, high, confidence, offeringId, outlook }], notOffered }.
 */
export async function fetchForecast(termId) {
  const { data } = await api.get('/offerings/forecast', { params: termId ? { term: termId } : {} });
  return data;
}

// ---------------------------------------------------------------- copying from a previous term (req 24)

/**
 * What would be copied from one term into another.
 * Returns { source, target, items: [{ _id, course, groupCounts, alreadyInTarget, seasonHint, conflicts: [message] }] }.
 */
export async function fetchCopyPreview(fromTermId, toTermId) {
  const { data } = await api.get('/offerings/copy-preview', { params: { from: fromTermId, to: toTermId } });
  return data;
}

/** Copies the chosen offerings as drafts. Returns { source, target, copied, skipped, conflicts }. */
export async function copyOfferings({ fromTermId, toTermId, offeringIds }) {
  const { data } = await api.post('/offerings/copy', { fromTermId, toTermId, offeringIds });
  return data;
}

// ---------------------------------------------------------------- groups in a draft schedule (reqs 75-78)

/** Advising drafts to work on (Advisor: own students; Coordinator: all). Returns { items, total, page, limit, term }. */
export async function fetchDrafts({ search = '', term } = {}) {
  const { data } = await api.get('/offerings/drafts', { params: { ...(search ? { search } : {}), ...(term ? { term } : {}), limit: 100 } });
  return data;
}

/** One draft: the student and every course with its chosen groups. Returns the schedule. */
export async function fetchDraft(scheduleId) {
  const { data } = await api.get(`/offerings/drafts/${scheduleId}`);
  return data.schedule;
}

/** Req 75: a course's groups for this student, with seats left, current choice and clashes. */
export async function fetchCourseGroups(scheduleId, courseId) {
  const { data } = await api.get(`/offerings/drafts/${scheduleId}/courses/${courseId}/groups`);
  return data;
}

/** Reqs 76-78: set { lectureGroup, tutorialGroup, labGroup } (an id, or null to remove). Returns the updated schedule. */
export async function setCourseGroups(scheduleId, courseId, groups) {
  const { data } = await api.put(`/offerings/drafts/${scheduleId}/courses/${courseId}/groups`, groups);
  return data.schedule;
}

/**
 * Sprint 3, Auto-arrange: up to three clash-free weeks for a draft, best first. Saves nothing. Returns { options: [{ courses: [{ courseId, code,
 * name, lecture, tutorial, lab }], score, gaps, metCount, totalCount, satisfied, missed }], rankedBy, partial, reason } (autoArrange.js reshapes it).
 */
export async function fetchAutoArrange(scheduleId) {
  const { data } = await api.get(`/offerings/drafts/${scheduleId}/auto-arrange`);
  return data;
}

/**
 * Sprint 3, Auto-arrange: set the groups of every course of the draft at once, or none (409 when a seat was just taken).
 * groups = [{ courseId, lectureGroup, tutorialGroup, labGroup }], every needed type chosen. Returns the updated schedule.
 */
export async function applyAutoArrange(scheduleId, groups) {
  const { data } = await api.post(`/offerings/drafts/${scheduleId}/auto-arrange/apply`, { courses: groups });
  return data.schedule;
}

// ---------------------------------------------------------------- slot change requests of an advising student (reqs 40-42)

/** Req 41: the whole "Schedule changes" page. Returns { schedule: { status, term, canRequest, reason } | null, groups, requests }. */
export async function fetchMySlotChanges() {
  const { data } = await api.get('/offerings/my-slot-changes');
  return data;
}

/** Req 40: ask to change one assigned group. Returns the new (pending) request. */
export async function requestSlotChange({ courseId, slotType, note }) {
  const { data } = await api.post('/offerings/my-slot-changes', { courseId, slotType, note });
  return data.request;
}

/** Req 42: withdraw a pending request. Returns the updated request. */
export async function withdrawSlotChange(requestId) {
  const { data } = await api.patch(`/offerings/my-slot-changes/${requestId}/withdraw`);
  return data.request;
}
