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

// Req 29 (students who follow the template move with it: schedules + seats)
export const updateTemplate = (id, body) => api.put(`/templates/${id}`, body).then((r) => ({ ...r.data.template, moves: r.data.moves ?? [] }));
