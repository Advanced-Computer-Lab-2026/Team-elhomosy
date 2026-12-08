import mongoose from 'mongoose';
import { AcademicRecord, Course, CourseOffering, ExtraHoursRequest, GraduationPlan, StudentSchedule, Term, User } from '../models/index.js';
import { EXTRA_HOUR_PRICES, SETTLEMENT_STATUSES } from '../models/ExtraHoursRequest.js';
import { SETTLEMENT_OPTIONS } from '../models/FinancialRecord.js';
import { ACADEMIC_STANDING, PROBATION_GPA, ROLES, STUDENT_TYPES } from '../constants/enums.js';
import { ApiError } from '../utils/ApiError.js';
import { syncAdvisingWorkflow } from '../services/advisingWorkflow.js'; // derives the advising workflow status (req 6)
import { asyncHandler } from '../utils/asyncHandler.js';
import { escapeRegex, paging, toArray } from '../utils/query.js';
import { getCreditAllowance } from '../utils/advising.js';
import { createNotification, NOTIFICATION_TYPES } from '../utils/notify.js';
import { removeExtraHoursEntries } from '../services/extraHoursEntries.js'; // its courses leave the draft (reqs 87, 96)
import { isHumanities } from '../utils/bachelorProject.js'; // req 60: humanities taken with the bachelor project are extra hours

/**
 * MODULE 8, Sprint 2: extra-hours requests (reqs 83, 84, 85, 86, 87, 96). Mounted under /api/templates/extra-hours.
 * The Advisor asks for extra credit hours for an advising student (83) and may withdraw it before approval (96).
 * The Coordinator lists, searches and filters every request (84-86) and approves or rejects it with a note (87).
 * Approval makes the request payable for the student (Module 3, reqs 88-92); it never activates the hours itself.
 * Only the Module 8 owner edits this file.
 */

const MAX_TOTAL_HOURS = 34; // nobody goes above 34 credit hours (req 83)
const NOT_GRADUATING_EXTRA = 3; // a student not graduating within one year adds at most 3 hours (req 83)
const MAX_NOTE = 1000;
const isId = (v) => mongoose.isValidObjectId(v);
const sameId = (a, b) => String(a?._id ?? a) === String(b?._id ?? b);

// Requests that still count towards a student's extra hours this term
const ACTIVE = { status: { $in: ['pending', 'approved', 'paid'] }, settlementStatus: { $nin: [SETTLEMENT_STATUSES.CANCELLED, SETTLEMENT_STATUSES.REFUNDED] } };

// What the Coordinator decided, as one label (req 86 filter + table): a paid request was approved
const DECISION_OF = { pending: 'Pending', approved: 'Approved', paid: 'Approved', rejected: 'Rejected', withdrawn: 'Withdrawn' };
const STATUSES_OF_DECISION = { pending: ['pending'], approved: ['approved', 'paid'], rejected: ['rejected'], withdrawn: ['withdrawn'] };

async function currentTerm() {
  const term = await Term.findOne({ isCurrent: true });
  if (!term) throw new ApiError(404, 'No current term is set');
  return term;
}

/** The advising student behind :studentId, or a 404. */
async function loadAdvisingStudent(id) {
  if (!isId(id)) throw new ApiError(400, 'Invalid student id');
  const student = await User.findOne({ _id: id, role: ROLES.STUDENT, 'student.studentType': STUDENT_TYPES.ADVISING });
  if (!student) throw new ApiError(404, 'Advising student not found');
  return student;
}

/** Only the student's assigned Advisor may ask for extra hours or withdraw them (reqs 83, 96). */
function assertAssignedAdvisor(student, user) {
  if (!sameId(student.student.assignedAdvisor, user._id)) {
    throw new ApiError(403, `Only ${student.fullName}'s assigned advisor can request extra hours for them`);
  }
}

const isOnProbation = (s) => s.student.academicStanding === ACADEMIC_STANDING.PROBATION || (s.student.gpa ?? 0) >= PROBATION_GPA;
const hoursOf = (r) => (r.courses ?? []).reduce((sum, c) => sum + (c.creditHours ?? 0), 0);

/**
 * The req 83 limits for one student this term:
 *  - probation (standing "probation" or GPA 3.70 or above): no extra hours at all
 *  - standard allowance from Module 10's getCreditAllowance (34 / 30 / 28 / 24 by semester)
 *  - graduating within one year (an Accepted graduation plan, Module 10 req 113): up to 34 in total
 *  - otherwise: at most 3 above the standard allowance, and never above 34
 *  - extra hours already requested this term (pending, approved or paid) use part of that room
 * `exceptId` leaves one request out of "already requested" (when the Coordinator re-checks it, req 87).
 */
export async function limitsFor(student, term, exceptId = null) {
  const onProbation = isOnProbation(student);
  const standardAllowance = getCreditAllowance(student.student.currentSemester, student.student.academicStanding);
  const graduatingWithinYear = Boolean(await GraduationPlan.exists({ student: student._id, status: 'Accepted' }));
  const maxAllowed = onProbation ? standardAllowance : graduatingWithinYear ? MAX_TOTAL_HOURS : Math.min(MAX_TOTAL_HOURS, standardAllowance + NOT_GRADUATING_EXTRA);

  const filter = { student: student._id, $or: [{ term: term._id }, { term: null }], ...ACTIVE };
  if (exceptId) filter._id = { $ne: exceptId };
  const others = await ExtraHoursRequest.find(filter).select('courses reference status settlementStatus').sort({ createdAt: 1 }).lean();
  const alreadyRequested = others.reduce((sum, r) => sum + hoursOf(r), 0);
  // Which requests use those hours, so the page can say why fewer are left
  const usedBy = others
    .filter((r) => hoursOf(r) > 0)
    .map((r) => ({ reference: r.reference ?? null, hours: hoursOf(r), decision: DECISION_OF[r.status] ?? r.status, settlementStatus: r.settlementStatus ?? null }));
  const available = onProbation ? 0 : Math.max(0, maxAllowed - standardAllowance - alreadyRequested);

  const reason = onProbation
    ? `${student.fullName} is on probation, so extra hours are not allowed`
    : graduatingWithinYear
      ? `Graduating within one year: up to ${MAX_TOTAL_HOURS} hours in total`
      : `Not graduating within one year: at most ${NOT_GRADUATING_EXTRA} hours above the standard allowance`;
  return { onProbation, standardAllowance, graduatingWithinYear, maxAllowed, alreadyRequested, usedBy, available, reason };
}

/**
 * The student's advising schedule this term, as req 63 sees it: mandatory courses are counted first and use up the
 * allowance; the rest is what other courses add. Only a schedule still being built (Draft or Ready for Student Review)
 * can get extra hours; a processed one must be reopened first.
 */
async function draftOf(student, term) {
  const schedule = await StudentSchedule.findOne({ student: student._id, term: term._id, kind: 'advising' })
    .populate('entries.course', 'code name creditHours courseType')
    .lean();
  if (!schedule) return { exists: false, editable: false, status: null, draftHours: 0, mandatoryHours: 0, entries: [], bachelor: false };
  const entries = schedule.entries
    .filter((e) => e.course)
    .map((e) => ({
      courseId: String(e.course._id),
      code: e.course.code,
      hours: e.course.creditHours ?? 0,
      isMandatory: Boolean(e.isMandatory),
      isHuma: isHumanities(e.course),
      extraHoursRequest: e.extraHoursRequest ?? null,
    }));
  return {
    exists: true,
    _id: schedule._id,
    version: schedule.version,
    // Extra hours are requested from the advising schedule builder only, while the schedule is a DRAFT: the course is
    // added to the draft with the request (services/extraHoursEntries.js)
    editable: schedule.status === 'draft',
    status: schedule.status,
    draftHours: entries.reduce((n, x) => n + x.hours, 0),
    mandatoryHours: entries.filter((x) => x.isMandatory).reduce((n, x) => n + x.hours, 0),
    entries,
    bachelor: Boolean(schedule.bachelorProject), // req 60: the schedule has the bachelor project
  };
}

/**
 * The courses an Advisor may ask extra hours for (req 83 + req 63):
 *  - non-mandatory courses already in the draft (they come after the mandatory ones, so they are what goes beyond
 *    the allowance)
 *  - mandatory courses in the draft ONLY when the mandatory courses alone are more than the allowance
 *  - courses the student is eligible to add: a PUBLISHED offering this term, not passed, not in the draft
 * A course the student failed or did not attend before is "repeated" (EGP 1,000 / hour), otherwise "new"
 * (EGP 800 / hour). The Advisor asks for 1 up to the course's credit hours of it.
 */
async function courseOptions(student, term, draft, allowance) {
  const [offerings, records] = await Promise.all([
    CourseOffering.find({ term: term._id, isPublished: true }).populate('course', 'code name creditHours').select('course').lean(),
    AcademicRecord.find({ student: student._id }).select('course status').lean(),
  ]);
  const passed = new Set(records.filter((r) => r.status === 'passed').map((r) => String(r.course)));
  const failedBefore = new Set(records.filter((r) => r.status === 'failed' || r.status === 'unattended').map((r) => String(r.course)));
  const inDraft = new Map(draft.entries.map((x) => [x.courseId, x]));
  const mandatoryOver = draft.mandatoryHours > allowance;

  const seen = new Set();
  const out = [];
  const push = (c, extra) => {
    if (!c || !(c.creditHours > 0) || seen.has(String(c._id))) return;
    seen.add(String(c._id));
    const kind = failedBefore.has(String(c._id)) ? 'repeated' : 'new';
    out.push({ _id: c._id, code: c.code, name: c.name, creditHours: c.creditHours, kind, pricePerHour: EXTRA_HOUR_PRICES[kind], ...extra });
  };
  // Courses in the draft
  const draftCourses = await Course.find({ _id: { $in: [...inDraft.keys()] } }).select('code name creditHours').lean();
  for (const c of draftCourses) {
    const x = inDraft.get(String(c._id));
    if (x.extraHoursRequest) continue; // already covered by its own extra-hours request
    const bachelorHuma = isBachelorHuma(draft, c._id); // req 60: offered even when the draft is within the allowance
    if (!x.isMandatory || mandatoryOver || bachelorHuma) push(c, { inDraft: true, isMandatory: x.isMandatory, bachelorHuma });
  }
  // Eligible courses to add (with their published offering: the request adds them to the draft)
  for (const o of offerings) {
    if (o.course && !passed.has(String(o.course._id)) && !inDraft.has(String(o.course._id))) push(o.course, { inDraft: false, isMandatory: false, offeringId: o._id });
  }
  return out.sort((a, b) => Number(b.inDraft) - Number(a.inDraft) || a.code.localeCompare(b.code, undefined, { numeric: true }));
}

/**
 * How many extra hours a set of chosen courses really needs (req 63): the draft plus the chosen courses that are not
 * in it yet, minus what the student may already take (standard allowance + extra hours already granted or pending).
 */
const neededFor = (draft, limits, chosen) =>
  draft.draftHours + chosen.filter((c) => !c.inDraft).reduce((n, c) => n + c.creditHours, 0) - (limits.standardAllowance + limits.alreadyRequested);

/**
 * Req 60: with the bachelor project in the schedule, every humanities course of it is extra hours, whatever the credit
 * allowance says. These courses are asked for in FULL and are not held to the "3 hours above the allowance" cap (only to
 * the 34-hour total); the hours they bring count as already requested when the other courses are checked.
 */
const isBachelorHuma = (draft, courseId) => draft.bachelor && draft.entries.some((x) => x.courseId === String(courseId) && x.isHuma);

/** Splits a request's courses into the bachelor humanities and the rest, with the humanities' hours. */
function splitBachelor(draft, items, hoursOfItem) {
  const huma = items.filter((c) => isBachelorHuma(draft, c.courseId));
  const rest = items.filter((c) => !isBachelorHuma(draft, c.courseId));
  return { huma, rest, humaHours: huma.reduce((n, c) => n + hoursOfItem(c), 0) };
}

/** EH-0027 style references, continuing after the highest one in use (seeded ones included). */
async function nextReference() {
  const refs = await ExtraHoursRequest.find({ reference: /^EH-\d+$/ }).select('reference').lean();
  const max = refs.reduce((m, r) => Math.max(m, Number(r.reference.slice(3))), 0);
  return `EH-${String(max + 1).padStart(4, '0')}`;
}

const person = (u) => (u ? { _id: u._id, fullName: u.fullName, email: u.email } : null);

/** One request as the pages show it (table row + details). */
function present(r) {
  return {
    _id: r._id,
    reference: r.reference ?? null,
    student: r.student
      ? {
          _id: r.student._id,
          fullName: r.student.fullName,
          studentId: r.student.student?.studentId ?? null,
          email: r.student.email,
          major: r.student.student?.major ?? null, // the triage's student card
          currentSemester: r.student.student?.currentSemester ?? null,
        }
      : null,
    advisor: person(r.advisor),
    courses: (r.courses ?? []).map((c) => ({
      course: c.course ? { _id: c.course._id, code: c.course.code, name: c.course.name } : null,
      creditHours: c.creditHours,
      kind: c.kind,
      pricePerHour: c.pricePerHour,
      subtotal: c.subtotal,
    })),
    totalHours: hoursOf(r),
    amount: r.amount,
    checks: r.checks ?? null,
    status: r.status,
    decision: DECISION_OF[r.status] ?? r.status,
    decisionNote: r.decision?.note || '',
    decidedBy: person(r.decision?.by),
    decidedAt: r.decision?.at ?? null,
    settlementOption: r.settlementOption ?? null,
    settlementStatus: r.settlementStatus ?? null,
    submittedAt: r.createdAt,
    withdrawnAt: r.withdrawnAt ?? null,
  };
}

const populateAll = (q) =>
  q
    .populate('student', 'fullName email student.studentId student.major student.currentSemester')
    .populate('advisor', 'fullName email')
    .populate('decision.by', 'fullName email')
    .populate('courses.course', 'code name creditHours');

async function loadVisible(id, user) {
  if (!isId(id)) throw new ApiError(400, 'Invalid request id');
  const request = await populateAll(ExtraHoursRequest.findById(id)).lean();
  // An Advisor sees only the requests they sent; never reveal that someone else's exists
  if (!request || (user.role === ROLES.ADVISOR && !sameId(request.advisor, user._id))) throw new ApiError(404, 'Extra-hours request not found');
  return request;
}

// ---------------------------------------------------------------- req 83 (Advisor)

/** GET /extra-hours/students: the Advisor's own advising students, to pick who to request for. */
export const listMyAdvisingStudents = asyncHandler(async (req, res) => {
  const students = await User.find({ role: ROLES.STUDENT, 'student.studentType': STUDENT_TYPES.ADVISING, 'student.assignedAdvisor': req.user._id, isActive: true })
    .select('fullName email student.studentId student.currentSemester student.major')
    .sort({ fullName: 1 })
    .lean();
  res.json({ items: students.map((s) => ({ _id: s._id, fullName: s.fullName, studentId: s.student.studentId, semester: s.student.currentSemester, major: s.student.major })) });
});

/** GET /extra-hours/options/:studentId: the limits (req 83 rules) and the courses the Advisor can choose from. */
export const getExtraHoursOptions = asyncHandler(async (req, res) => {
  const student = await loadAdvisingStudent(req.params.studentId);
  assertAssignedAdvisor(student, req.user);
  const term = await currentTerm();
  const [limits, draft] = await Promise.all([limitsFor(student, term), draftOf(student, term)]);
  const courses = draft.editable ? await courseOptions(student, term, draft, limits.standardAllowance) : [];
  res.json({
    student: { _id: student._id, fullName: student.fullName, studentId: student.student.studentId, semester: student.student.currentSemester, gpa: student.student.gpa },
    term: { _id: term._id, name: `${term.season} ${term.academicYear}` },
    limits,
    draft: {
      exists: draft.exists,
      editable: draft.editable,
      status: draft.status,
      draftHours: draft.draftHours,
      mandatoryHours: draft.mandatoryHours,
      // What the student may take without a new request: allowance + extra hours already granted or pending
      covered: limits.standardAllowance + limits.alreadyRequested,
    },
    courses: limits.onProbation ? [] : courses,
    prices: EXTRA_HOUR_PRICES,
    hasPending: Boolean(await ExtraHoursRequest.exists({ student: student._id, status: 'pending', $or: [{ term: term._id }, { term: null }] })),
  });
});

/**
 * POST /extra-hours { studentId, courses: [{ course: courseId, hours }] } (req 83). `hours` is 1 up to the course's
 * credit hours (the Advisor specifies the courses and the requested hours); a plain course id asks for all of them.
 * Every rule is checked here, and the price of each course, the subtotals and the total are calculated here: nothing
 * about hours or money is taken from the browser. One pending request per student per term.
 * Only from the advising schedule builder, while the schedule is a DRAFT: the courses are added to (or linked in) the
 * draft with the request, in one transaction; the student sees them only once the request is settled.
 */
export const createExtraHoursRequest = asyncHandler(async (req, res) => {
  const student = await loadAdvisingStudent(req.body?.studentId);
  assertAssignedAdvisor(student, req.user);
  if (!student.isActive) throw new ApiError(400, `${student.fullName}'s account is deactivated`);
  const term = await currentTerm();

  const raw = req.body?.courses;
  if (!Array.isArray(raw) || raw.length === 0) throw new ApiError(400, 'Choose at least one course');
  const ids = raw.map((c) => String(c?.course ?? c));
  if (ids.some((id) => !isId(id))) throw new ApiError(400, 'Invalid course');
  if (new Set(ids).size !== ids.length) throw new ApiError(400, 'Each course can be chosen only once');

  const limits = await limitsFor(student, term);
  if (limits.onProbation) throw new ApiError(400, limits.reason);
  if (await ExtraHoursRequest.exists({ student: student._id, status: 'pending', $or: [{ term: term._id }, { term: null }] })) {
    throw new ApiError(409, `${student.fullName} already has a pending extra-hours request. Withdraw it or wait for the decision`);
  }

  const draft = await draftOf(student, term);
  if (!draft.exists) throw new ApiError(400, `Create ${student.fullName}'s draft schedule first: extra hours are requested from the schedule builder`);
  if (!draft.editable) {
    throw new ApiError(409, `${student.fullName}'s schedule is not a draft. Take it back to draft (or reopen it) to add a course with extra hours`);
  }

  const options = new Map((await courseOptions(student, term, draft, limits.standardAllowance)).map((c) => [String(c._id), c]));
  const notAllowed = ids.filter((id) => !options.has(id));
  if (notAllowed.length) {
    const c = await Course.findById(notAllowed[0]).select('code').lean();
    const mandatory = draft.entries.find((x) => x.courseId === notAllowed[0])?.isMandatory;
    throw new ApiError(
      400,
      mandatory
        ? `${c?.code ?? 'This course'} is mandatory: mandatory courses use the standard allowance first, so extra hours are for the other courses`
        : `${c?.code ?? 'This course'} can't be requested: it is not offered this term or the student already passed it`
    );
  }

  // Requested hours per course: from 1 up to the course's credit hours (a plain course id means all of its hours)
  const courses = raw.map((item, i) => {
    const c = options.get(ids[i]);
    const hours = item?.hours === undefined ? c.creditHours : Number(item.hours);
    if (!Number.isInteger(hours) || hours < 1 || hours > c.creditHours) {
      throw new ApiError(400, `${c.code}: choose between 1 and ${c.creditHours} hours`);
    }
    return { course: c._id, creditHours: hours, kind: c.kind, pricePerHour: c.pricePerHour, subtotal: hours * c.pricePerHour };
  });
  // Req 60: the humanities of a bachelor schedule are extra hours on their own, so they are checked apart from the rest
  const bachelor = splitBachelor(draft, courses.map((c) => ({ ...c, courseId: String(c.course) })), (c) => c.creditHours);
  for (const c of bachelor.huma) {
    const o = options.get(c.courseId);
    if (c.creditHours !== o.creditHours) throw new ApiError(400, `${o.code} is taken with the bachelor project, so all of its ${o.creditHours} hours are extra hours: ask for all ${o.creditHours}`);
  }
  if (bachelor.humaHours > 0 && limits.standardAllowance + limits.alreadyRequested + bachelor.humaHours > MAX_TOTAL_HOURS) {
    throw new ApiError(400, `The humanities courses of the bachelor project would take the student above ${MAX_TOTAL_HOURS} credit hours`);
  }
  const requestedHours = courses.reduce((s, c) => s + c.creditHours, 0);

  // Req 63: extra hours only cover what goes beyond the allowance (mandatory courses first), for the other courses
  if (bachelor.rest.length > 0) {
    const restLimits = { ...limits, alreadyRequested: limits.alreadyRequested + bachelor.humaHours }; // the humanities hours are covered already
    const restHours = requestedHours - bachelor.humaHours;
    const chosen = bachelor.rest.map((c) => options.get(c.courseId));
    const needed = neededFor(draft, restLimits, chosen);
    const adding = chosen.filter((c) => !c.inDraft);
    if (needed <= 0) {
      const left = restLimits.standardAllowance + restLimits.alreadyRequested - draft.draftHours;
      throw new ApiError(
        400,
        adding.length
          ? `${adding.map((c) => c.code).join(', ')} ${adding.length === 1 ? 'fits' : 'fit'} in the ${left} h still free in the draft: add ${adding.length === 1 ? 'it' : 'them'} to the draft directly`
          : `The draft uses ${draft.draftHours} of ${restLimits.standardAllowance + restLimits.alreadyRequested} hours, so no extra hours are needed`
      );
    }
    if (needed > limits.available) {
      throw new ApiError(400, `This needs ${needed} extra hours but only ${limits.available} ${limits.available === 1 ? 'is' : 'are'} allowed (${limits.reason.toLowerCase()})`);
    }
    if (restHours > needed) throw new ApiError(400, `Only ${needed} ${needed === 1 ? 'hour goes' : 'hours go'} beyond the allowance, so ask for at most ${needed}`);
    if (adding.length && restHours < needed) {
      throw new ApiError(400, `Adding ${adding.map((c) => c.code).join(', ')} needs ${needed} extra hours, so ask for all ${needed}`);
    }
    const mandatoryAsked = bachelor.rest.filter((c) => options.get(c.courseId).isMandatory).reduce((n, c) => n + c.creditHours, 0);
    if (mandatoryAsked > 0 && mandatoryAsked > draft.mandatoryHours - limits.standardAllowance) {
      throw new ApiError(400, `Mandatory courses go beyond the allowance by only ${draft.mandatoryHours - limits.standardAllowance} hours`);
    }
    if (restHours > limits.available) {
      throw new ApiError(
        400,
        `${restHours} hours requested but only ${limits.available} extra ${limits.available === 1 ? 'hour is' : 'hours are'} allowed (${limits.reason.toLowerCase()})`
      );
    }
  }

  const codes = new Map(courses.map((c) => [String(c.course), options.get(String(c.course)).code]));
  // One transaction: the request, then its courses in the draft (a course already in the draft gets the link, a new one
  // is added with its published offering; its groups are assigned in Assign groups like any other course, req 80).
  // The draft update is conditional on its version and status, so a concurrent edit or a Ready draft can't be overwritten.
  const session = await mongoose.startSession();
  let created;
  try {
    await session.withTransaction(async () => {
      [created] = await ExtraHoursRequest.create(
        [
          {
            student: student._id,
            advisor: req.user._id,
            term: term._id,
            reference: await nextReference(),
            requestDetails: courses.map((c) => `${c.creditHours} extra ${c.creditHours === 1 ? 'hour' : 'hours'} for ${codes.get(String(c.course))}`).join(', '),
            courses,
            amount: courses.reduce((s, c) => s + c.subtotal, 0),
            status: 'pending',
            settlementStatus: null,
            checks: {
              standardAllowance: limits.standardAllowance,
              maxAllowed: limits.maxAllowed,
              requestedHours,
              onProbation: limits.onProbation,
              graduatingWithinYear: limits.graduatingWithinYear,
            },
          },
        ],
        { session }
      );
      const schedule = await StudentSchedule.findOne({ _id: draft._id, version: draft.version, status: 'draft' }).session(session);
      if (!schedule) throw new ApiError(409, `${student.fullName}'s draft changed at the same moment. Refresh and try again`);
      for (const c of courses) {
        const opt = options.get(String(c.course));
        const entry = schedule.entries.find((e) => String(e.course) === String(c.course));
        if (entry) entry.extraHoursRequest = created._id;
        else schedule.entries.push({ offering: opt.offeringId, course: c.course, isMandatory: false, extraHoursRequest: created._id });
      }
      schedule.version += 1;
      await schedule.save({ session });
    });
  } finally {
    await session.endSession();
  }

  // Tell every Coordinator a request needs action (Module 2's type). Never undo the request if this fails.
  const coordinators = await User.find({ role: ROLES.COORDINATOR, isActive: true }).select('_id').lean();
  await Promise.allSettled(
    coordinators.map((c) =>
      createNotification({
        userId: c._id,
        type: NOTIFICATION_TYPES.EXTRA_HOURS_REQUESTED,
        title: 'Extra-hours request to review',
        message: `${req.user.fullName} asked for ${requestedHours} extra hours for ${student.fullName} (${created.reference}).`,
        link: '/extra-hours-requests',
        sender: `${req.user.fullName} (Advisor)`,
      })
    )
  );

  await syncAdvisingWorkflow(student._id);
  res.status(201).json({ request: present(await populateAll(ExtraHoursRequest.findById(created._id)).lean()) });
});

// ---------------------------------------------------------------- req 96 (Advisor)

/** PATCH /extra-hours/:id/withdraw: the Advisor who sent it withdraws a request that is still pending. */
export const withdrawExtraHoursRequest = asyncHandler(async (req, res) => {
  const request = await loadVisible(req.params.id, req.user);
  if (!sameId(request.advisor, req.user._id)) throw new ApiError(403, 'Only the advisor who sent this request can withdraw it');
  if (request.status !== 'pending') {
    throw new ApiError(409, `This request is ${DECISION_OF[request.status]?.toLowerCase() ?? request.status}, so it can't be withdrawn${request.status === 'approved' || request.status === 'paid' ? '. Approved requests use the cancellation or refund flow' : ''}`);
  }
  const updated = await ExtraHoursRequest.findOneAndUpdate({ _id: request._id, status: 'pending' }, { $set: { status: 'withdrawn', withdrawnAt: new Date() } }, { new: true });
  if (!updated) throw new ApiError(409, 'This request was decided meanwhile, so it can no longer be withdrawn');
  // its courses leave the draft (seats released, history row, advisor notified)
  await removeExtraHoursEntries(updated, { why: 'withdrawn', actor: req.user });
  await syncAdvisingWorkflow(updated.student);
  res.json({ request: present(await populateAll(ExtraHoursRequest.findById(updated._id)).lean()) });
});

// ---------------------------------------------------------------- reqs 84, 85, 86 (Coordinator) + the Advisor's own list

/**
 * GET /extra-hours?search=&advisor=&decision=&settlementOption=&settlementStatus=&page=&limit=
 * Coordinator: every request (84), search by student ID (85; the name works too), filters (86). Advisor: only the requests they sent, with the same search.
 */
export const listExtraHoursRequests = asyncHandler(async (req, res) => {
  const { page, limit, skip } = paging(req.query);
  const filter = {};
  if (req.user.role === ROLES.ADVISOR) filter.advisor = req.user._id;

  const search = String(req.query.search ?? '').trim();
  if (search) {
    // the student ID (req 85), or the name, so an Advisor can also find a student by name
    const rx = { $regex: escapeRegex(search), $options: 'i' };
    const students = await User.find({ role: ROLES.STUDENT, $or: [{ 'student.studentId': rx }, { fullName: rx }] }).select('_id').lean();
    filter.student = { $in: students.map((s) => s._id) };
  }

  const advisors = (toArray(req.query.advisor) ?? []).filter(isId);
  if (advisors.length && req.user.role !== ROLES.ADVISOR) filter.advisor = { $in: advisors };

  const decisions = (toArray(req.query.decision) ?? []).filter((d) => STATUSES_OF_DECISION[d]);
  if (decisions.length) filter.status = { $in: decisions.flatMap((d) => STATUSES_OF_DECISION[d]) };

  const options = (toArray(req.query.settlementOption) ?? []).filter((o) => Object.values(SETTLEMENT_OPTIONS).includes(o) || o === 'none');
  if (options.length) filter.settlementOption = { $in: options.map((o) => (o === 'none' ? null : o)) };

  const statuses = (toArray(req.query.settlementStatus) ?? []).filter((s) => Object.values(SETTLEMENT_STATUSES).includes(s) || s === 'none');
  if (statuses.length) filter.settlementStatus = { $in: statuses.map((s) => (s === 'none' ? null : s)) };

  const [rows, total] = await Promise.all([
    populateAll(ExtraHoursRequest.find(filter)).sort({ createdAt: -1 }).skip(skip).limit(limit).lean(),
    ExtraHoursRequest.countDocuments(filter),
  ]);

  // Filter choices for the Coordinator page: advisors who have sent requests
  let advisorChoices = [];
  if (req.user.role !== ROLES.ADVISOR) {
    const ids = await ExtraHoursRequest.distinct('advisor', { advisor: { $ne: null } });
    advisorChoices = (await User.find({ _id: { $in: ids } }).select('fullName email').sort({ fullName: 1 }).lean()).map(person);
  }

  res.json({ items: rows.map(present), total, page, limit, advisors: advisorChoices, settlementOptions: Object.values(SETTLEMENT_OPTIONS), settlementStatuses: Object.values(SETTLEMENT_STATUSES) });
});

/** GET /extra-hours/:id (req 84): one request with its eligibility checks, itemized cost, decision and settlement. */
/**
 * Req 87: the checks an approval re-runs NOW, against the student's current data (not the snapshot saved when the
 * Advisor sent the request): probation, the hour limit counting the student's other active requests, the itemized
 * cost, and whether the draft still needs these hours. decideExtraHoursRequest refuses an approval while any problem
 * is listed, and the request page shows the same result to the Coordinator before they decide (req 84).
 * Returns { at, onProbation, graduatingWithinYear, standardAllowance, maxAllowed, alreadyRequested, usedBy, available,
 *           requestedHours, costOk, draftChanged, stillNeeded, problems: [message] }.
 */
async function approvalChecks(request) {
  const student = await User.findById(request.student._id);
  const term = request.term ? await Term.findById(request.term) : await currentTerm();
  const limits = await limitsFor(student, term, request._id);
  const hours = hoursOf(request);
  // The itemized cost must still match the rules (EGP 1,000 repeated / 800 new per hour)
  const costOk =
    request.courses.every((c) => c.pricePerHour === EXTRA_HOUR_PRICES[c.kind] && c.subtotal === c.creditHours * c.pricePerHour) &&
    request.amount === request.courses.reduce((s, c) => s + c.subtotal, 0);
  // The draft may have changed since the Advisor asked: the hours must still be beyond the allowance
  // (req 60: the humanities of a bachelor schedule are extra hours whatever the allowance says, so they are left out of this)
  const draft = await draftOf(student, term);
  const inDraft = new Set(draft.entries.map((x) => x.courseId));
  const items = request.courses.map((c) => ({ courseId: String(c.course._id), inDraft: inDraft.has(String(c.course._id)), creditHours: c.course.creditHours ?? c.creditHours, asked: c.creditHours }));
  const bachelor = splitBachelor(draft, items, (c) => c.asked);
  const restHours = hours - bachelor.humaHours;
  const stillNeeded = bachelor.rest.length
    ? neededFor(draft, { ...limits, alreadyRequested: limits.alreadyRequested + bachelor.humaHours }, bachelor.rest)
    : restHours;
  const draftChanged = draft.exists && bachelor.rest.length > 0 && restHours > stillNeeded;

  const problems = [];
  if (limits.onProbation) problems.push(limits.reason);
  // most useful reason first: the hour limit, then the draft, then the cost
  if (!limits.onProbation && restHours > limits.available) {
    problems.push(`${hours} hours requested but only ${limits.available} extra hours are allowed now (${limits.reason.toLowerCase()})`);
  }
  if (!limits.onProbation && bachelor.humaHours > 0 && limits.standardAllowance + limits.alreadyRequested + bachelor.humaHours > MAX_TOTAL_HOURS) {
    problems.push(`The humanities courses of the bachelor project would take the student above ${MAX_TOTAL_HOURS} credit hours`);
  }
  if (draftChanged) problems.push(`The draft changed: only ${Math.max(0, stillNeeded)} hours are beyond the allowance now`);
  if (!costOk) problems.push("This request's itemized cost does not match the extra-hours prices");
  return {
    at: new Date(),
    onProbation: limits.onProbation,
    graduatingWithinYear: limits.graduatingWithinYear,
    standardAllowance: limits.standardAllowance,
    maxAllowed: limits.maxAllowed,
    alreadyRequested: limits.alreadyRequested,
    usedBy: limits.usedBy,
    available: limits.available,
    requestedHours: hours,
    costOk,
    draftChanged,
    stillNeeded: Math.max(0, stillNeeded),
    problems,
  };
}

export const getExtraHoursRequest = asyncHandler(async (req, res) => {
  const request = await loadVisible(req.params.id, req.user);
  // A pending request also carries the live checks the approval would run now (req 87), so the Coordinator sees a
  // problem before clicking Approve. Decided requests keep only the snapshot saved when they were sent.
  const live = request.status === 'pending' ? await approvalChecks(request).catch(() => null) : null;
  res.json({ request: { ...present(request), liveChecks: live } });
});

// ---------------------------------------------------------------- req 87 (Coordinator)

/**
 * PATCH /extra-hours/:id/decision { decision: 'approve' | 'reject', note } (req 87).
 * Only a pending request can be decided. Approval re-checks the eligibility rules and the itemized cost first, then
 * makes the request payable for the student (status 'approved', settlement 'Awaiting Payment Choice'). It does NOT
 * activate the hours: the courses are already in the draft (added with the request) but stay hidden from the student
 * until settlement (Module 3, reqs 91, 92). A rejection removes them from the schedule.
 */
export const decideExtraHoursRequest = asyncHandler(async (req, res) => {
  const decision = req.body?.decision;
  const note = String(req.body?.note ?? '').trim();
  if (decision !== 'approve' && decision !== 'reject') throw new ApiError(400, 'decision must be "approve" or "reject"');
  if (!note) throw new ApiError(400, 'Write a response note for the advisor');
  if (note.length > MAX_NOTE) throw new ApiError(400, `The note can be at most ${MAX_NOTE} characters`);

  const request = await loadVisible(req.params.id, req.user);
  if (request.status !== 'pending') throw new ApiError(409, `This request is already ${DECISION_OF[request.status]?.toLowerCase() ?? request.status}`);

  const set = { 'decision.by': req.user._id, 'decision.at': new Date(), 'decision.note': note };
  if (decision === 'approve') {
    // The same checks the request page shows live (approvalChecks): the first problem blocks the approval
    const live = await approvalChecks(request);
    if (live.problems.length) throw new ApiError(409, `${live.problems[0]}. Reject this request instead`);
    Object.assign(set, { status: 'approved', settlementStatus: SETTLEMENT_STATUSES.AWAITING_CHOICE });
  } else {
    Object.assign(set, { status: 'rejected' });
  }

  const updated = await ExtraHoursRequest.findOneAndUpdate({ _id: request._id, status: 'pending' }, { $set: set }, { new: true });
  if (!updated) throw new ApiError(409, 'This request was withdrawn or decided meanwhile. Refresh the page');
  // rejected: its courses leave the draft / ready schedule (seats released, history row, advisor notified)
  if (decision === 'reject') await removeExtraHoursEntries(updated, { why: 'rejected', actor: req.user });

  await syncAdvisingWorkflow(updated.student);
  const approved = decision === 'approve';
  const message = `${request.reference ?? 'An extra-hours request'} for ${request.student.fullName} was ${approved ? 'approved' : 'rejected'}${note ? `: ${note}` : '.'}`;
  await Promise.allSettled([
    request.advisor &&
      createNotification({ userId: request.advisor._id, type: NOTIFICATION_TYPES.EXTRA_HOURS_DECIDED, title: `Extra-hours request ${approved ? 'approved' : 'rejected'}`, message, link: '/extra-hours-requests', sender: `${req.user.fullName} (Coordinator)` }),
    createNotification({
      userId: request.student._id,
      type: NOTIFICATION_TYPES.EXTRA_HOURS_DECIDED,
      title: `Extra-hours request ${approved ? 'approved' : 'rejected'}`,
      message: approved ? `Your extra hours (${request.reference}) were approved. Choose how to pay: now or with your next installment.` : `Your extra-hours request (${request.reference}) was rejected: ${note}`,
      link: '/my-extra-hours',
      sender: `${req.user.fullName} (Coordinator)`,
    }),
  ]);

  res.json({ request: present(await populateAll(ExtraHoursRequest.findById(updated._id)).lean()) });
});
