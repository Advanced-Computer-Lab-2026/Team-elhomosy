import { GraduationPlan, User } from "../models/index.js";
import { ROLES } from "../constants/enums.js";
import { ApiError } from "../utils/ApiError.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import { escapeRegex, paging, toArray } from "../utils/query.js";
import { notifyGraduationPlanDecided } from "../services/notificationEvents.js";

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
      .select("student advisor status submittedAt terms updatedAt")
      .populate("student", "fullName email student.studentId student.major")
      .populate("advisor", "fullName email")
      .sort({ submittedAt: -1, createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .lean(),
    GraduationPlan.countDocuments(filter),
  ]);

  res.json({ items, total, page, limit });
});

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

  const plan = await GraduationPlan.findOneAndUpdate(
    { _id: id, status: "Submitted" },
    {
      $set: {
        status: decision === "Accepted" ? "Accepted" : "Draft",
        coordinatorNotes: note,
      },
    },
    { new: true, runValidators: true },
  );
  if (!plan) throw new ApiError(404, "Submitted graduation plan not found");

  await notifyGraduationPlanDecided(plan, req.user);
  res.json({ plan });
});
