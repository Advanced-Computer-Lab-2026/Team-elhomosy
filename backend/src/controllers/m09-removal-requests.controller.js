import mongoose from 'mongoose';
import { User, Course, Term, MandatoryRemovalRequest, AcademicRecord } from '../models/index.js';
import { ApiError } from '../utils/ApiError.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { escapeRegex, paging, toArray } from '../utils/query.js';
import { ROLES, RESULT_SEASONS } from '../constants/enums.js';

/**
 * MODULE 9: the Coordinator's review of mandatory-course removal requests (reqs 65-68; approve / reject is req 69).
 * Advisors create the requests (model MandatoryRemovalRequest, owned by Hana Sakr). The Coordinator sees every
 * request of the CURRENT term, newest first. The Advisor shown is the one who submitted the request (request.advisor).
 * Only the Module 9 owner edits this file.
 */

const STUDENT_FIELDS = 'fullName student.studentId';

// Allowed filter values come from the model itself (no raw strings, no copy of the enum).
const STATUS_VALUES = MandatoryRemovalRequest.schema.path('status').enumValues;
const REASON_TYPE_VALUES = MandatoryRemovalRequest.schema.path('reasonType').enumValues;

/** ?status=a,b -> ['a','b'] after checking every value is allowed (400 otherwise); undefined when not filtering. */
function enumFilter(value, allowed, name) {
  const values = toArray(value);
  if (!values) return undefined;
  const bad = values.filter((v) => !allowed.includes(v));
  if (bad.length) throw new ApiError(400, `Unknown ${name}: ${bad.join(', ')}`);
  return values;
}

/** Parses ?from= / ?to= (ISO timestamps from the browser, already start / end of the local day). Same as Module 5. */
function dateBound(value, name) {
  if (!value) return null;
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) throw new ApiError(400, `Invalid ${name} date`);
  return d;
}

/** The current term (or null). */
const currentTerm = () => Term.findOne({ isCurrent: true }, 'season academicYear').lean();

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
 *   GET /api/schedules/removal-requests?search=&advisor=<id>,<id>&status=Pending,Approved&reasonType=a,b&from=&to=&page=&limit=
 *   - search      student ID, course code ("csen202" finds "CSEN 202"), Advisor name or GUC email   (req 66)
 *   - advisor     ids of the Advisors who submitted the requests                                      (req 67)
 *   - status      Pending | Approved | Rejected                                                       (req 67)
 *   - reasonType  wrong_designation_makeup | deferral_over_157_hours | deferral_restricted_pair
 *   - from/to     submission date range (ISO timestamps, inclusive)                                   (req 67)
 * Values inside one filter are OR, different filters and the search are AND.
 * Every request of the current term (Term.isCurrent), newest first.
 * 200 { items, total, page, limit, term: { _id, name } | null }   (no current term -> no items, term null)
 */
export const listRemovalRequests = asyncHandler(async (req, res) => {
  const q = req.query;
  const { page, limit, skip } = paging(q);

  // Validate every filter first, so a bad link answers 400 even when no term is current.
  const advisorValues = toArray(q.advisor);
  if (advisorValues?.some((v) => !mongoose.isValidObjectId(v))) throw new ApiError(400, 'Invalid advisor filter');
  const statuses = enumFilter(q.status, STATUS_VALUES, 'status');
  const reasonTypes = enumFilter(q.reasonType, REASON_TYPE_VALUES, 'reason type');
  const from = dateBound(q.from, 'from');
  const to = dateBound(q.to, 'to');

  const term = await currentTerm();
  if (!term) return res.json({ items: [], total: 0, page, limit, term: null });

  const and = [{ term: term._id }];
  const search = await searchCondition(q.search);
  if (search) and.push(search);
  if (advisorValues) and.push({ advisor: { $in: advisorValues.map((v) => new mongoose.Types.ObjectId(v)) } });
  if (statuses) and.push({ status: { $in: statuses } });
  if (reasonTypes) and.push({ reasonType: { $in: reasonTypes } });
  if (from || to) and.push({ createdAt: { ...(from && { $gte: from }), ...(to && { $lte: to }) } });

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

// ---------------------------------------------------------------- GET /api/schedules/removal-requests/filter-options   (req 67)

/**
 * Options for the Advisor filter chip: the Advisors who submitted a request in the current term, by name.
 * 200 { advisors: [{ _id, fullName }] }
 */
export const removalRequestFilterOptions = asyncHandler(async (_req, res) => {
  const term = await currentTerm();
  if (!term) return res.json({ advisors: [] });
  const ids = await MandatoryRemovalRequest.distinct('advisor', { term: term._id });
  const advisors = await User.find({ _id: { $in: ids } }, 'fullName').sort({ fullName: 1 }).lean();
  res.json({ advisors: advisors.map((a) => ({ _id: a._id, fullName: a.fullName })) });
});

// ---------------------------------------------------------------- "Why it's mandatory" (req 68)
//
// A compact copy of Module 10's rule (req 61, getMandatoryCandidates in controllers/m10-academic.controller.js):
// a course is a mandatory candidate when it was never passed and its latest attempt is failed or unattended.
// Attempts are ordered like Module 10's placeAttempts: a makeup sits in the makeup section of the season of its
// original failed REGULAR attempt (first makeup -> same academic year, second makeup -> the year before; Summer
// origin -> Spring makeup; no origin -> Winter makeup). Labels match Module 10's termLabel.
// Only this course's rows are needed, because the origin search only looks at the same course.
// Keep in sync with Module 10 if its rule changes. Module 10's file is not edited.

const [WINTER, SPRING, SUMMER, FIRST_MAKEUP, SECOND_MAKEUP] = RESULT_SEASONS;
const SECTIONS = ['winter', 'winter_makeup', 'spring', 'summer', 'spring_makeup']; // order inside one academic year
const SECTION_LABEL = { winter: 'Winter', winter_makeup: 'Winter makeup', spring: 'Spring', summer: 'Summer', spring_makeup: 'Spring makeup' };
const REGULAR_SECTION = { [WINTER]: 'winter', [SPRING]: 'spring', [SUMMER]: 'summer' };
const MAKEUP_KIND = { [FIRST_MAKEUP]: 'first', [SECOND_MAKEUP]: 'second' };
const isFinalFail = (r) => r.status === 'failed' || r.status === 'unattended';

/** "2025/2026" -> "2024/2025" */
function previousYear(academicYear) {
  const [start, end] = academicYear.split('/').map(Number);
  return `${start - 1}/${end - 1}`;
}

/** This course's attempts, oldest first, each with its Module 10 label ("Spring makeup (first) 2025/2026"). */
function orderAttempts(records) {
  return records
    .map((r) => {
      let section = REGULAR_SECTION[r.season];
      const makeup = MAKEUP_KIND[r.season] ?? null;
      if (makeup) {
        const originYear = makeup === 'first' ? r.academicYear : previousYear(r.academicYear);
        const origin = records
          .filter((o) => REGULAR_SECTION[o.season] && o.academicYear === originYear && isFinalFail(o))
          .sort((a, b) => SECTIONS.indexOf(REGULAR_SECTION[b.season]) - SECTIONS.indexOf(REGULAR_SECTION[a.season]))[0];
        section = origin?.season === WINTER || !origin ? 'winter_makeup' : 'spring_makeup';
      }
      const label = makeup ? `${SECTION_LABEL[section]} (${makeup}) ${r.academicYear}` : `${r.season} ${r.academicYear}`;
      return { ...r, label, order: Number(r.academicYear.slice(0, 4)) * 10 + SECTIONS.indexOf(section) };
    })
    .sort((a, b) => a.order - b.order);
}

/**
 * { isCandidate, result: 'failed' | 'unattended' | null, whenLabel, attempts, explanation }
 * explanation is the sentence the details page shows.
 */
async function mandatoryStatus(studentId, courseCode) {
  const records = await AcademicRecord.find({ student: studentId, courseCode }, 'academicYear season status').lean();
  const attempts = orderAttempts(records);
  const base = { isCandidate: false, result: null, whenLabel: null, attempts: attempts.length };
  if (!attempts.length) return { ...base, explanation: "No attempt of this course is on the student's academic record." };

  const passed = attempts.find((a) => a.status === 'passed');
  if (passed) return { ...base, whenLabel: passed.label, explanation: `Passed in ${passed.label}, so it is no longer mandatory.` };

  const latest = attempts.at(-1);
  if (!isFinalFail(latest)) {
    return { ...base, whenLabel: latest.label, explanation: `Currently in progress (${latest.label}), so it is not a mandatory candidate.` };
  }
  const result = latest.status; // 'failed' | 'unattended'
  return {
    isCandidate: true,
    result,
    whenLabel: latest.label,
    attempts: attempts.length,
    explanation: `${result === 'unattended' ? 'Unattended' : 'Failed'} – ${latest.label}. Failed and unattended courses are mandatory unless an approved removal applies.`,
  };
}

// ---------------------------------------------------------------- GET /api/schedules/removal-requests/:id   (req 68)

/**
 * One request's details (any term). 400 invalid id, 404 not found.
 * 200 { request: { _id, status, reasonType, reason, createdAt, reviewedAt, coordinatorNotes, term, student, course,
 *                  advisor, reviewedBy, mandatory } }
 */
export const getRemovalRequest = asyncHandler(async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) throw new ApiError(400, 'Invalid request id');
  const r = await MandatoryRemovalRequest.findById(req.params.id)
    .populate('student', 'fullName email student.studentId student.major student.currentSemester student.completedHours')
    .populate('advisor', 'fullName email')
    .populate('reviewedBy', 'fullName role')
    .populate('term', 'season academicYear')
    .lean();
  if (!r) throw new ApiError(404, 'Removal request not found');

  const [course, mandatory] = await Promise.all([
    Course.findOne({ code: r.courseCode }, 'code name creditHours').lean(),
    r.student ? mandatoryStatus(r.student._id, r.courseCode) : null,
  ]);
  const s = r.student;
  res.json({
    request: {
      _id: r._id,
      status: r.status,
      reasonType: r.reasonType,
      reason: r.reason,
      createdAt: r.createdAt,
      reviewedAt: r.reviewedAt,
      coordinatorNotes: r.coordinatorNotes ?? '',
      term: termView(r.term),
      student: s
        ? {
            _id: s._id,
            fullName: s.fullName,
            email: s.email,
            studentId: s.student?.studentId,
            major: s.student?.major,
            currentSemester: s.student?.currentSemester,
            completedHours: s.student?.completedHours,
          }
        : null,
      course: { code: r.courseCode, name: course?.name ?? null, creditHours: course?.creditHours ?? null },
      advisor: r.advisor ? { _id: r.advisor._id, fullName: r.advisor.fullName, email: r.advisor.email } : null,
      reviewedBy: r.reviewedBy ? { _id: r.reviewedBy._id, fullName: r.reviewedBy.fullName, role: r.reviewedBy.role } : null,
      mandatory,
    },
  });
});
