import mongoose from "mongoose";
import { User, Course, AcademicRecord, Term, CourseOffering, ExtraHoursRequest, SETTLEMENT_STATUSES } from "../models/index.js";
import { ApiError } from "../utils/ApiError.js";
import { releaseSlot } from "../services/seats.js"; // Module 7's shared seat helper
import { syncAdvisingWorkflow } from "../services/advisingWorkflow.js"; // derives the advising workflow status (req 6)
import { asyncHandler } from "../utils/asyncHandler.js";
import { paging } from "../utils/query.js";
import {
  ROLES,
  STUDENT_TYPES,
  RESULT_SEASONS,
  SEASONS,
} from "../constants/enums.js";
import { GraduationPlan } from "../models/GraduationPlan.js";
import {
  ExitExamRequest,
  EXIT_EXAM_REASONS,
} from "../models/ExitExamRequest.js";
import { getCreditAllowance } from "../utils/advising.js";
import { MandatoryRemovalRequest } from "../models/MandatoryRemovalRequest.js";
import { StudentSchedule } from "../models/StudentSchedule.js";
import {
  notifyGraduationPlanSubmitted,
  notifyExitExamRequested,
  notifyExitExamDecided,
  notifyMandatoryRemovalRequested,
} from "../services/notificationEvents.js"; // Module 2, reqs 117 and 120 (never throw)
import {
  BACHELOR_PROJECT_SEASONS,
  checkBachelorCourseLimits,
  isHumanities,
} from "../utils/bachelorProject.js";
/**
 * MODULE 10: Academic History & Transcripts (reqs 54, 55, 56, 61).
 * Everything is derived from AcademicRecord rows (one row per course attempt). Nothing here writes to the database.
 * Only the Module 10 owner edits this file.
 */

const [WINTER, SPRING, SUMMER, FIRST_MAKEUP, SECOND_MAKEUP] = RESULT_SEASONS;

// MAJORS / COURSE_TYPES in constants/enums.js are plain arrays without named constants.
const UNDECLARED_MAJOR = "UNDECLARED";
const ELECTIVE = "elective";

// GUC scale: 0.7 best, 5.0 worst (best value of each range). Unattended counts as F.
const GRADE_POINTS = {
  "A+": 0.7,
  A: 1.0,
  "A-": 1.3,
  "B+": 1.7,
  B: 2.0,
  "B-": 2.3,
  "C+": 2.7,
  C: 3.0,
  "C-": 3.3,
  "D+": 3.7,
  D: 4.0,
  F: 5.0,
  FA: 5.0,
};
const UNATTENDED_POINTS = 5.0;

// Transcript sections of one academic year, in display order (there is no Summer makeup).
export const SECTIONS = [
  { key: "winter", label: "Winter" },
  { key: "winter_makeup", label: "Winter makeup" },
  { key: "spring", label: "Spring" },
  { key: "summer", label: "Summer" },
  { key: "spring_makeup", label: "Spring makeup" },
];
const SECTION_INDEX = Object.fromEntries(SECTIONS.map((s, i) => [s.key, i]));
const SECTION_LABEL = Object.fromEntries(SECTIONS.map((s) => [s.key, s.label]));
const REGULAR_SECTION = {
  [WINTER]: "winter",
  [SPRING]: "spring",
  [SUMMER]: "summer",
};
const MAKEUP_KIND = { [FIRST_MAKEUP]: "first", [SECOND_MAKEUP]: "second" };

// The Excel curriculum lists "Elective I" and "Elective II" in semesters 9 and 10 (2 lecture + 2 tutorial hours each).
const ELECTIVE_SLOTS = [
  { semester: 9, name: "Elective I" },
  { semester: 9, name: "Elective II" },
  { semester: 10, name: "Elective I" },
  { semester: 10, name: "Elective II" },
];
export const ELECTIVE_SLOT_HOURS = 4;
const ELECTIVE_SLOT_SEASONS = [SEASONS[0], SEASONS[1]]; // Winter, Spring (same as the elective catalogue courses)

// Sprint 1 decision: the bachelor project is defined here only (not in the catalogue) and is ALWAYS remaining.
// This may change once bachelor-project eligibility (reqs 59, 60) is built.
export const BACHELOR_PROJECT = {
  kind: "bachelor",
  semester: 8,
  courseCode: "—",
  courseName: "Bachelor project",
  creditHours: 2,
  prerequisites: [],
  prerequisitesText:
    "All semester 1–6 courses and all English courses including RPW",
  offeringSeasons: [WINTER, SPRING],
};

// ---------------------------------------------------------------- shared helpers

/**
 * The advising student the request is about, or a clear error.
 * - Advising student: only themselves, via "me" or their own _id (never another student's id).
 * - Advisor (active, checked by the route) / coordinator: any ADVISING student by _id.
 */
async function resolveStudent(req) {
  const { studentId } = req.params;

  if (req.user.role === ROLES.STUDENT) {
    if (req.user.student?.studentType !== STUDENT_TYPES.ADVISING) {
      throw new ApiError(
        403,
        "Only advising students have an academic history page",
      );
    }
    if (studentId !== "me" && studentId !== String(req.user._id)) {
      throw new ApiError(403, "You can only view your own academic history");
    }
    await req.user.populate({
      path: "student.assignedAdvisor",
      select: "fullName",
    });
    return req.user;
  }

  if (!mongoose.isValidObjectId(studentId))
    throw new ApiError(400, "Invalid student id");
  const student = await User.findOne({
    _id: studentId,
    role: ROLES.STUDENT,
    "student.studentType": STUDENT_TYPES.ADVISING,
  }).populate({ path: "student.assignedAdvisor", select: "fullName" });
  if (!student) throw new ApiError(404, "Advising student not found");
  return student;
}

/** The student fields every Module 10 response starts with. */
const studentView = (s) => {
  const advisor = s.student.assignedAdvisor;
  return {
    _id: s._id,
    fullName: s.fullName,
    email: s.email,
    studentId: s.student.studentId,
    faculty: s.student.faculty,
    major: s.student.major,
    currentSemester: s.student.currentSemester,
    gpa: s.student.gpa ?? null,
    completedHours: s.student.completedHours,
    advisor: advisor ? { _id: advisor._id, fullName: advisor.fullName } : null,
  };
};

/** "2025/2026" -> "2024/2025" */
function previousYear(academicYear) {
  const [start, end] = academicYear.split("/").map(Number);
  return `${start - 1}/${end - 1}`;
}

const isFinalFail = (r) => r.status === "failed" || r.status === "unattended";

/**
 * Gives every attempt its transcript section and a sortable position in time.
 * A makeup row sits in the makeup of the season of the student's original failed/unattended REGULAR attempt of
 * that course: first makeup -> the latest such attempt in the same academic year, second makeup -> in the year
 * before (the second makeup is one year after the first). A Summer origin goes to "Spring makeup" (it comes
 * after Summer); no origin found -> "Winter makeup". The seed produces neither case.
 */
function placeAttempts(records) {
  return records.map((r) => {
    let sectionKey = REGULAR_SECTION[r.season];
    const makeup = MAKEUP_KIND[r.season] ?? null;

    if (makeup) {
      const originYear =
        makeup === "first" ? r.academicYear : previousYear(r.academicYear);
      const origin = records
        .filter(
          (o) =>
            REGULAR_SECTION[o.season] &&
            o.courseCode === r.courseCode &&
            o.academicYear === originYear &&
            isFinalFail(o),
        )
        .sort(
          (a, b) =>
            SECTION_INDEX[REGULAR_SECTION[b.season]] -
            SECTION_INDEX[REGULAR_SECTION[a.season]],
        )[0];
      sectionKey =
        origin?.season === WINTER || !origin
          ? "winter_makeup"
          : "spring_makeup";
    }

    const order =
      Number(r.academicYear.slice(0, 4)) * 10 + SECTION_INDEX[sectionKey];
    return { ...r, sectionKey, makeup, order };
  });
}

/** "Winter 2024/2025" or, for a makeup, "Spring makeup (first) 2024/2025". */
const termLabel = (a) =>
  a.makeup
    ? `${SECTION_LABEL[a.sectionKey]} (${a.makeup}) ${a.academicYear}`
    : `${a.season} ${a.academicYear}`;

/** All attempts of a student, placed and sorted oldest first. */
export async function loadAttempts(studentId) {
  const records = await AcademicRecord.find({ student: studentId })
    .populate(
      "course",
      "code name creditHours courseType prerequisites offeringSeasons recommendedFor",
    )
    .lean();
  return placeAttempts(records).sort(
    (a, b) => a.order - b.order || a.courseCode.localeCompare(b.courseCode),
  );
}
/** Remaining courses, elective slots and the bachelor project (shared by req 54 and req 103). */
/**
 * Req 27: which terms have a PUBLISHED offering of each course (read only, one query for all the courses and terms).
 * Returns { knownTerms: ["Winter|2026/2027", ...] (every Term document), publishedBy: Map(courseCode -> Set of those keys) }.
 * A term that has no Term document is a forecast term: nothing is known about its offerings.
 */
async function publishedOfferingMap(items) {
  const codes = items.filter((i) => i.kind === "course").map((i) => i.courseCode);
  const [terms, courses] = await Promise.all([
    Term.find().select("season academicYear").lean(),
    Course.find({ code: { $in: codes } }).select("code").lean(),
  ]);
  const keyOf = new Map(terms.map((t) => [String(t._id), `${t.season}|${t.academicYear}`]));
  const codeOf = new Map(courses.map((c) => [String(c._id), c.code]));
  const offerings = await CourseOffering.find({
    isPublished: true,
    course: { $in: courses.map((c) => c._id) },
    term: { $in: terms.map((t) => t._id) },
  })
    .select("course term")
    .lean();
  const publishedBy = new Map();
  for (const o of offerings) {
    const code = codeOf.get(String(o.course));
    if (!publishedBy.has(code)) publishedBy.set(code, new Set());
    publishedBy.get(code).add(keyOf.get(String(o.term)));
  }
  return { knownTerms: [...keyOf.values()], publishedBy };
}

/** Req 103: the hours of a student's activated extra-hours requests of one term (season + academic year); 0 when no Term document exists. */
async function activatedExtraHours(studentId, season, year) {
  const term = await Term.findOne({ season, academicYear: year }).select("_id").lean();
  if (!term) return 0;
  const requests = await ExtraHoursRequest.find({
    student: studentId,
    term: term._id,
    status: { $in: ["approved", "paid"] },
    activatedAt: { $ne: null },
    settlementStatus: { $nin: [SETTLEMENT_STATUSES.CANCELLED, SETTLEMENT_STATUSES.REFUNDED] },
  })
    .select("courses")
    .lean();
  return requests.reduce((sum, r) => sum + (r.courses ?? []).reduce((h, c) => h + (c.creditHours ?? 0), 0), 0);
}

export async function loadRemaining(student, attempts) {
  const { major } = student.student;
  if (major === UNDECLARED_MAJOR) return { declared: false, items: [] };

  const passedCodes = new Set(
    attempts.filter((a) => a.status === "passed").map((a) => a.courseCode),
  );
  const currentCodes = new Set(
    attempts.filter((a) => a.status === "in_progress").map((a) => a.courseCode),
  );

  const curriculum = await Course.find({
    "recommendedFor.major": major,
    courseType: { $ne: ELECTIVE },
  }).lean();
  const items = curriculum
    .filter((c) => !passedCodes.has(c.code) && !currentCodes.has(c.code))
    .map((c) => ({
      kind: "course",
      planKey: c.code,
      semester: c.recommendedFor.find((r) => r.major === major).semester,
      courseCode: c.code,
      courseName: c.name,
      creditHours: c.creditHours,
      prerequisites: c.prerequisites,
      offeringSeasons: c.offeringSeasons,
    }));

  // Each passed or in-progress elective course fills one slot, in slot order.
  const electivesTaken = new Set(
    attempts
      .filter(
        (a) =>
          a.course?.courseType === ELECTIVE &&
          (a.status === "passed" || a.status === "in_progress"),
      )
      .map((a) => a.courseCode),
  ).size;
  for (const slot of ELECTIVE_SLOTS.slice(electivesTaken)) {
    items.push({
      kind: "elective",
      planKey: `ELECTIVE-${slot.semester}-${slot.name.replace("Elective ", "")}`,
      semester: slot.semester,
      courseCode: "—",
      courseName: `${slot.name} (semester ${slot.semester})`,
      creditHours: ELECTIVE_SLOT_HOURS,
      prerequisites: [],
      offeringSeasons: ELECTIVE_SLOT_SEASONS,
    });
  }

  items.push({ ...BACHELOR_PROJECT, planKey: "BACHELOR-PROJECT" });

  // For every real course: the terms (that have a Term document) where it has a published offering
  const { knownTerms, publishedBy } = await publishedOfferingMap(items);
  for (const item of items) if (item.kind === "course") item.publishedIn = [...(publishedBy.get(item.courseCode) ?? [])];

  const kindRank = (i) => (i.kind === "elective" ? 1 : 0);
  items.sort(
    (a, b) =>
      a.semester - b.semester ||
      kindRank(a) - kindRank(b) ||
      (a.kind === "elective"
        ? a.courseName.localeCompare(b.courseName)
        : a.courseCode.localeCompare(b.courseCode)),
  );
  return { declared: true, items, knownTerms };
}
// ---------------------------------------------------------------- GET /api/academic/:studentId/history   (req 54)

/**
 *   GET /api/academic/me/history              (advising student)
 *   GET /api/academic/<student _id>/history   (advisor, coordinator)
 * 200 { student, completed, current, remaining: { declared, items }, transcriptYears }
 * 400 invalid id · 403 not allowed · 404 not an advising student
 */
export const getHistory = asyncHandler(async (req, res) => {
  const student = await resolveStudent(req);

  const attempts = await loadAttempts(student._id);

  // Completed: one row per course, from its passing attempt. Current: in-progress rows (never under remaining).
  const completed = [];
  const passedCodes = new Set();
  for (const a of attempts) {
    if (a.status !== "passed" || passedCodes.has(a.courseCode)) continue;
    passedCodes.add(a.courseCode);
    completed.push({
      courseCode: a.courseCode,
      courseName: a.course?.name ?? a.courseCode,
      creditHours: a.creditHours,
      grade: a.grade,
      academicYear: a.academicYear,
      season: a.season,
      termLabel: termLabel(a),
    });
  }
  const inProgress = attempts.filter((a) => a.status === "in_progress");
  const current = inProgress.map((a) => ({
    courseCode: a.courseCode,
    courseName: a.course?.name ?? a.courseCode,
    creditHours: a.creditHours,
    academicYear: a.academicYear,
    season: a.season,
    termLabel: termLabel(a),
  }));
  const currentCodes = new Set(inProgress.map((a) => a.courseCode));

  const transcriptYears = [
    ...new Set(
      attempts
        .filter((a) => a.status !== "in_progress")
        .map((a) => a.academicYear),
    ),
  ]
    .sort()
    .reverse();

  const remaining = await loadRemaining(student, attempts);

  res.json({
    student: studentView(student),
    completed,
    current,
    remaining,
    transcriptYears,
  });
});

// ---------------------------------------------------------------- GET /api/academic/:studentId/transcript   (reqs 55, 56)

const YEAR_REGEX = /^\d{4}\/\d{4}$/;

/** Grade shown on the transcript: unattended courses always show "F". */
const displayGrade = (a) => (a.status === "unattended" ? "F" : a.grade);
export const gradePoints = (a) =>
  a.status === "unattended" ? UNATTENDED_POINTS : GRADE_POINTS[a.grade];

/**
 *   GET /api/academic/me/transcript?year=2024/2025
 *   GET /api/academic/<student _id>/transcript?year=2024/2025
 * Final results (passed / failed / unattended) of one academic year, in the sections
 * Winter -> Winter makeup -> Spring -> Summer -> Spring makeup (a section only appears if it has results).
 * Each section has a credit-hour weighted GPA that includes every fail in that section.
 * The frontend builds the PDF (req 56) from this same response, so a student can only export their own.
 * 200 { student, academicYear, sections: [{ key, label, gpa, creditHours, rows }] }
 * 400 missing / badly formatted year · 404 no results in that year · + the history errors
 */
export const getTranscript = asyncHandler(async (req, res) => {
  const academicYear = String(req.query.year ?? "").trim();
  if (!academicYear)
    throw new ApiError(400, "Choose an academic year, e.g. ?year=2025/2026");
  if (!YEAR_REGEX.test(academicYear))
    throw new ApiError(400, "The academic year must look like 2025/2026");

  const student = await resolveStudent(req);
  const attempts = (await loadAttempts(student._id)).filter(
    (a) => a.status !== "in_progress" && a.academicYear === academicYear,
  );
  if (attempts.length === 0)
    throw new ApiError(404, `No transcript results for ${academicYear}`);

  const sections = SECTIONS.map(({ key, label }) => {
    const inSection = attempts.filter((a) => a.sectionKey === key);
    const creditHours = inSection.reduce((sum, a) => sum + a.creditHours, 0);
    const points = inSection.reduce(
      (sum, a) => sum + gradePoints(a) * a.creditHours,
      0,
    );
    return {
      key,
      label,
      creditHours,
      gpa: creditHours ? Number((points / creditHours).toFixed(2)) : null,
      rows: inSection.map((a) => {
        const courseName = a.course?.name ?? a.courseCode;
        return {
          courseCode: a.courseCode,
          courseName,
          displayName: a.makeup
            ? `${courseName} (${a.makeup} makeup)`
            : courseName,
          creditHours: a.creditHours,
          grade: displayGrade(a),
          status: a.status,
          makeup: a.makeup,
        };
      }),
    };
  }).filter((s) => s.rows.length > 0);

  res.json({ student: studentView(student), academicYear, sections });
});
// ---------------------------------------------------------------- GET /api/academic/:studentId/mandatory-candidates   (reqs 61, 64)

/** Never-passed courses whose latest attempt is failed or unattended, each with that course's attempts (oldest first). */
function listMandatoryCandidates(attempts) {
  const byCourse = new Map();
  for (const a of attempts)
    byCourse.set(a.courseCode, [...(byCourse.get(a.courseCode) ?? []), a]);

  const candidates = [];
  for (const courseAttempts of byCourse.values()) {
    if (courseAttempts.some((a) => a.status === "passed")) continue;
    const latest = courseAttempts.at(-1);
    if (!isFinalFail(latest)) continue;
    candidates.push({
      item: {
        courseCode: latest.courseCode,
        courseName: latest.course?.name ?? latest.courseCode,
        creditHours: latest.creditHours,
        reason: latest.status === "unattended" ? "Unattended" : "Failed",
        season: latest.season,
        academicYear: latest.academicYear,
        whenLabel: termLabel(latest),
      },
      attempts: courseAttempts,
    });
  }
  return candidates;
}

/**
 *   GET /api/academic/<student _id>/mandatory-candidates     (advisor, coordinator)
 * Courses never passed whose latest attempt is failed or unattended. They are mandatory unless an approved
 * removal applies (req 64 requests; the Coordinator's approval is req 69). Each row has `removal`:
 * null, or { status, reasonType, coordinatorNotes } of the newest request for that course.
 * 200 { items: [{ courseCode, courseName, creditHours, reason, season, academicYear, whenLabel, removal }], total, page, limit }
 */
export const getMandatoryCandidates = asyncHandler(async (req, res) => {
  const student = await resolveStudent(req);
  const attempts = await loadAttempts(student._id); // oldest first

  const requests = await MandatoryRemovalRequest.find({ student: student._id })
    .sort({ createdAt: -1 })
    .lean();
  const approved = new Set(
    requests
      .filter((r) => r.status === "Approved")
      .map((r) => normCode(r.courseCode)),
  );
  const newest = new Map();
  for (const r of requests)
    if (!newest.has(normCode(r.courseCode)))
      newest.set(normCode(r.courseCode), r);

  const candidates = listMandatoryCandidates(attempts)
    .map((c) => c.item)
    .filter((c) => !approved.has(normCode(c.courseCode)))
    .map((c) => {
      const r = newest.get(normCode(c.courseCode));
      return {
        ...c,
        removal: r
          ? {
              status: r.status,
              reasonType: r.reasonType,
              coordinatorNotes: r.coordinatorNotes,
            }
          : null,
      };
    });
  candidates.sort(
    (a, b) =>
      a.academicYear.localeCompare(b.academicYear) ||
      a.courseCode.localeCompare(b.courseCode),
  );

  // Req 64: only the student's own advisor may request a removal, so the page can grey the button out for anyone else
  const assigned = student.student.assignedAdvisor;
  const canRequestRemoval =
    req.user.role === ROLES.ADVISOR && String(assigned?._id ?? assigned) === String(req.user._id);

  const { page, limit, skip } = paging(req.query, { defaultLimit: 100 });
  res.json({
    items: candidates.slice(skip, skip + limit),
    total: candidates.length,
    page,
    limit,
    canRequestRemoval,
    advisor: assigned?.fullName ? { fullName: assigned.fullName } : null,
  });
});
// ---------------------------------------------------------------- GET /api/academic/:studentId/eligibility   (req 59)

const isOnProbation = (standing) =>
  String(standing ?? "").toLowerCase() === "probation";

// From the curriculum sheet. Compared without spaces, upper-case ("AS 102" -> "AS102").
const ENGLISH_CODES = ["AS102", "SM101", "CPS402", "RPW401"];
const normCode = (c) =>
  String(c ?? "")
    .replace(/\s+/g, "")
    .toUpperCase();

function getAdvisingReasons(s, attempts) {
  const reasons = [];
  const passed = new Set(
    attempts.filter((a) => a.status === "passed").map((a) => a.courseCode),
  );

  if (isOnProbation(s.student.academicStanding))
    reasons.push("Academic probation");

  const failedPerSeason = new Map();
  for (const a of attempts.filter((a) => a.status === "failed")) {
    const key = `${a.academicYear}|${a.season}`;
    failedPerSeason.set(key, (failedPerSeason.get(key) ?? 0) + 1);
  }
  if ([...failedPerSeason.values()].some((n) => n > 2))
    reasons.push("More than two failed courses in a season");

  if (
    attempts.some((a) => a.status === "unattended" && !passed.has(a.courseCode))
  )
    reasons.push("Unattended courses");

  if (s.student.major === UNDECLARED_MAJOR) reasons.push("Undeclared major");

  if (s.student.isTransfer)
    // TODO: rename to your real transfer field
    reasons.push("Transfer from another major/university");

  return reasons;
}

/** Req 60: the bachelor-project eligibility of one student (loads the attempts itself). Used by Module 6's draft builder. */
export async function bachelorEligibilityOf(student) {
  return getBachelorEligibility(student, await loadAttempts(student._id));
}

async function getBachelorEligibility(s, attempts) {
  const { major } = s.student;
  if (major === UNDECLARED_MAJOR)
    return {
      eligible: false,
      status: "Not eligible",
      reasons: ["Major not declared"],
    };

  const passed = new Set(
    attempts
      .filter((a) => a.status === "passed")
      .map((a) => normCode(a.courseCode)),
  );
  const failed = new Set(
    attempts
      .filter((a) => a.status === "failed")
      .map((a) => normCode(a.courseCode)),
  );

  const curriculum = await Course.find({
    recommendedFor: { $elemMatch: { major, semester: { $lte: 6 } } },
    courseType: { $ne: ELECTIVE },
  }).lean();

  const missing = curriculum.filter((c) => !passed.has(normCode(c.code)));
  const missingFailed = missing.filter((c) => failed.has(normCode(c.code)));
  const missingOther = missing.filter((c) => !failed.has(normCode(c.code)));
  const missingEnglish = ENGLISH_CODES.filter((c) => !passed.has(c));

  const reasons = [];
  if (missingOther.length)
    reasons.push(
      `Semester 1-6 courses not completed: ${missingOther.map((c) => c.code).join(", ")}`,
    );
  if (missingFailed.length > 2)
    reasons.push(
      `More than two failed semester 1-6 courses: ${missingFailed.map((c) => c.code).join(", ")}`,
    );
  if (missingEnglish.length)
    reasons.push(`English courses not completed: ${missingEnglish.join(", ")}`);

  const eligible = reasons.length === 0;
  return {
    eligible,
    status: !eligible
      ? "Not eligible"
      : missingFailed.length
        ? `Eligible (${missingFailed.length} failed semester 1-6 course${missingFailed.length > 1 ? "s" : ""})`
        : "Eligible",
    reasons,
  };
}
/** The student's advising schedule for the current term (and that term), or nulls. */
async function findCurrentAdvisingSchedule(studentId, withCourses = false) {
  const term = await Term.findOne({ isCurrent: true });
  if (!term) return { term: null, schedule: null };
  let query = StudentSchedule.findOne({
    student: studentId,
    term: term._id,
    kind: "advising",
  });
  if (withCourses)
    query = query.populate(
      "entries.course",
      "code name courseType creditHours",
    );
  return { term, schedule: await query };
}

export const getAdvisingEligibility = asyncHandler(async (req, res) => {
  const student = await resolveStudent(req);
  const attempts = await loadAttempts(student._id);
  const { currentSemester, academicStanding } = student.student;
  const onProbation = isOnProbation(academicStanding);

  const reasons = getAdvisingReasons(student, attempts);
  const bachelor = await getBachelorEligibility(student, attempts);
  const { schedule } = await findCurrentAdvisingSchedule(student._id);

  res.json({
    // The four fields the page reads (names and types must not change):
    workflowStatus: student.student.workflow?.status || "Not Started", // derived status (req 6)
    advisingReason: reasons.length ? reasons.join("; ") : "None",
    creditAllowance: getCreditAllowance(currentSemester, academicStanding), // NUMBER
    bachelorEligibility: bachelor.status,

    // Extras
    advisingReasons: reasons,
    standardAllowance: getCreditAllowance(currentSemester, null),
    onProbation,
    canRequestIncrease: !onProbation,
    bachelorEligible: bachelor.eligible,
    bachelorReasons: bachelor.reasons,
    hasDraftSchedule: schedule?.status === "draft", // req 60: a project can only be added to a draft
    bachelorProjectSeason: schedule?.bachelorProject?.season ?? null,
    student: {
      ...studentView(student),
      academicStanding: academicStanding ?? null,
    },
  });
});
// ---------------------------------------------------------------- POST /api/academic/:studentId/graduation-plan   (req 103)

const TERM_SEASONS = [WINTER, SPRING, SUMMER];
const termIndex = (year, season) =>
  Number(String(year).slice(0, 4)) * 3 + TERM_SEASONS.indexOf(season);
const validYear = (y) => {
  const m = /^(\d{4})\/(\d{4})$/.exec(String(y ?? ""));
  return !!m && Number(m[2]) === Number(m[1]) + 1;
};

/** The student's latest regular term on record (in progress counts), or null. */
function getCurrentTermIndex(attempts) {
  const regular = attempts.filter((a) => TERM_SEASONS.includes(a.season));
  return regular.length
    ? Math.max(...regular.map((a) => termIndex(a.academicYear, a.season)))
    : null;
}

/** Semester number the student will be in at a later term (Winter and Spring advance it, Summer does not). */
function projectedSemester(semester, fromIdx, toIdx) {
  let s = semester;
  for (let i = fromIdx + 1; i <= toIdx; i++) if (i % 3 !== 2) s++;
  return s;
}
/**
 *   POST /api/academic/<student _id>/graduation-plan     (the student's advisor)
 * Body: { draft?: boolean, terms: [{ season, year, courses: [planKey] }] }
 * - draft: true  (req 106) saves an UNFINISHED plan: courses may stay unassigned and rule problems come back as warnings.
 * - draft: false (req 103) needs every rule to hold, otherwise 422 { message, errors }.
 * Either way the plan is saved as a PRIVATE Draft (only this advisor can see it). Saving again updates that draft.
 * 201 created / 200 updated { plan, summary, warnings }
 */
/**
 * A graduation plan is made when the student is in semester 8: the three terms left are semesters 9 and 10 and an extra
 * summer, so the plan shows that they can finish within one year (req 113). Earlier, more than three terms remain; from
 * semester 9 on the plan already exists (the running Winter cannot be planned, and after it the terms are gone).
 * Only STARTING a plan is limited: a draft that was begun in semester 8 can still be updated and submitted.
 * (Exit-exam requests are not limited by semester: they only need exactly one failed course, req 108.)
 */
export const GRADUATION_PLAN_SEMESTER = 8;

/**
 * The rules of a graduation plan (reqs 103, 107), read-only: what saveGraduationPlan checks before saving, as a plain
 * function (the assistant's advisor_graduation_check uses it too, to list what blocks a submission).
 *   bodyTerms: [{ season, year, courses: [planKey] }]   isDraft: a draft only warns about the rule violations
 * Returns { errors (always block), problems (block a full plan), unassigned, terms, assignedAt, exitExamCode }.
 * Throws 409 when the student's major is not declared.
 */
export async function graduationPlanChecks(student, bodyTerms, { isDraft = false } = {}) {
  const attempts = await loadAttempts(student._id);
  const { declared, items, knownTerms: knownTermList } = await loadRemaining(student, attempts);
  const knownTerms = new Set(knownTermList ?? []);
  if (!declared)
    throw new ApiError(
      409,
      "The student's major must be declared before a graduation plan can be created",
    );
  const byKey = new Map(items.map((i) => [normCode(i.planKey), i]));

  // One approved exit exam may replace the single failed course it covers.
  const failed = new Set(
    attempts
      .filter((a) => a.status === "failed")
      .map((a) => normCode(a.courseCode)),
  );
  const approvedExams = await ExitExamRequest.find({
    student: student._id,
    status: "Approved",
  }).lean();
  const exitExamCode =
    approvedExams
      .map((e) => e.courseCode)
      .find(
        (code) => failed.has(normCode(code)) && byKey.has(normCode(code)),
      ) ?? null;

  const satisfied = new Set(
    attempts
      .filter((a) => a.status === "passed" || a.status === "in_progress")
      .map((a) => normCode(a.courseCode)),
  );
  if (exitExamCode) satisfied.add(normCode(exitExamCode));

  const currentIdx = getCurrentTermIndex(attempts);
  const { currentSemester, academicStanding } = student.student;
  const errors = []; // always block (bad data)
  const problems = []; // rule violations: block a full plan, only warn on a draft
  const seenTerms = new Set();
  const assignedAt = new Map(); // normalised key -> term index
  const terms = [];

  for (const t of bodyTerms) {
    if (
      !TERM_SEASONS.includes(t?.season) ||
      !validYear(t?.year) ||
      !Array.isArray(t?.courses)
    ) {
      errors.push(
        "Every term needs a season (Winter, Spring or Summer), a year like 2026/2027 and a courses list.",
      );
      continue;
    }
    const label = `${t.season} ${t.year}`;
    const idx = termIndex(t.year, t.season);
    if (seenTerms.has(idx)) errors.push(`${label} appears more than once.`);
    seenTerms.add(idx);
    if (currentIdx !== null && idx <= currentIdx)
      errors.push(`${label} is not after the student's current term.`);
    if (t.courses.length === 0) errors.push(`${label} has no courses.`);

    let hours = 0;
    const planned = [];
    for (const key of t.courses) {
      const item = byKey.get(normCode(key));
      if (!item) {
        errors.push(`${key} is not one of the student's remaining courses.`);
        continue;
      }
      if (assignedAt.has(normCode(key))) {
        errors.push(`${item.planKey} is assigned more than once.`);
        continue;
      }
      assignedAt.set(normCode(key), idx);
      planned.push(item.planKey);
      hours += item.creditHours;
      if (!item.offeringSeasons.includes(t.season))
        errors.push(`${item.planKey} is not offered in ${t.season}.`);
      // Req 27: a term that has a Term document needs a PUBLISHED offering of the course (forecast terms are not checked)
      else if (knownTerms.has(`${t.season}|${t.year}`) && item.kind === "course" && !item.publishedIn.includes(`${t.season}|${t.year}`))
        problems.push(`${item.courseCode} has no published offering in ${label}.`);
    }

    const standard = getCreditAllowance(
      projectedSemester(currentSemester, currentIdx ?? idx - 1, idx),
      academicStanding,
    );
    // Req 103: standard allowance + the student's ACTIVATED extra hours of THIS term (approved / paid, activatedAt set, not
    // cancelled or refunded). Matched through the Term document of that season and year: a forecast term has none, so no extra
    // hours are assumed for it. Probation students get no extra hours.
    const isProbation = String(academicStanding ?? "").toLowerCase() === "probation";
    const extra = isProbation ? 0 : await activatedExtraHours(student._id, t.season, t.year);
    const limit = standard + extra;
    if (hours > limit)
      problems.push(
        extra > 0
          ? `${label} has ${hours} credit hours; the limit is ${limit} (${standard} + ${extra} extra).`
          : `${label} has ${hours} credit hours; the limit is ${limit}.`,
      );

    terms.push({
      season: t.season,
      year: t.year,
      plannedCourses: planned,
      idx,
    });
  }

  if (assignedAt.size === 0)
    errors.push("Assign at least one course to a term.");

  // Prerequisites must be passed (or in progress / covered by the exit exam) or sit in an EARLIER planned term.
  // In a draft, a prerequisite that is simply not planned yet is not a problem.
  for (const item of items) {
    const at = assignedAt.get(normCode(item.planKey));
    if (at === undefined) continue;
    for (const p of item.prerequisites ?? []) {
      const n = normCode(p);
      const ok =
        satisfied.has(n) || (assignedAt.has(n) && assignedAt.get(n) < at);
      const notPlannedYet = !satisfied.has(n) && !assignedAt.has(n);
      if (!ok && !(isDraft && notPlannedYet))
        problems.push(
          `${item.planKey} needs ${p} to be passed or planned in an earlier term.`,
        );
    }
  }

  // Every remaining course must be assigned (except the one covered by an approved exit exam).
  const unassigned = items.filter((item) => {
    const key = normCode(item.planKey);
    return (
      !assignedAt.has(key) && !(exitExamCode && key === normCode(exitExamCode))
    );
  });
  if (!isDraft)
    for (const item of unassigned)
      problems.push(
        `${item.planKey} (${item.courseName}) is not assigned to any term.`,
      );

  return { errors, problems, unassigned, terms, assignedAt, exitExamCode };
}

async function saveGraduationPlan(req, res, mode, { submit = false } = {}) {
  const student = await resolveStudent(req);
  if (String(student.student.assignedAdvisor?._id) !== String(req.user._id))
    throw new ApiError(
      403,
      "You can only create a graduation plan for your own advising students",
    );
  if (mode === "create" && student.student.currentSemester !== GRADUATION_PLAN_SEMESTER) {
    const n = student.student.currentSemester;
    throw new ApiError(
      409,
      n > GRADUATION_PLAN_SEMESTER
        ? `A graduation plan is made in semester ${GRADUATION_PLAN_SEMESTER}, so ${student.fullName} (semester ${n}) should already have one.`
        : `A graduation plan is made in semester ${GRADUATION_PLAN_SEMESTER}, when three terms are left. ${student.fullName} is in semester ${n}: more than three terms remain.`,
    );
  }

  const isDraft = req.body?.draft === true;
  const bodyTerms = req.body?.terms;
  if (!Array.isArray(bodyTerms) || bodyTerms.length === 0)
    throw new ApiError(
      400,
      "Send at least one term: { terms: [{ season, year, courses }] }",
    );
  let existing = null; // the draft being updated (update mode only)
  let updatingOwnDraft = false;
  if (mode === "update") {
    // Req 104: only my own plan, and only while it is still a draft.
    existing = await GraduationPlan.findOne({
      student: student._id,
      advisor: req.user._id,
    }).sort({ createdAt: -1 });
    if (!existing)
      throw new ApiError(404, "You have no graduation plan for this student");
    if (existing.status !== "Draft")
      throw new ApiError(409, "A submitted plan cannot be updated");
    updatingOwnDraft = true;
  } else {
    const inProgress = await GraduationPlan.findOne({
      student: student._id,
      status: { $in: ["Draft", "Submitted", "Accepted"] },
    });
    if (inProgress)
      throw new ApiError(
        409,
        String(inProgress.advisor) === String(req.user._id) &&
          inProgress.status === "Draft"
          ? "You already have a draft for this student. Update it instead"
          : "This student already has a graduation plan in progress",
      );
  }

  const { errors, problems, unassigned, terms, assignedAt, exitExamCode } = await graduationPlanChecks(student, bodyTerms, { isDraft });

  const blocking = isDraft ? errors : [...errors, ...problems];
  if (blocking.length)
    return res
      .status(422)
      .json({ message: "The graduation plan is not valid", errors: blocking });

  terms.sort((a, b) => a.idx - b.idx);
  const termDocs = terms.map(({ season, year, plannedCourses }) => ({
    season,
    year,
    plannedCourses,
  }));
  const exitUsed = exitExamCode && !assignedAt.has(normCode(exitExamCode));

  let plan;
  if (updatingOwnDraft) {
    existing.terms = termDocs;
    existing.exitExamCourse = exitUsed ? exitExamCode : null;
    if (submit) {
      existing.status = "Submitted"; // req 107: the plan is read-only from now on
      existing.submittedAt = new Date();
      existing.coordinatorNotes = "";
    }
    plan = await existing.save();
  } else {
    plan = await GraduationPlan.create({
      student: student._id,
      advisor: req.user._id,
      status: "Draft",
      exitExamCourse: exitUsed ? exitExamCode : null,
      terms: termDocs,
    });
  }
  if (submit) await notifyGraduationPlanSubmitted(plan, req.user); // req 120

  res.status(updatingOwnDraft ? 200 : 201).json({
    plan,
    summary: {
      terms: terms.length,
      courses: assignedAt.size,
      unassigned: unassigned.length,
      complete: unassigned.length === 0 && problems.length === 0,
      exitExamCourse: plan.exitExamCourse,
    },
    warnings: isDraft ? problems : [],
  });
}

export const createGraduationPlan = asyncHandler(async (req, res) =>
  saveGraduationPlan(req, res, "create"),
); // reqs 103, 106
export const updateGraduationPlan = asyncHandler(async (req, res) =>
  saveGraduationPlan(req, res, "update"),
); // req 104
// ---------------------------------------------------------------- GET /api/academic/:studentId/graduation-plan   (req 106: drafts are private)

/**
 * WHO MAY SEE WHICH PLANS. A Draft is visible only to the advisor who created it; coordinators, students and other
 * advisors only ever see plans that were submitted. Every query that lists or reads graduation plans
 * (including the coordinator's review pages, reqs 110-113) must include this filter.
 */
export const visiblePlanFilter = (user) =>
  user.role === ROLES.ADVISOR
    ? { $or: [{ status: { $ne: "Draft" } }, { advisor: user._id }] }
    : { status: { $ne: "Draft" } };

/**
 *   GET /api/academic/<student _id>/graduation-plan     (advisor, coordinator)
 * 200 { plan }  the newest plan this user is allowed to see, or { plan: null }.
 */
export const getGraduationPlan = asyncHandler(async (req, res) => {
  const student = await resolveStudent(req);
  const plan = await GraduationPlan.findOne({
    student: student._id,
    ...visiblePlanFilter(req.user),
  })
    .sort({ createdAt: -1 })
    .lean();
  res.json({ plan: plan ?? null });
});

// ---------------------------------------------------------------- PUT /api/academic/:studentId/bachelor-project   (req 60)

/** The student behind :studentId + the advisor-owns-the-student rule shared by PUT and DELETE bachelor-project. */
async function studentForBachelorProject(req) {
  const student = await resolveStudent(req);
  if (
    req.user.role === ROLES.ADVISOR &&
    String(student.student.assignedAdvisor?._id) !== String(req.user._id)
  )
    throw new ApiError(403, "You can only manage your own advising students");
  return student;
}

/** The student's DRAFT schedule for the current term (with its courses), or a 409 saying what is missing. */
async function draftForBachelorProject(student) {
  const { term, schedule } = await findCurrentAdvisingSchedule(student._id, true);
  if (!term) throw new ApiError(409, "No current academic term is set");
  if (!schedule)
    throw new ApiError(409, "Create this student's draft schedule first (req 62)");
  if (schedule.status !== "draft")
    throw new ApiError(409, "Only a draft schedule can be changed. Reopen it first");
  return { schedule, term };
}

/**
 *   PUT /api/academic/<student _id>/bachelor-project     (advisor of that student, coordinator)
 * No body: adds the bachelor project to the student's DRAFT schedule for the current term; its season is that term's season
 * (409 in a Summer term).
 * 200 { bachelorProject, extraHoursCourses } · 400 bad season · 403 · 409 no draft schedule · 422 { message, errors }
 * Humanities courses taken with the project are extra hours (they go through the extra-hours approval flow).
 */
export const setBachelorProject = asyncHandler(async (req, res) => {
  const student = await studentForBachelorProject(req);

  const attempts = await loadAttempts(student._id);
  const bachelor = await getBachelorEligibility(student, attempts);
  if (!bachelor.eligible)
    return res.status(422).json({
      message: "The student is not eligible for the bachelor project",
      errors: bachelor.reasons,
    });

  const { schedule, term } = await draftForBachelorProject(student);
  // the project's season is the season of the term it is added to (no separate choice); it can't be taken in Summer
  if (!BACHELOR_PROJECT_SEASONS.includes(term.season))
    throw new ApiError(409, "The bachelor project can only be taken in a Winter or Spring term.");

  const courses = schedule.entries.map((e) => e.course);
  const problems = checkBachelorCourseLimits(courses);
  if (problems.length)
    return res.status(422).json({
      message:
        "This schedule has too many courses to include the bachelor project",
      errors: problems,
    });

  schedule.bachelorProject = {
    season: term.season,
    addedBy: req.user._id,
    addedAt: new Date(),
  };
  await schedule.save();

  res.json({
    bachelorProject: schedule.bachelorProject,
    term: term.name,
    extraHoursCourses: courses.filter(isHumanities).map((c) => c.code),
  });
});

/**
 *   DELETE /api/academic/<student _id>/bachelor-project[?dryRun=1]     (advisor of that student, coordinator)
 * Takes the bachelor project out of the student's DRAFT schedule, together with its humanities courses (they are only offered because
 * of the project). Their seats are given back (Module 7's releaseSlot) and a PENDING extra-hours request that covers only those
 * courses is withdrawn. 409 (nothing changes) when a humanities course is covered by an approved or paid request.
 * dryRun=1 changes nothing and answers what a real removal would do.
 * 200 { bachelorProject: null, removedCourses: [code], withdrawnRequests: [reference] } · 403 · 409
 */
export const removeBachelorProject = asyncHandler(async (req, res) => {
  const student = await studentForBachelorProject(req);
  const { schedule } = await draftForBachelorProject(student);
  if (!schedule.bachelorProject)
    throw new ApiError(409, "This schedule has no bachelor project");

  const humaEntries = schedule.entries.filter((e) => !e.isMandatory && isHumanities(e.course));
  const humaIds = humaEntries.map((e) => String(e.course._id));
  const requests = humaIds.length
    ? await ExtraHoursRequest.find({
        student: student._id,
        $or: [{ term: schedule.term }, { term: null }],
        status: { $in: ["pending", "approved", "paid"] },
        settlementStatus: { $nin: [SETTLEMENT_STATUSES.CANCELLED, SETTLEMENT_STATUSES.REFUNDED] },
        "courses.course": { $in: humaIds },
      }).lean()
    : [];

  // an approved or paid request covers one of the courses: nothing is removed
  const settled = requests.find((r) => r.status !== "pending");
  if (settled) {
    const covered = humaEntries.find((e) => settled.courses.some((c) => String(c.course) === String(e.course._id)));
    const state = settled.status === "paid" || ["Paid", "Deferred to Next Installment"].includes(settled.settlementStatus) ? "paid" : "approved, waiting for payment";
    throw new ApiError(409, `${covered.course.code} is covered by ${settled.reference ?? "an extra-hours request"} (${state}). It can't be removed with the project.`);
  }
  // a pending request that covers only these courses is withdrawn; one that also covers other courses stays
  const toWithdraw = requests.filter((r) => r.courses.every((c) => humaIds.includes(String(c.course))));
  const result = {
    bachelorProject: null,
    removedCourses: humaEntries.map((e) => e.course.code),
    withdrawnRequests: toWithdraw.map((r) => r.reference).filter(Boolean),
  };
  if (req.query.dryRun) return res.json({ ...result, dryRun: true });

  const session = await mongoose.startSession();
  try {
    await session.withTransaction(async () => {
      for (const e of humaEntries)
        for (const field of ["lectureGroup", "tutorialGroup", "labGroup"])
          if (e[field]) await releaseSlot({ offeringId: e.offering, groupId: e[field], session });
      // only if nobody changed the draft meanwhile (the same version check as Module 6)
      const updated = await StudentSchedule.updateOne(
        { _id: schedule._id, status: "draft", version: schedule.version },
        { $pull: { entries: { course: { $in: humaIds } } }, $set: { bachelorProject: null }, $inc: { version: 1 } },
        { session },
      );
      if (updated.modifiedCount !== 1)
        throw new ApiError(409, "This draft was changed at the same moment. Reload the page and try again");
      if (toWithdraw.length)
        await ExtraHoursRequest.updateMany(
          { _id: { $in: toWithdraw.map((r) => r._id) }, status: "pending" },
          { $set: { status: "withdrawn", withdrawnAt: new Date() } },
          { session },
        );
    });
  } finally {
    await session.endSession();
  }
  await syncAdvisingWorkflow(student._id);
  res.json(result);
});

/**
 *   DELETE /api/academic/<student _id>/graduation-plan     (the advisor who created it)
 * Req 105: only my own plan, and only while it is a draft. 200 { deleted: true } · 404 · 409 once submitted.
 */
export const deleteGraduationPlan = asyncHandler(async (req, res) => {
  const student = await resolveStudent(req);
  const plan = await GraduationPlan.findOne({
    student: student._id,
    advisor: req.user._id,
  }).sort({ createdAt: -1 });
  if (!plan)
    throw new ApiError(404, "You have no graduation plan for this student");
  if (plan.status !== "Draft")
    throw new ApiError(409, "A submitted plan cannot be deleted");
  await plan.deleteOne();
  res.json({ deleted: true });
});
// ---------------------------------------------------------------- POST /api/academic/:studentId/graduation-plan/submit   (req 107)

/**
 *   POST /api/academic/<student _id>/graduation-plan/submit     (the advisor who created the draft)
 * Body (optional): { terms } = the advisor's latest choices, validated, saved and submitted together;
 * without it the saved draft is submitted. Every rule of a complete plan must hold: every remaining course assigned
 * (the single failed course with an APPROVED exit exam may stay unassigned), offering seasons, prerequisite order,
 * credit-hour limits. The plan becomes "Submitted" and read-only (reqs 104, 105 then refuse changes).
 * 200 { plan, summary } · 404 no plan · 409 already submitted · 422 { message, errors }
 */
export const submitGraduationPlan = asyncHandler(async (req, res) => {
  const student = await resolveStudent(req);
  const draft = await GraduationPlan.findOne({
    student: student._id,
    advisor: req.user._id,
  })
    .sort({ createdAt: -1 })
    .lean();
  if (!draft)
    throw new ApiError(404, "You have no graduation plan for this student");
  if (draft.status !== "Draft")
    throw new ApiError(409, "This plan has already been submitted");

  const sent = req.body?.terms;
  const terms =
    Array.isArray(sent) && sent.length
      ? sent
      : draft.terms.map((t) => ({
          season: t.season,
          year: t.year,
          courses: t.plannedCourses,
        }));
  req.body = { terms, draft: false }; // submitting always needs a complete plan
  return saveGraduationPlan(req, res, "update", { submit: true });
});

// ---------------------------------------------------------------- exit exams (reqs 108, 109)

/** Remaining courses the student has failed (and not passed since). An exit exam needs exactly one. */
async function findExitExamCandidates(student, attempts) {
  const { declared, items } = await loadRemaining(student, attempts);
  if (!declared) return [];
  const failed = new Set(
    attempts
      .filter((a) => a.status === "failed")
      .map((a) => normCode(a.courseCode)),
  );
  return items.filter(
    (i) => i.kind === "course" && failed.has(normCode(i.courseCode)),
  );
}

/**
 *   GET /api/academic/<student _id>/exit-exam     (advisor: their own request; coordinator: any)
 * 200 { request, requests, candidate, failedRemaining }. request = the newest one; requests = all of them, newest first,
 * each with courseName and decidedBy { fullName, role } (the page lists them); candidate = the one failed course an
 * exit exam could cover, or null.
 */
export const getExitExam = asyncHandler(async (req, res) => {
  const student = await resolveStudent(req);
  const filter = { student: student._id };
  if (req.user.role === ROLES.ADVISOR) filter.advisor = req.user._id;
  const requests = await ExitExamRequest.find(filter)
    .sort({ createdAt: -1 })
    .populate("decidedBy", "fullName role")
    .lean();
  const request = requests[0] ?? null;
  const names = new Map(
    (await Course.find({ code: { $in: requests.map((r) => r.courseCode) } }, "code name").lean()).map((c) => [c.code, c.name]),
  );

  const attempts = await loadAttempts(student._id);
  const candidates = await findExitExamCandidates(student, attempts);
  res.json({
    request: request ?? null,
    requests: requests.map((r) => ({ ...r, courseName: names.get(r.courseCode) ?? null })),
    candidate:
      candidates.length === 1
        ? {
            courseCode: candidates[0].courseCode,
            courseName: candidates[0].courseName,
          }
        : null,
    failedRemaining: candidates.length,
  });
});

/**
 *   POST /api/academic/<student _id>/exit-exam     (the student's advisor)
 * Req 108. Body: { courseCode, reasonType: "not_offered" | "no_valid_placement", reason }.
 * The student must have exactly one remaining failed course and it must be the one requested.
 * 201 { request } · 400 · 403 · 409 already asked · 422 { message, errors }
 */
export const createExitExamRequest = asyncHandler(async (req, res) => {
  const student = await resolveStudent(req);
  if (String(student.student.assignedAdvisor?._id) !== String(req.user._id))
    throw new ApiError(
      403,
      "You can only request an exit exam for your own advising students",
    );

  const { courseCode, reasonType } = req.body ?? {};
  const reason = String(req.body?.reason ?? "").trim();
  if (!Object.values(EXIT_EXAM_REASONS).includes(reasonType))
    throw new ApiError(
      400,
      "Choose why the course cannot be placed in a next term",
    );
  if (reason.length < 10)
    throw new ApiError(
      400,
      "Explain why the course cannot be placed in the next Winter, Spring or Summer term",
    );

  const attempts = await loadAttempts(student._id);
  const candidates = await findExitExamCandidates(student, attempts);
  if (candidates.length !== 1)
    return res.status(422).json({
      message: "An exit exam needs exactly one remaining failed course",
      errors: [
        `This student has ${candidates.length} remaining failed courses.`,
      ],
    });
  const course = candidates[0];
  if (normCode(courseCode) !== normCode(course.courseCode))
    return res.status(422).json({
      message: "That is not the student's remaining failed course",
      errors: [`The only remaining failed course is ${course.courseCode}.`],
    });

  const earlier = (
    await ExitExamRequest.find({ student: student._id }).lean()
  ).find((r) => normCode(r.courseCode) === normCode(course.courseCode));
  if (earlier)
    throw new ApiError(
      409,
      earlier.status === "Pending"
        ? "An exit-exam request for this course is already waiting for the Coordinator"
        : earlier.status === "Approved"
          ? "An exit exam is already approved for this course"
          : "The Coordinator rejected an exit exam for this course. Place it in a valid term instead",
    );

  const request = await ExitExamRequest.create({
    student: student._id,
    advisor: req.user._id,
    courseCode: course.courseCode,
    reasonType,
    reason,
  });
  await notifyExitExamRequested(request, req.user); // req 120
  res.status(201).json({ request });
});

/**
 *   PUT /api/academic/<student _id>/exit-exam/<request _id>/decision     (coordinator)
 * Req 109. Body: { decision: "Approved" | "Rejected", note } (the response note is required).
 * Approval lets the course stay unassigned in the student's graduation plan (reqs 103, 107);
 * rejection means the advisor has to place the course in a valid term.
 * 200 { request } · 400 · 404 · 409 already decided
 */
export const decideExitExamRequest = asyncHandler(async (req, res) => {
  const student = await resolveStudent(req);
  const { requestId } = req.params;
  if (!mongoose.isValidObjectId(requestId))
    throw new ApiError(400, "Invalid request id");
  const decision = req.body?.decision;
  if (!["Approved", "Rejected"].includes(decision))
    throw new ApiError(400, "Decision must be Approved or Rejected");
  const note = String(req.body?.note ?? "").trim();
  if (!note) throw new ApiError(400, "Add a response note");

  const request = await ExitExamRequest.findOne({
    _id: requestId,
    student: student._id,
  });
  if (!request) throw new ApiError(404, "Exit-exam request not found");
  if (request.status !== "Pending")
    throw new ApiError(409, "This request has already been decided");

  request.status = decision;
  request.coordinatorNotes = note;
  request.decidedBy = req.user._id;
  request.decidedAt = new Date();
  await request.save();
  await notifyExitExamDecided(request, req.user); // req 117: the student (and the advisor who asked)
  res.json({ request });
});

// ---------------------------------------------------------------- POST /api/academic/:studentId/mandatory-removal   (req 64)

const REMOVAL_REASONS = [
  "wrong_designation_makeup",
  "deferral_over_157_hours",
  "deferral_restricted_pair",
  "other",
];

/** The problem with a removal reason, or null when it holds. The restricted-pair case cannot be verified. */
export function removalReasonProblem(student, reasonType, entry, candidateCount) {
  if (reasonType === "deferral_over_157_hours") {
    const hours = student.student.completedHours ?? 0;
    return hours > 157
      ? null
      : `The student has completed ${hours} hours, not more than 157.`;
  }
  if (reasonType === "wrong_designation_makeup") {
    const rows = entry.attempts;
    const hasFirst = rows.some((a) => a.season === FIRST_MAKEUP);
    const hasSecond = rows.some((a) => a.season === SECOND_MAKEUP);
    const firstMakeup = !hasFirst && !hasSecond; // students always receive a first makeup
    const secondMakeup = hasFirst && !hasSecond && candidateCount <= 2; // only with one or two failed courses
    return firstMakeup || secondMakeup
      ? null
      : "The student is not eligible for a first or second makeup in this course.";
  }
  return null; // deferral_restricted_pair and other: nothing to verify, the Coordinator judges it
}

/**
 *   POST /api/academic/<student _id>/mandatory-removal     (the student's advisor)
 * Req 64. Body: { courseCode, reasonType, reason }. The course must be a mandatory candidate.
 * 201 { request } · 400 · 403 · 409 · 422 { message, errors }
 */
export const createMandatoryRemovalRequest = asyncHandler(async (req, res) => {
  try {
    const request = await createMandatoryRemovalRequestFor(req.user, req.params.studentId, req.body ?? {});
    res.status(201).json({ request });
  } catch (err) {
    // the two "does not apply" answers keep their shape: 422 { message, errors }
    if (err instanceof ApiError && err.statusCode === 422 && Array.isArray(err.details?.errors))
      return res.status(422).json({ message: err.message, errors: err.details.errors });
    throw err;
  }
});

/**
 * Every check of POST /:studentId/mandatory-removal (req 64), in the same order with the same messages, READ-ONLY:
 * the student's own advisor; a valid reason type; a reason of at least 10 characters; a failed or unattended course of
 * this student (422); not already approved / no pending request (409); removalReasonProblem (422); a current term.
 * The two 422s throw ApiError(422, message, { errors }). The assistant's request_mandatory_removal uses it to propose
 * and to re-check. -> { student, code, reasonType, reason, term }
 */
export async function mandatoryRemovalChecks(user, studentId, body = {}) {
  const student = await resolveStudent({ user, params: { studentId } });
  if (String(student.student.assignedAdvisor?._id) !== String(user._id))
    throw new ApiError(
      403,
      "You can only request removals for your own advising students",
    );

  const { courseCode, reasonType } = body ?? {};
  const reason = String(body?.reason ?? "").trim();
  if (!REMOVAL_REASONS.includes(reasonType))
    throw new ApiError(400, "Choose a valid reason for the removal");
  if (reasonType === "other" && reason.length < 10)
    throw new ApiError(400, "Explain why this course should be removed");
  if (reason.length < 10)
    throw new ApiError(
      400,
      "Explain the reason for the removal (at least 10 characters)",
    );

  const attempts = await loadAttempts(student._id);
  const candidates = listMandatoryCandidates(attempts);
  const entry = candidates.find(
    (c) => normCode(c.item.courseCode) === normCode(courseCode),
  );
  if (!entry)
    throw new ApiError(422, "That course is not a mandatory-course candidate", {
      errors: [
        `${courseCode} is not a failed or unattended course of this student.`,
      ],
    });
  const code = entry.item.courseCode;

  if (
    await MandatoryRemovalRequest.exists({
      student: student._id,
      courseCode: code,
      status: "Approved",
    })
  )
    throw new ApiError(
      409,
      "The removal of this course has already been approved",
    );
  if (
    await MandatoryRemovalRequest.exists({
      student: student._id,
      courseCode: code,
      status: "Pending",
    })
  )
    throw new ApiError(
      409,
      "A removal request for this course is already waiting for the Coordinator",
    );

  const problem = removalReasonProblem(
    student,
    reasonType,
    entry,
    candidates.length,
  );
  if (problem)
    throw new ApiError(422, "This reason does not apply to the student", {
      errors: [problem],
    });

  const term = await Term.findOne({ isCurrent: true });
  if (!term) throw new ApiError(409, "No current academic term is set");
  return { student, code, reasonType, reason, term };
}

/**
 * POST /:studentId/mandatory-removal as a plain function (the handler above and the assistant's confirmed
 * request_mandatory_removal action both use it): mandatoryRemovalChecks, then the Pending request and the
 * coordinators' notification (req 120). Returns the created request.
 */
export async function createMandatoryRemovalRequestFor(user, studentId, body = {}) {
  const { student, code, reasonType, reason, term } = await mandatoryRemovalChecks(user, studentId, body);

  let request;
  try {
    request = await MandatoryRemovalRequest.create({
      student: student._id,
      advisor: user._id,
      courseCode: code,
      reasonType,
      reason,
      term: term._id,
    });
  } catch (err) {
    if (err?.code === 11000)
      throw new ApiError(
        409,
        "A removal request for this course is already waiting for the Coordinator",
      );
    throw err;
  }
  await notifyMandatoryRemovalRequested(request, user); // req 120
  return request;
}
