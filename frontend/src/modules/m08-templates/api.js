import api from '../../api/client';

/** Module 8 API calls (backend: routes/m08-templates.routes.js, mounted at /api/templates). */

// Terms + the term's published offerings (with groups, sessions, seats) for the template form (req 28)
export const fetchTemplateOptions = (params) => api.get('/templates/options', { params }).then((r) => r.data);

// { items, total, page, limit, term }
export const fetchTemplates = (params) => api.get('/templates', { params }).then((r) => r.data);

export const fetchTemplate = (id) => api.get(`/templates/${id}`).then((r) => r.data.template);

// body.takes: [{ offering, field, replacement? }] = take a tutorial/lab another study group owns; the owner gets our
// saved group of that part (exchange) or the confirmed free `replacement`.
// Both return the template with `moves`: [{ studyGroup, type, groupNumber }] (where other study groups moved).

// Req 28
export const createTemplate = (body) => api.post('/templates', body).then((r) => ({ ...r.data.template, moves: r.data.moves ?? [] }));

// Req 30: normal students with the study group they follow this term (Student groups page)
// params: search, major, semester, group ("7CS1,none"), page, limit -> { items, total, page, limit, term, groups }
export const fetchGroupStudents = (query) => api.get(`/templates/students?${query}`).then((r) => r.data);

// Req 30: assign / reassign students -> { template, assigned, skipped, moved: [{ fullName, from }] }
export const assignStudents = (id, studentIds) => api.patch(`/templates/${id}/students`, { studentIds }).then((r) => r.data);

// Req 34 (normal student): groups they could move to in a whole-schedule swap, each with its full weekly schedule
// -> { term: { name, swapDeadline }, current, groups }   (current = null when the student has no group yet)
export const fetchSwapDestinations = () => api.get('/templates/swap-destinations').then((r) => r.data);

// Req 29 (students who follow the template move with it: schedules + seats)
export const updateTemplate = (id, body) => api.put(`/templates/${id}`, body).then((r) => ({ ...r.data.template, moves: r.data.moves ?? [] }));

// Req 57 (advising student): my scheduling preferences for the current term
// -> { term: { name, advisingDeadline }, open, preferences }   (preferences = null when none submitted yet)
export const fetchMyPreferences = () => api.get('/templates/preferences/me').then((r) => r.data);

// Req 57: submit / update them (refused after the advising deadline) -> same shape as fetchMyPreferences
export const saveMyPreferences = (body) => api.put('/templates/preferences/me', body).then((r) => r.data);

// Req 58 (advisor / coordinator): an advising student's latest preferences, read-only
// -> { student: { fullName, studentId, ... }, term, open, preferences }   (preferences = null when none submitted)
export const fetchStudentPreferences = (studentId) => api.get(`/templates/preferences/${studentId}`).then((r) => r.data);

// Reqs 35-39 (normal student): whole-schedule swap requests
// -> { term: { swapDeadline, swapOpen }, items: [{ _id, status, currentGroup, desiredGroups, currentSchedule, submittedAt, ... }], hasOpenRequest }
export const fetchMySwapRequests = () => api.get('/templates/swap-requests/me').then((r) => r.data);
// Req 35: desiredGroups = template ids of eligible groups; the current group + schedule are filled in by the server
export const submitSwapRequest = (desiredGroups) => api.post('/templates/swap-requests', { desiredGroups }).then((r) => r.data.request);
// Req 39
export const withdrawSwapRequest = (id) => api.patch(`/templates/swap-requests/${id}/withdraw`).then((r) => r.data.request);

// Req 36: open swap requests that match mine both ways -> { term, items: [{ _id, fromGroup, desiredGroups, yourGroup, schedule, submittedAt }], needsOwnRequest }
// (the requester's identity is never sent)
export const fetchAvailableSwapRequests = () => api.get('/templates/swap-requests/available').then((r) => r.data);
// Req 37: accept one; both students exchange groups -> { studyGroup, previousGroup }
export const completeSwapRequest = (id) => api.post(`/templates/swap-requests/${id}/complete`).then((r) => r.data);

// ---------------------------------------------------------------- extra hours requests (reqs 83-87, 96)
// Advisor: my advising students -> { items: [{ _id, fullName, studentId, semester, major }] }
export const fetchExtraHoursStudents = () => api.get('/templates/extra-hours/students').then((r) => r.data.items);
// Req 83: limits + courses for one student -> { student, term, limits, courses, prices, hasPending }
export const fetchExtraHoursOptions = (studentId) => api.get(`/templates/extra-hours/options/${studentId}`).then((r) => r.data);
// Req 83: courses = [courseId]; hours, prices and totals are calculated by the server
export const createExtraHoursRequest = (studentId, courses) => api.post('/templates/extra-hours', { studentId, courses }).then((r) => r.data.request);
// Reqs 84-86 (coordinator: all; advisor: own) -> { items, total, page, limit, advisors, settlementOptions, settlementStatuses }
export const fetchExtraHoursRequests = (query) => api.get(`/templates/extra-hours?${query}`).then((r) => r.data);
export const fetchExtraHoursRequest = (id) => api.get(`/templates/extra-hours/${id}`).then((r) => r.data.request);
// Req 96
export const withdrawExtraHoursRequest = (id) => api.patch(`/templates/extra-hours/${id}/withdraw`).then((r) => r.data.request);
// Req 87: decision = 'approve' | 'reject'
export const decideExtraHoursRequest = (id, decision, note) => api.patch(`/templates/extra-hours/${id}/decision`, { decision, note }).then((r) => r.data.request);

// ---------------------------------------------------------------- swap chains (normal students)
// Loops of 2 to 4 students who can trade groups. Each student accepts or declines; when everybody accepts the swap runs by itself.
// -> { items: [{ key, size, members: [{ isMe, from, to, accepted }], acceptedCount, iAccepted, myFrom, myTo, schedule }], total }
export const fetchMySwapChains = () => api.get('/templates/swap-chains/mine').then((r) => r.data);
// -> { completed, acceptedCount, size, myGroup? }
export const acceptSwapChain = (key) => api.post(`/templates/swap-chains/${key}/accept`).then((r) => r.data);
export const withdrawChainAccept = (key) => api.post(`/templates/swap-chains/${key}/withdraw-accept`).then((r) => r.data);
// the chain is cancelled for everybody; every request stays open for other chains
export const declineSwapChain = (key) => api.post(`/templates/swap-chains/${key}/decline`).then((r) => r.data);
