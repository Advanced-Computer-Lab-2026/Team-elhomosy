import { Course, Term, MandatoryRemovalRequest } from '../models/index.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { paging } from '../utils/query.js';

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
 *   GET /api/schedules/removal-requests?page=&limit=
 * Every request of the current term (Term.isCurrent), all statuses, newest first.
 * 200 { items, total, page, limit, term: { _id, name } | null }   (no current term -> no items, term null)
 */
export const listRemovalRequests = asyncHandler(async (req, res) => {
  const { page, limit, skip } = paging(req.query);
  const term = await Term.findOne({ isCurrent: true }, 'season academicYear').lean();
  if (!term) return res.json({ items: [], total: 0, page, limit, term: null });

  const filter = { term: term._id };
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
