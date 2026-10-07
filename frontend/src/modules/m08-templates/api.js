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
