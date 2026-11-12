import { Course, GraduationPlan, ExitExamRequest } from '../models/index.js';
import { asyncHandler } from '../utils/asyncHandler.js';

/**
 * MODULE 2, reqs 114 and 115: an Advising Student follows their graduation plan and exit-exam request.
 * The plans and requests themselves are created and decided in Modules 10 and 4; these routes only READ them, and only
 * the logged-in student's own. Only the Module 2 owner edits this file.
 */

const normCode = (c) => String(c ?? '').replace(/\s+/g, '').toUpperCase();

/** code -> { code, name, creditHours } for the given course codes ("CSEN701" and "CSEN 701" both match). */
async function courseLookup(codes) {
  const wanted = new Set(codes.map(normCode));
  if (!wanted.size) return new Map();
  const courses = await Course.find({}, 'code name creditHours').lean();
  return new Map(courses.filter((c) => wanted.has(normCode(c.code))).map((c) => [normCode(c.code), c]));
}

const courseView = (code, lookup) => {
  const c = lookup.get(normCode(code));
  return { code: c?.code ?? code, name: c?.name ?? null, creditHours: c?.creditHours ?? null };
};

// ---------------------------------------------------------------- GET /api/notifications/my-graduation-plan   (req 114)

/**
 * The student's ACCEPTED graduation plan. Drafts, submitted plans and rejected plans are never shown to the student:
 * a plan becomes visible only after the Coordinator accepts it.
 * 200 { plan: { _id, advisor, acceptedAt, coordinatorNotes, exitExamCourse, totalCourses, totalHours,
 *               terms: [{ season, year, courses: [{ code, name, creditHours }], hours }] } | null }
 */
export const getMyGraduationPlan = asyncHandler(async (req, res) => {
  const plan = await GraduationPlan.findOne({ student: req.user._id, status: 'Accepted' })
    .sort({ updatedAt: -1 })
    .populate('advisor', 'fullName email')
    .lean();
  if (!plan) return res.json({ plan: null });

  const codes = [...plan.terms.flatMap((t) => t.plannedCourses), ...(plan.exitExamCourse ? [plan.exitExamCourse] : [])];
  const lookup = await courseLookup(codes);
  const terms = plan.terms.map((t) => {
    const courses = t.plannedCourses.map((code) => courseView(code, lookup));
    return { season: t.season, year: t.year, courses, hours: courses.reduce((sum, c) => sum + (c.creditHours ?? 0), 0) };
  });

  res.json({
    plan: {
      _id: plan._id,
      advisor: plan.advisor ? { fullName: plan.advisor.fullName, email: plan.advisor.email } : null,
      submittedAt: plan.submittedAt ?? null,
      acceptedAt: plan.updatedAt,
      coordinatorNotes: plan.coordinatorNotes || '',
      exitExamCourse: plan.exitExamCourse ? courseView(plan.exitExamCourse, lookup) : null,
      terms,
      totalCourses: terms.reduce((sum, t) => sum + t.courses.length, 0),
      totalHours: terms.reduce((sum, t) => sum + t.hours, 0),
    },
  });
});

// ---------------------------------------------------------------- GET /api/notifications/my-exit-exams   (req 115)

/**
 * Every exit-exam request made for the logged-in student, newest first, with its status and the Coordinator's
 * response note.
 * 200 { items: [{ _id, course: { code, name, creditHours }, status, reason, requestedBy, requestedAt,
 *                 coordinatorNotes, decidedBy, decidedAt }], total }
 */
export const getMyExitExams = asyncHandler(async (req, res) => {
  const requests = await ExitExamRequest.find({ student: req.user._id })
    .sort({ createdAt: -1 })
    .populate('advisor', 'fullName')
    .populate('decidedBy', 'fullName')
    .lean();
  const lookup = await courseLookup(requests.map((r) => r.courseCode));

  const items = requests.map((r) => ({
    _id: r._id,
    course: courseView(r.courseCode, lookup),
    status: r.status,
    reason: r.reason || '',
    requestedBy: r.advisor?.fullName ?? null,
    requestedAt: r.createdAt,
    coordinatorNotes: r.status === 'Pending' ? '' : r.coordinatorNotes || '',
    decidedBy: r.decidedBy?.fullName ?? null,
    decidedAt: r.decidedAt ?? (r.status === 'Pending' ? null : r.updatedAt),
  }));
  res.json({ items, total: items.length });
});
