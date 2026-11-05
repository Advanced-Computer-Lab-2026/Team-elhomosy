import { User, Course, Term, MandatoryRemovalRequest } from '../models/index.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { escapeRegex, paging } from '../utils/query.js';
import { ROLES } from '../constants/enums.js';

/**
 * MODULE 9: the Coordinator's review of mandatory-course removal requests (reqs 65-68; approve / reject is req 69).
 * Advisors create the requests (model MandatoryRemovalRequest, owned by Hana Sakr). The Coordinator sees every
 * request of the CURRENT term, newest first. The Advisor shown is the one who submitted the request (request.advisor).
 * Only the Module 9 owner edits this file.
 */

const STUDENT_FIELDS = 'fullName student.studentId';

/** "Winter 2026/2027" (the Term virtual `name` is not available on .lean() documents). */
const termView = (t) => (t ? { _id: t._id, name: `${t.season} ${t.academicYear}` } : null);

/** Catalogue courses for the given codes, as a Map code -> course. */
async function coursesByCode(codes) {
  const courses = await Course.find({ code: { $in: [...new Set(codes)] } }, 'code name creditHours').lean();
  return new Map(courses.map((c) => [c.code, c]));
}

/**
 * "CSEN202" or "csen 202" -> matches "CSEN 202" (spaces in course codes are optional when searching).
 * Same idea as Module 5's slot-change search; each character is escaped on its own, so "(" or "c++" can't break it.
 */
const codeRegex = (text) =>
  new RegExp(
    text
      .replace(/\s+/g, '')
      .split('')
      .map(escapeRegex)
      .join('\\s*'),
    'i'
  );

/**
 * Req 66: one search box over student ID, course code, Advisor name and Advisor GUC email
 * (case-insensitive, partial). Returns a Mongo condition, or null when the box is empty.
 */
async function searchCondition(rawSearch) {
  const search = String(rawSearch ?? '').trim();
  if (!search) return null;
  const rx = new RegExp(escapeRegex(search), 'i');
  const [studentIds, advisorIds] = await Promise.all([
    User.distinct('_id', { role: ROLES.STUDENT, 'student.studentId': rx }),
    User.distinct('_id', { role: ROLES.ADVISOR, $or: [{ fullName: rx }, { email: rx }] }),
  ]);
  return {
    $or: [{ student: { $in: studentIds } }, { courseCode: codeRegex(search) }, { advisor: { $in: advisorIds } }],
  };
}

/** One row of the list. */
function listItem(r, courses) {
  const course = courses.get(r.courseCode);
  return {
    _id: r._id,
    status: r.status,
    reasonType: r.reasonType,
    createdAt: r.createdAt,
    student: r.student ? { _id: r.student._id, fullName: r.student.fullName, studentId: r.student.student?.studentId } : null,
    course: { code: r.courseCode, name: course?.name ?? null },
    advisor: r.advisor ? { _id: r.advisor._id, fullName: r.advisor.fullName, email: r.advisor.email } : null,
  };
}

// ---------------------------------------------------------------- GET /api/schedules/removal-requests   (req 65)

/**
 *   GET /api/schedules/removal-requests?search=&page=&limit=
 *   - search   student ID, course code ("csen202" finds "CSEN 202"), Advisor name or GUC email   (req 66)
 * Every request of the current term (Term.isCurrent), all statuses, newest first.
 * 200 { items, total, page, limit, term: { _id, name } | null }   (no current term -> no items, term null)
 */
export const listRemovalRequests = asyncHandler(async (req, res) => {
  const q = req.query;
  const { page, limit, skip } = paging(q);
  const term = await Term.findOne({ isCurrent: true }, 'season academicYear').lean();
  if (!term) return res.json({ items: [], total: 0, page, limit, term: null });

  const and = [{ term: term._id }];
  const search = await searchCondition(q.search);
  if (search) and.push(search);

  const filter = { $and: and };
  const [rows, total] = await Promise.all([
    MandatoryRemovalRequest.find(filter)
      .sort({ createdAt: -1, _id: -1 })
      .skip(skip)
      .limit(limit)
      .populate('student', STUDENT_FIELDS)
      .populate('advisor', 'fullName email')
      .lean(),
    MandatoryRemovalRequest.countDocuments(filter),
  ]);
  const courses = await coursesByCode(rows.map((r) => r.courseCode));
  res.json({ items: rows.map((r) => listItem(r, courses)), total, page, limit, term: termView(term) });
});
