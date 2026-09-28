/**
 * Small helpers for search/filter endpoints (Modules 4, 5 and most Sprint 2 lists).
 */

/** Escape user input before putting it in a RegExp (so "C++" or "(" can't crash the query). */
export const escapeRegex = (s = '') => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * Build a Mongo $or that matches a search box against student ID, full name or email.
 * Usage: const filter = { role: 'student', ...studentSearch(req.query.search) };
 */
export function studentSearch(search) {
  if (!search || !search.trim()) return {};
  const rx = new RegExp(escapeRegex(search.trim()), 'i');
  return { $or: [{ 'student.studentId': rx }, { fullName: rx }, { email: rx }] };
}

/**
 * Paging for list endpoints. Matches the frontend's useUrlFilters contract (docs/UI_GUIDE.md):
 *   GET /api/students?search=nour&major=CS,DMET&page=2&limit=20  ->  { items, total, page, limit }
 * Usage:
 *   const { page, limit, skip } = paging(req.query);
 *   const [items, total] = await Promise.all([User.find(filter).skip(skip).limit(limit), User.countDocuments(filter)]);
 *   res.json({ items, total, page, limit });
 */
export function paging(query = {}, { defaultLimit = 20, maxLimit = 100 } = {}) {
  const page = Math.max(1, parseInt(query.page, 10) || 1);
  const limit = Math.min(maxLimit, Math.max(1, parseInt(query.limit, 10) || defaultLimit));
  return { page, limit, skip: (page - 1) * limit };
}

/** Accept "a,b" or ["a","b"] from a query string and return an array (or undefined). Filter: { major: { $in: toArray(q.major) } } */
export function toArray(value) {
  if (value === undefined || value === null || value === '') return undefined;
  return Array.isArray(value) ? value : String(value).split(',').map((v) => v.trim()).filter(Boolean);
}
