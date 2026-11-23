import { Course, ExitExamRequest, GraduationPlan, User } from "../models/index.js";
import { ROLES } from "../constants/enums.js";
import { ApiError } from "../utils/ApiError.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import { escapeRegex, paging, toArray } from "../utils/query.js";
import { notifyGraduationPlanDecided } from "../services/notificationEvents.js";
import { BACHELOR_PROJECT, ELECTIVE_SLOT_HOURS } from "./m10-academic.controller.js";

const VISIBLE_PLAN_STATUSES = ["Submitted", "Accepted", "Rejected"];

function parseDate(value) {
  if (value === undefined || value === "") return null;
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    throw new ApiError(400, "date must be a date in YYYY-MM-DD format");
  }
  const date = new Date(`${value}T00:00:00.000Z`);
  if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== value) {
    throw new ApiError(400, "date must be a valid date");
  }
  return date;
}

/** Reqs 110-112: drafts stay private; advisors see their own plans, coordinators see all. */
export const listSubmittedGraduationPlans = asyncHandler(async (req, res) => {
  const { page, limit, skip } = paging(req.query);
  const filter = { status: { $in: VISIBLE_PLAN_STATUSES } };

  if (req.user.role === ROLES.ADVISOR) {
    filter.advisor = req.user._id;
  } else {
    const statuses = toArray(req.query.status) ?? [];
    if (statuses.some((status) => !VISIBLE_PLAN_STATUSES.includes(status))) {
      throw new ApiError(400, "Invalid graduation plan status");
    }
    if (statuses.length) filter.status = { $in: statuses };

    const advisors = toArray(req.query.advisor) ?? [];
    if (advisors.some((id) => !/^[a-f\d]{24}$/i.test(id))) {
      throw new ApiError(400, "Invalid advisor id");
    }
    if (advisors.length) filter.advisor = { $in: advisors };

    const date = parseDate(req.query.date);
    if (date) {
      filter.submittedAt = {
        $gte: date,
        $lt: new Date(date.getTime() + 24 * 60 * 60 * 1000),
      };
    }

    const search =
      typeof req.query.search === "string" ? req.query.search.trim() : "";
    if (search) {
      const regex = new RegExp(escapeRegex(search), "i");
      const [students, matchingAdvisors] = await Promise.all([
        User.find({ role: ROLES.STUDENT, "student.studentId": regex })
          .select("_id")
          .lean(),
        User.find({
          role: ROLES.ADVISOR,
          $or: [{ fullName: regex }, { email: regex }],
        })
          .select("_id")
          .lean(),
      ]);
      filter.$or = [
        { student: { $in: students.map((student) => student._id) } },
        { advisor: { $in: matchingAdvisors.map((advisor) => advisor._id) } },
      ];
    }
  }

  const [items, total] = await Promise.all([
    GraduationPlan.find(filter)
      .select("student advisor status submittedAt terms updatedAt coordinatorNotes exitExamCourse decidedBy decidedAt")
      .populate("decidedBy", "fullName")
      .populate("student", "fullName email student.studentId student.major")
      .populate("advisor", "fullName email")
      .sort({ submittedAt: -1, createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .lean(),
    GraduationPlan.countDocuments(filter),
  ]);

  res.json({ items: await withRoad(items), total, page, limit });
});

const EXIT_EXAM_STATUSES = ["Pending", "Approved", "Rejected"];

/**
 *   GET /api/academic/exit-exams?search=&status=Pending,Approved&page=&limit=
 * Reqs 108-109: the list of exit-exam requests, so the Coordinator can find the ones to decide (they are decided
 * from the student's academic page). An Advisor sees the requests they made; the Coordinator sees all.
 * search = student ID, or the Advisor's name or GUC email.  200 { items, total, page, limit }
 */
export const listExitExamRequests = asyncHandler(async (req, res) => {
  const { page, limit, skip } = paging(req.query);
  const filter = {};
  if (req.user.role === ROLES.ADVISOR) filter.advisor = req.user._id;

  const statuses = toArray(req.query.status) ?? [];
  if (statuses.some((status) => !EXIT_EXAM_STATUSES.includes(status))) {
    throw new ApiError(400, "Invalid exit-exam status");
  }
  if (statuses.length) filter.status = { $in: statuses };

  const search = typeof req.query.search === "string" ? req.query.search.trim() : "";
  if (search) {
    const regex = new RegExp(escapeRegex(search), "i");
    const [students, advisors] = await Promise.all([
      User.find({ role: ROLES.STUDENT, $or: [{ "student.studentId": regex }, { fullName: regex }] }).select("_id").lean(),
      User.find({ role: ROLES.ADVISOR, $or: [{ fullName: regex }, { email: regex }] }).select("_id").lean(),
    ]);
    filter.$or = [
      { student: { $in: students.map((s) => s._id) } },
      { advisor: { $in: advisors.map((a) => a._id) } },
      { courseCode: regex },
    ];
  }

  const [items, total] = await Promise.all([
    ExitExamRequest.find(filter)
      .populate("student", "fullName email student.studentId student.major") // major: the student card
      .populate("advisor", "fullName email")
      .populate("decidedBy", "fullName")
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .lean(),
    ExitExamRequest.countDocuments(filter),
  ]);
  res.json({ items, total, page, limit });
});

const normCode = (c) => String(c ?? "").replace(/\s+/g, "").toUpperCase();

/**
 * The plan as the Coordinator reviews it (req 113): every term with its courses' names and credit hours, and the
 * student's exit-exam requests (req 108-109), in the same shape as the student's own page (Module 2), so both show the
 * same road to graduation. Decided plans also carry who decided and when.
 */
async function withRoad(plans) {
  if (!plans.length) return plans;
  const codes = new Set(plans.flatMap((p) => (p.terms ?? []).flatMap((t) => t.plannedCourses ?? [])).map(normCode));
  const studentIds = plans.map((p) => p.student?._id).filter(Boolean);
  const [courses, exams] = await Promise.all([
    Course.find({}, "code name creditHours").lean(),
    ExitExamRequest.find({ student: { $in: studentIds } })
      .sort({ createdAt: -1 })
      .populate("advisor", "fullName")
      .populate("decidedBy", "fullName")
      .lean(),
  ]);
  const lookup = new Map(courses.filter((c) => codes.has(normCode(c.code)) || exams.some((e) => normCode(e.courseCode) === normCode(c.code))).map((c) => [normCode(c.code), c]));
  const view = (code) => {
    // plan keys that are not catalogue courses: "BACHELOR-PROJECT" and elective slots like "ELECTIVE-9-I"
    if (code === "BACHELOR-PROJECT") return { code: "Bachelor project", name: `Semester ${BACHELOR_PROJECT.semester}`, creditHours: BACHELOR_PROJECT.creditHours };
    const slot = /^ELECTIVE-(\d+)-([IVX]+)$/.exec(String(code));
    if (slot) return { code: `Elective ${slot[2]}`, name: `Semester ${slot[1]} elective`, creditHours: ELECTIVE_SLOT_HOURS };
    const c = lookup.get(normCode(code));
    return { code: c?.code ?? code, name: c?.name ?? null, creditHours: c?.creditHours ?? null };
  };
  return plans.map((p) => ({
    ...p,
    terms: (p.terms ?? []).map((t) => {
      const list = (t.plannedCourses ?? []).map(view);
      return { ...t, courses: list, hours: list.reduce((n, c) => n + (c.creditHours ?? 0), 0) };
    }),
    exitExams: exams
      .filter((e) => String(e.student) === String(p.student?._id))
      .map((e) => ({
        _id: e._id,
        course: view(e.courseCode),
        status: e.status,
        reason: e.reason || "",
        requestedBy: e.advisor?.fullName ?? null,
        requestedAt: e.createdAt,
        coordinatorNotes: e.status === "Pending" ? "" : e.coordinatorNotes || "",
        decidedBy: e.decidedBy?.fullName ?? null,
        decidedAt: e.decidedAt ?? (e.status === "Pending" ? null : e.updatedAt),
      })),
  }));
}

/** Req 111: advisor filter choices are derived only from non-draft plans. */
export const getGraduationPlanFilterOptions = asyncHandler(
  async (_req, res) => {
    const advisorIds = await GraduationPlan.distinct("advisor", {
      status: { $in: VISIBLE_PLAN_STATUSES },
    });
    const advisors = await User.find({
      _id: { $in: advisorIds },
      role: ROLES.ADVISOR,
    })
      .select("fullName email")
      .sort({ fullName: 1 })
      .lean();
    res.json({ advisors });
  },
);

/** Req 113: acceptance is final; rejection returns the plan to a private draft. */
export const decideGraduationPlan = asyncHandler(async (req, res) => {
  const { id } = req.params;
  if (!/^[a-f\d]{24}$/i.test(id)) {
    throw new ApiError(400, "Invalid graduation plan id");
  }

  const decision = req.body?.decision;
  if (!["Accepted", "Rejected"].includes(decision)) {
    throw new ApiError(400, "Decision must be Accepted or Rejected");
  }
  const note = typeof req.body?.note === "string" ? req.body.note.trim() : "";
  if (!note) throw new ApiError(400, "A response note is required");

  // Accepted: final. Rejected: the submitted plan stays in the list as a read-only "Rejected" record (with the reply,
  // who decided and when), and the Advisor gets an editable private-draft copy to correct and resubmit (reqs 106, 113).
  // The Advisor's plan pages always work on their newest plan, so they open the new draft.
  const plan = await GraduationPlan.findOneAndUpdate(
    { _id: id, status: "Submitted" },
    {
      $set: {
        status: decision,
        coordinatorNotes: note,
        decidedBy: req.user._id,
        decidedAt: new Date(),
      },
    },
    { new: true, runValidators: true },
  );
  if (!plan) throw new ApiError(404, "Submitted graduation plan not found");
  if (decision === "Rejected") {
    await GraduationPlan.create({
      student: plan.student,
      advisor: plan.advisor,
      status: "Draft",
      terms: plan.terms.map((t) => ({ season: t.season, year: t.year, plannedCourses: [...t.plannedCourses] })),
      exitExamCourse: plan.exitExamCourse,
      coordinatorNotes: note, // the plan builder shows it as the Coordinator's feedback
    });
  }

  await notifyGraduationPlanDecided(plan, req.user);
  res.json({ plan });
});
