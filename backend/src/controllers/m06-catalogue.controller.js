import {
  Term,
  Course,
  CourseOffering,
  AcademicRecord,
  ScheduleTemplate,
  StudentSchedule,
  User,
  SchedulingPreference,
  MandatoryRemovalRequest,
  ExtraHoursRequest,
  SETTLEMENT_STATUSES,
} from '../models/index.js';
import { ROLES, STUDENT_TYPES } from '../constants/enums.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { ApiError } from '../utils/ApiError.js';
import { findCurrentTerm, deadlineStatus } from '../services/termDeadlines.js';
import { getCreditAllowance } from '../utils/advising.js';
import { DRAFT_STEPS, draftBlockingStep, mandatoryCandidates, validateSchedule, bachelorCounting } from '../services/m09-schedule-rules.js'; // shared rules (Module 10's req 61, Module 9's req 79)
import mongoose from 'mongoose';
import { releaseSlot } from '../services/seats.js'; // Module 7's shared seat helper
import { checkBachelorCourseLimits } from '../utils/bachelorProject.js'; // Module 10's req 60 rule
import { bachelorEligibilityOf } from './m10-academic.controller.js'; // req 60: is the student eligible for the project

const TERM_FIELDS = [
  'academicYear',
  'season',
  'termStart',
  'termEnd',
  'teachingStart',
  'teachingEnd',
  'advisingDeadline',
  'swapDeadline',
  'isCurrent',
];

/** Pick only the allowed fields that were actually sent. */
function pickTermFields(body) {
  const data = {};
  for (const field of TERM_FIELDS) {
    if (body[field] !== undefined) data[field] = body[field];
  }
  return data;
}

/** Only one term may be "current": when one is saved as current, unset all the others. */
async function keepSingleCurrentTerm(term) {
  if (term.isCurrent) {
    await Term.updateMany({ _id: { $ne: term._id }, isCurrent: true }, { isCurrent: false });
  }
}

// ---------------------------------------------------------------- Terms (reqs 16, 17)

// GET /api/catalogue/terms
export const listTerms = asyncHandler(async (_req, res) => {
  const items = await Term.find().sort({ termStart: -1 });
  res.json({ items, total: items.length, page: 1, limit: items.length });
});

export const getCurrentTermInfo = asyncHandler(async (_req, res) => {
  const term = await findCurrentTerm();
  if (!term) throw new ApiError(404, 'No current term is set');
  res.json({ term, ...deadlineStatus(term) });
});


// POST /api/catalogue/terms  (req 16)
export const createTerm = asyncHandler(async (req, res) => {
  const term = await Term.create(pickTermFields(req.body));
  await keepSingleCurrentTerm(term);
  res.status(201).json({ term });
});

// PUT /api/catalogue/terms/:id  (req 17)
export const updateTerm = asyncHandler(async (req, res) => {
  const term = await Term.findById(req.params.id);
  if (!term) throw new ApiError(404, 'Term not found');

  // set() + save() (not findByIdAndUpdate) so the date rules in Term.js run
  term.set(pickTermFields(req.body));
  await term.save();
  await keepSingleCurrentTerm(term);

  res.json({ term });
});

// ---------------------------------------------------------------- Terms (reqs 18,19,20,21
const COURSE_FIELDS = [
  'code',
  'name',
  'lectureHours',
  'tutorialHours',
  'labHours',
  'creditHours',
  'courseType',
  'faculty',
  'recommendedFor',
  'offeringSeasons',
  'prerequisites',
];
//reuirments mentioned in the sheet
const normalizeCode = (code) => String(code ?? '').trim().replace(/\s+/g, ' ').toUpperCase();
//you need to clean up the course code so the unique code wont be duplicated by spacing or a case
const toList = (value) =>
  value === undefined || value === ''
    ? []                                  // nothing sent -> empty list
    : String(value)
        .split(',')                       // "CS,DMET" -> ["CS", "DMET"]
        .map((s) => s.trim())             // remove stray spaces: " DMET" -> "DMET"
        .filter(Boolean);         
        
        
const escapeRegex = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');// throw away empty pieces
/** Pick the allowed course fields that were sent, and clean the code and prerequisites. */
function pickCourseFields(body) {
  const data = {};
  for (const field of COURSE_FIELDS) {
    if (body[field] !== undefined) data[field] = body[field];
  }
 
  if (data.code !== undefined) data.code = normalizeCode(data.code);
 
  if (data.prerequisites !== undefined) {
    if (!Array.isArray(data.prerequisites)) {
      throw new ApiError(400, 'prerequisites must be a list of course codes');
    }
    data.prerequisites = [...new Set(data.prerequisites.map(normalizeCode).filter(Boolean))];
  }
  return data;
}
 
/** creditHours = lecture + tutorial + lab hours, unless it was sent explicitly. */
function fillCreditHours(data, base = {}) {
  const sentHours = ['lectureHours', 'tutorialHours', 'labHours'].some((f) => data[f] !== undefined);
  if (data.creditHours === undefined && sentHours) {
    const hours = (f) => Number(data[f] ?? base[f] ?? 0);
    data.creditHours = hours('lectureHours') + hours('tutorialHours') + hours('labHours');
  }
}
 
/** Every prerequisite must already be in the catalogue, and a course can't require itself. */
async function validatePrerequisites(prerequisites, ownCode) {
  if (!prerequisites || prerequisites.length === 0) return;
 
  if (prerequisites.includes(ownCode)) {
    throw new ApiError(400, 'A course cannot be its own prerequisite');
  }
  const found = await Course.find({ code: { $in: prerequisites } }).select('code');
  const foundCodes = new Set(found.map((c) => c.code));
  const missing = prerequisites.filter((code) => !foundCodes.has(code));
  if (missing.length) {
    throw new ApiError(400, `${missing.join(', ')} ${missing.length > 1 ? 'are' : 'is'} not in the catalogue`);
  }
}
 
// GET /api/catalogue/courses?search=&type=&major=&semester=&season=&page=&limit=  (req 19)
export const listCourses = asyncHandler(async (req, res) => {
  const page = Math.max(parseInt(req.query.page, 10) || 1, 1);
  const limit = Math.min(Math.max(parseInt(req.query.limit, 10) || 20, 1), 100);
 
  const filter = {};
 
  const search = String(req.query.search ?? '').trim();
  if (search) {
    const regex = new RegExp(escapeRegex(search), 'i');
    filter.$or = [{ code: regex }, { name: regex }];
  }
 
  const types = toList(req.query.type);
  if (types.length) filter.courseType = { $in: types };
 
  // major and semester must match the SAME recommendedFor entry (e.g. CS + semester 7)
  const majors = toList(req.query.major);
  const semesters = toList(req.query.semester).map(Number).filter(Number.isInteger);
  const entry = {};
  if (majors.length) entry.major = { $in: majors };
  if (semesters.length) entry.semester = { $in: semesters };
  if (Object.keys(entry).length) filter.recommendedFor = { $elemMatch: entry };
 
  const seasons = toList(req.query.season);
  if (seasons.length) filter.offeringSeasons = { $in: seasons };
 
  const [items, total] = await Promise.all([
    Course.find(filter)
      .sort({ code: 1 })
      .skip((page - 1) * limit)
      .limit(limit),
    Course.countDocuments(filter),
  ]);
 
  res.json({ items, total, page, limit });
});
 
// GET /api/catalogue/courses/:id  (req 19)
export const getCourse = asyncHandler(async (req, res) => {
  const course = await Course.findById(req.params.id);
  if (!course) throw new ApiError(404, 'Course not found');
  res.json({ course });
});
 
// POST /api/catalogue/courses  (req 18)
export const createCourse = asyncHandler(async (req, res) => {
  const data = pickCourseFields(req.body);
  fillCreditHours(data);
  await validatePrerequisites(data.prerequisites, data.code);
 
  const course = await Course.create(data);
  res.status(201).json({ course });
});
 
// PUT /api/catalogue/courses/:id  (req 20)
export const updateCourse = asyncHandler(async (req, res) => {
  const course = await Course.findById(req.params.id);
  if (!course) throw new ApiError(404, 'Course not found');
 
  const oldCode = course.code;
  const data = pickCourseFields(req.body);
  fillCreditHours(data, course);
 
  const finalCode = data.code ?? oldCode;
  await validatePrerequisites(data.prerequisites ?? course.prerequisites, finalCode);
 
  course.set(data);
  await course.save();
 
  // The code is how other courses and academic records point at this course,
  // so if it was renamed, update those references too.
  if (finalCode !== oldCode) {
    await Course.updateMany({ prerequisites: oldCode }, { $set: { 'prerequisites.$': finalCode } });
    await AcademicRecord.updateMany({ course: course._id }, { courseCode: finalCode });
  }
 
  res.json({ course });
});
 
// DELETE /api/catalogue/courses/:id  (req 21)
export const deleteCourse = asyncHandler(async (req, res) => {
  const course = await Course.findById(req.params.id);
  if (!course) throw new ApiError(404, 'Course not found');
 
  // Don't leave other modules pointing at a course that no longer exists.
  const [offering, record, template, schedule, dependant] = await Promise.all([
    CourseOffering.exists({ course: course._id }),
    AcademicRecord.exists({ course: course._id }),
    ScheduleTemplate.exists({ 'entries.course': course._id }),
    StudentSchedule.exists({ 'entries.course': course._id }),
    Course.exists({ prerequisites: course.code }),
  ]);

 
  const usedBy = [
    offering && 'course offerings',
    record && 'academic records',
    template && 'schedule templates',
    schedule && 'student schedules',
    dependant && 'other courses (as a prerequisite)',
  ].filter(Boolean);
 
  if (usedBy.length) {
    throw new ApiError(409, `${course.code} cannot be deleted because it is used by ${usedBy.join(', ')}`);
  }
 
  await course.deleteOne();
  res.json({ message: `${course.code} deleted` });
});

//helper method for the endpoint after it it takes the termid and studentid finds the student and checks that its valid then returns
async function loadDraftContext(studentId, termId, user) {
  // A malformed id would otherwise crash findById with a 500
  if (!mongoose.isValidObjectId(studentId)) throw new ApiError(404, 'Student not found');

  const student = await User.findById(studentId);
  if (!student || student.role !== ROLES.STUDENT) {
    throw new ApiError(404, 'Student not found');
  }
  if (student.student.studentType !== STUDENT_TYPES.ADVISING) {
    throw new ApiError(400, 'Draft schedules are only for advising students');
  }

  // Advisors only work on their own advising students (same rule as Module 9); coordinators see everyone
  if (user.role === ROLES.ADVISOR && String(student.student.assignedAdvisor) !== String(user._id)) {
    throw new ApiError(403, 'You can only work on the drafts of your own advising students');
  }

  const term = termId ? await Term.findById(termId) : await findCurrentTerm();
  if (!term) throw new ApiError(404, termId ? 'Term not found' : 'No current term is set');

  // Preferences are optional: if the student never submitted any, this is null (req 62 rule)
  const preferences = await SchedulingPreference.findOne({ student: student._id, term: term._id });

  return { student, term, preferences };
}

// Req 63: the student's mandatory courses, minus approved removals this term (req 69),
// each with its published offering this term (offeringId null = not offered).
async function loadMandatoryCourses(studentId, termId) {
  const [candidates, removed] = await Promise.all([
    mandatoryCandidates(studentId),
    MandatoryRemovalRequest.distinct('courseCode', { student: studentId, term: termId, status: 'Approved' }),
  ]);
  const why = new Map(candidates.filter((c) => !removed.includes(c.courseCode)).map((c) => [c.courseCode, c]));

  const courses = await Course.find({ code: { $in: [...why.keys()] } }, 'code name creditHours').lean();
  const offerings = await CourseOffering.find(
    { term: termId, isPublished: true, course: { $in: courses.map((c) => c._id) } },
    'course'
  ).lean();
  const offeringOf = new Map(offerings.map((o) => [String(o.course), o._id]));

  return courses
    .map((c) => ({
      courseId: c._id,
      code: c.code,
      name: c.name,
      creditHours: c.creditHours,
      reason: why.get(c.code).result === 'unattended' ? 'Unattended' : 'Failed',
      whenLabel: why.get(c.code).whenLabel, // e.g. "Winter 2025/2026"
      offeringId: offeringOf.get(String(c._id)) ?? null,
    }))
    .sort((a, b) => a.code.localeCompare(b.code));
}

// Req 70: other courses the student can take this term. A course is eligible when it has a published offering
// this term, is offered in this season, is in the student's major (any major if undeclared) at or before the
// current semester, is not passed, and every prerequisite is passed. Mandatory courses are listed by req 63.
async function loadEligibleCourses(student, term, schedule, mandatoryCodes) {
  const { major, currentSemester } = student.student;
  const [offerings, passedCodes] = await Promise.all([
    CourseOffering.find({ term: term._id, isPublished: true })
      .populate('course', 'code name creditHours courseType offeringSeasons prerequisites recommendedFor')
      .lean(),
    AcademicRecord.distinct('courseCode', { student: student._id, status: 'passed' }),
  ]);
  const passed = new Set(passedCodes);
  const mandatory = new Set(mandatoryCodes);
  const inDraft = new Set((schedule?.entries ?? []).map((e) => String(e.course?._id ?? e.course)));
  const undeclared = major === 'UNDECLARED'; // MAJORS in constants/enums.js

  const items = [];
  for (const { _id: offeringId, course: c } of offerings) {
    if (!c || mandatory.has(c.code) || passed.has(c.code)) continue;
    if (!(c.offeringSeasons ?? []).includes(term.season)) continue;
    const forMajor = (c.recommendedFor ?? []).filter((r) => undeclared || r.major === major);
    if (!forMajor.length) continue;
    const semester = Math.min(...forMajor.map((r) => r.semester));
    // req 60: with the bachelor project, the published humanities courses are offered whatever their semester (they are extra hours)
    const bachelorHuma = Boolean(schedule?.bachelorProject) && c.courseType === 'huma';
    if (semester > currentSemester && !bachelorHuma) continue; // semester progression
    if ((c.prerequisites ?? []).some((p) => !passed.has(p))) continue;
    items.push({
      courseId: c._id,
      code: c.code,
      name: c.name,
      creditHours: c.creditHours,
      courseType: c.courseType,
      semester,
      offeringId,
      inDraft: inDraft.has(String(c._id)),
      bachelorHuma, // req 60: shown with "With the bachelor project: extra hours"; its hours are covered by an extra-hours request
    });
  }
  return items.sort((a, b) => a.semester - b.semester || a.code.localeCompare(b.code));
}

// The standard allowance for the student's semester and standing (Module 10's req 59)
const allowanceOf = (student) =>
  getCreditAllowance(student.student.currentSemester, student.student.academicStanding);

const sumHours = (list) => list.reduce((total, x) => total + (x.creditHours ?? x.course?.creditHours ?? 0), 0);

// Req 73: the student's extra hours this term (Module 8's ExtraHoursRequest). Like Module 8, a request with no term
// counts for the current term. Hours are usable only once settled (paid or deferred: Module 3 sets activatedAt);
// approval alone does not activate them (reqs 87, 91, 92).
async function loadExtraHours(studentId, term, excludeCourseIds = []) {
  const requests = await ExtraHoursRequest.find({
    student: studentId,
    $or: [{ term: term._id }, { term: null }],
    status: { $in: ['approved', 'paid'] },
  }).lean();
  // req 60: the extra hours that cover a bachelor humanities course are paid on top: they do not raise the allowance
  const skip = new Set(excludeCourseIds.map(String));
  const hoursOf = (r) => (r.courses ?? []).filter((c) => !skip.has(String(c.course))).reduce((s, c) => s + (c.creditHours ?? 0), 0);
  const revoked = [SETTLEMENT_STATUSES.CANCELLED, SETTLEMENT_STATUSES.REFUNDED];
  return {
    extra: requests.filter((r) => r.activatedAt).reduce((s, r) => s + hoursOf(r), 0),
    awaitingExtra: requests
      .filter((r) => !r.activatedAt && !revoked.includes(r.settlementStatus))
      .reduce((s, r) => s + hoursOf(r), 0),
  };
}

// Req 73: selected, allowed, extra and remaining hours (also the limit reqs 63 and 71 check against)
async function creditSummary(student, term, entries, schedule = null) {
  const allowance = allowanceOf(student); // Module 10's req 59 allowance
  // req 60 (Module 9's bachelorCounting): with the project, it counts with its credit hours and the humanities do not count
  const counting = bachelorCounting(schedule, entries.map((e) => e.course));
  const { extra, awaitingExtra } = await loadExtraHours(student._id, term, counting.humanitiesIds);
  const usedHours = sumHours(entries.filter((e) => !counting.humanitiesIds.includes(String(e.course?._id ?? e.course)))) + counting.projectHours;
  const limit = allowance + extra;
  return {
    allowance, extra, awaitingExtra, limit, usedHours, remaining: limit - usedHours,
    bachelor: counting.active ? { season: schedule.bachelorProject.season, projectHours: counting.projectHours, humanitiesHours: counting.humanitiesHours } : null,
  };
}

const limitText = (credit) => `${credit.limit} (allowance ${credit.allowance} + extra ${credit.extra})`;

// Req 60 (Module 10): with a bachelor project in the schedule, at most 2 core + 2 humanities (4 courses in total)
async function assertBachelorLimits(schedule, courseIds) {
  if (!schedule.bachelorProject) return;
  const courses = await Course.find({ _id: { $in: courseIds } }, 'code courseType').lean();
  const problems = checkBachelorCourseLimits(courses);
  if (problems.length) throw new ApiError(422, problems.join(' '));
}

/**
 * Reqs 91-92: settling an extra-hours request (paying or deferring it) activates the approved hours AND its courses. So when a DRAFT is
 * loaded or saved, the courses of this student's ACTIVATED requests of this term (status approved / paid, not cancelled or refunded)
 * that are not in the draft yet are added to it: same shape as a course added by hand, one per course (never twice: the update is
 * conditional on the course not being in the entries). Requests still awaiting payment are not touched, nor is a Ready / Processed
 * schedule, nor how the hours are counted. Returns { changed, refs } where refs maps a course code to its request reference.
 */
async function addSettledExtraHoursCourses(student, term, schedule) {
  const refs = {};
  if (!schedule) return { changed: false, refs };
  const requests = await ExtraHoursRequest.find({
    student: student._id,
    term: term._id,
    status: { $in: ['approved', 'paid'] },
    activatedAt: { $ne: null },
    settlementStatus: { $nin: [SETTLEMENT_STATUSES.CANCELLED, SETTLEMENT_STATUSES.REFUNDED] },
  })
    .populate('courses.course', 'code')
    .select('reference courses')
    .lean();
  const wanted = requests.flatMap((r) => (r.courses ?? []).filter((c) => c.course).map((c) => ({ course: c.course, reference: r.reference })));
  wanted.forEach((w) => {
    refs[w.course.code] = w.reference;
  });
  if (schedule.status !== 'draft' || wanted.length === 0) return { changed: false, refs };

  const have = new Set(schedule.entries.map((e) => String(e.course?._id ?? e.course)));
  let changed = false;
  for (const w of wanted) {
    if (have.has(String(w.course._id))) continue;
    have.add(String(w.course._id));
    const offering = await CourseOffering.findOne({ term: term._id, course: w.course._id, isPublished: true }).select('_id').lean();
    if (!offering) continue; // nothing to put in the draft until the course has a published offering
    const updated = await StudentSchedule.updateOne(
      { _id: schedule._id, status: 'draft', 'entries.course': { $ne: w.course._id } }, // conditional: a second load can't add it again
      { $push: { entries: { offering: offering._id, course: w.course._id, isMandatory: false } }, $inc: { version: 1 } }
    );
    if (updated.modifiedCount === 1) changed = true;
  }
  return { changed, refs };
}

// The student's workflow while the draft is being built (derived from actions, never picked in a form)
async function setDraftWorkflow(studentId, blockingStep) {
  await User.updateOne(
    { _id: studentId },
    { $set: { 'student.workflow.status': 'Draft', 'student.workflow.blockingStep': blockingStep, 'student.workflow.updatedAt': new Date() } }
  );
}



// Req 60: the bachelor project block of the draft: the student's eligibility and the season already chosen (null = not added)
async function bachelorOf(student, schedule) {
  const { eligible, reasons } = await bachelorEligibilityOf(student);
  return { eligible, reasons, season: schedule?.bachelorProject?.season ?? null };
}

// GET /api/catalogue/advising-students/:studentId/draft-schedule?termId=  (req 62)
export const getDraftSchedule = asyncHandler(async (req, res) => {
  const { student, term, preferences } = await loadDraftContext(req.params.studentId, req.query.termId, req.user);

  let schedule = await StudentSchedule.findOne({ student: student._id, term: term._id })
    .populate('entries.course', 'code name creditHours courseType');
  // settled extra-hours courses join a draft by themselves (reqs 91-92); the schedule is read again when something was added
  const { changed, refs: extraHoursRefs } = await addSettledExtraHoursCourses(student, term, schedule);
  if (changed) schedule = await StudentSchedule.findOne({ student: student._id, term: term._id }).populate('entries.course', 'code name creditHours courseType');

  const mandatoryCourses = await loadMandatoryCourses(student._id, term._id);
  const selected = new Set(
    (schedule?.entries ?? []).filter((e) => e.isMandatory).map((e) => String(e.course._id))
  );
  for (const c of mandatoryCourses) c.selected = selected.has(String(c.courseId));
  const eligibleCourses = await loadEligibleCourses(student, term, schedule, mandatoryCourses.map((c) => c.code));
  const issues = schedule?.status === 'draft' ? (await validateSchedule(schedule, student)).issues : [];

  res.json({
    student,
    term,
    schedule, // null if no draft yet
    preferences, // null if none submitted
    canCreate: !schedule, // advisors and the Coordinator can still create and finish drafts after the advising deadline
    mandatoryCourses, // req 63
    eligibleCourses, // req 70
    issues, // req 74: what is still missing (Module 9's req 79 checks)
    extraHoursCourses: extraHoursRefs, // course code -> the extra-hours request that covers it (e.g. "CSEN 703": "EH-0031")
    bachelor: await bachelorOf(student, schedule), // req 60: { eligible, reasons, season }: the Choose courses step needs no other call
    credit: await creditSummary(student, term, schedule?.entries ?? [], schedule), // req 73
  });
});


// POST /api/catalogue/advising-students/:studentId/draft-schedule   body: { termId? }  (req 62)
export const createDraftSchedule = asyncHandler(async (req, res) => {
  const { student, term, preferences } = await loadDraftContext(req.params.studentId, req.body?.termId, req.user);

  const existing = await StudentSchedule.exists({ student: student._id, term: term._id });
  if (existing) {
    throw new ApiError(409, `${student.fullName} already has a schedule for ${term.name}`);
  }

  const schedule = await StudentSchedule.create({
    student: student._id,
    term: term._id,
    kind: 'advising',
    status: 'draft',
    entries: [],
  });
  await setDraftWorkflow(student._id, DRAFT_STEPS.CHOOSE_COURSES); // a new draft has no courses yet

  res.status(201).json({ schedule, preferences });
});

// POST /api/catalogue/advising-students/:studentId/draft-schedule/save   body: { termId? }  (req 74)
// Saves the draft as it is, even if incomplete, so it can be continued later. Nothing here blocks on validation:
// it lists what is still missing (Module 9's req 79 checks) and records it on the student's workflow.
export const saveDraft = asyncHandler(async (req, res) => {
  const { student, term } = await loadDraftContext(req.params.studentId, req.body?.termId, req.user);
  let schedule = await StudentSchedule.findOne({ student: student._id, term: term._id });
  if (!schedule) throw new ApiError(404, 'Create the draft schedule first');
  if (schedule.status !== 'draft') throw new ApiError(400, 'Only a draft schedule can be saved as a draft');
  if ((await addSettledExtraHoursCourses(student, term, schedule)).changed) schedule = await StudentSchedule.findOne({ student: student._id, term: term._id });

  const { issues } = await validateSchedule(schedule, student);

  // Record the save (updatedAt = last saved) only if nobody changed the draft meanwhile
  const saved = await StudentSchedule.findOneAndUpdate(
    { _id: schedule._id, status: 'draft', version: schedule.version },
    { $inc: { version: 1 } },
    { new: true }
  ).populate('entries.course', 'code name creditHours courseType');
  if (!saved) throw new ApiError(409, 'This draft was changed at the same moment. Reload the page and try again');

  await setDraftWorkflow(student._id, draftBlockingStep(saved, issues));
  res.json({ schedule: saved, savedAt: saved.updatedAt, issues });
});

// PUT /api/catalogue/advising-students/:studentId/draft-schedule/mandatory   body: { courseIds, termId? }  (req 63)
export const setMandatoryCourses = asyncHandler(async (req, res) => {
  const { student, term } = await loadDraftContext(req.params.studentId, req.body?.termId, req.user);
  const { courseIds } = req.body ?? {};
  if (!Array.isArray(courseIds)) throw new ApiError(400, 'courseIds must be a list');
  const wanted = new Set(courseIds.map(String));

  const schedule = await StudentSchedule.findOne({ student: student._id, term: term._id })
    .populate('entries.course', 'code creditHours courseType');
  if (!schedule) throw new ApiError(404, 'Create the draft schedule first');
  if (schedule.status !== 'draft') throw new ApiError(400, 'Only a draft schedule can be changed');

  const mandatory = await loadMandatoryCourses(student._id, term._id);
  const chosen = mandatory.filter((c) => wanted.has(String(c.courseId)));
  if (chosen.length !== wanted.size) {
    throw new ApiError(400, "Only the student's mandatory courses can be selected");
  }
  const notOffered = chosen.filter((c) => !c.offeringId).map((c) => c.code);
  if (notOffered.length) {
    throw new ApiError(400, `Not offered in ${term.name}: ${notOffered.join(', ')}`);
  }

  // A deselected mandatory course with slots would keep seats taken: remove its slots first (Module 7)
  const dropped = schedule.entries.filter((e) => e.isMandatory && !wanted.has(String(e.course._id)));
  const withSlots = dropped.filter((e) => e.lectureGroup || e.tutorialGroup || e.labGroup);
  if (withSlots.length) {
    throw new ApiError(400, `Remove the assigned slots first: ${withSlots.map((e) => e.course.code).join(', ')}`);
  }

  // Mandatory courses come first and consume the hours (req 63 rule)
  const others = schedule.entries.filter((e) => !e.isMandatory && !wanted.has(String(e.course._id)));
  const credit = await creditSummary(student, term, schedule.entries, schedule); // allowance + settled extra hours (req 73)
  const mandatoryHours = sumHours(chosen);
  if (mandatoryHours > credit.limit) {
    throw new ApiError(400, `Selected mandatory courses need ${mandatoryHours} hours but the limit is ${limitText(credit)}`);
  }
  const humaIds = bachelorCounting(schedule, schedule.entries.map((e) => e.course)).humanitiesIds;
  if (mandatoryHours + sumHours(others.filter((e) => !humaIds.includes(String(e.course._id)))) + (credit.bachelor?.projectHours ?? 0) > credit.limit) {
    throw new ApiError(400, 'Not enough hours left: remove a non-mandatory course first');
  }

  // Keep existing slot choices for courses already in the draft
  const existing = new Map(schedule.entries.map((e) => [String(e.course._id), e]));
  const plain = (e, isMandatory) => ({
    offering: e.offering,
    course: e.course._id,
    lectureGroup: e.lectureGroup,
    tutorialGroup: e.tutorialGroup,
    labGroup: e.labGroup,
    isMandatory,
  });
  const entries = [
    ...chosen.map((c) => {
      const old = existing.get(String(c.courseId));
      return old ? plain(old, true) : { offering: c.offeringId, course: c.courseId, isMandatory: true };
    }),
    ...others.map((e) => plain(e, false)),
  ];

  await assertBachelorLimits(schedule, entries.map((e) => e.course));

  // Save only if nobody changed the draft meanwhile (same version check as Module 9)
  const updated = await StudentSchedule.findOneAndUpdate(
    { _id: schedule._id, status: 'draft', version: schedule.version },
    { $set: { entries }, $inc: { version: 1 } },
    { new: true }
  ).populate('entries.course', 'code name creditHours courseType');
  if (!updated) throw new ApiError(409, 'This draft was changed at the same moment. Reload the page and try again');

  res.json({ schedule: updated, credit: await creditSummary(student, term, updated.entries, updated) });
});

// POST /api/catalogue/advising-students/:studentId/draft-schedule/courses   body: { courseId, termId? }  (req 71)
export const addDraftCourse = asyncHandler(async (req, res) => {
  const { student, term } = await loadDraftContext(req.params.studentId, req.body?.termId, req.user);
  const { courseId } = req.body ?? {};
  if (!courseId) throw new ApiError(400, 'courseId is required');

  const schedule = await StudentSchedule.findOne({ student: student._id, term: term._id })
    .populate('entries.course', 'code creditHours courseType');
  if (!schedule) throw new ApiError(404, 'Create the draft schedule first');
  if (schedule.status !== 'draft') throw new ApiError(400, 'Only a draft schedule can be changed');

  const mandatory = await loadMandatoryCourses(student._id, term._id);
  const isMandatory = mandatory.find((c) => String(c.courseId) === String(courseId));
  if (isMandatory) {
    throw new ApiError(400, `${isMandatory.code} is mandatory: select it under Mandatory courses`);
  }

  // Same rules as the list the advisor sees (req 70)
  const eligible = await loadEligibleCourses(student, term, schedule, mandatory.map((c) => c.code));
  const course = eligible.find((c) => String(c.courseId) === String(courseId));
  if (!course) throw new ApiError(400, `This course is not eligible for the student in ${term.name}`);
  if (course.inDraft) throw new ApiError(409, `${course.code} is already in the draft`);

  // Mandatory courses already used their share; nothing goes over allowance + settled extra hours (reqs 63, 73)
  const credit = await creditSummary(student, term, schedule.entries, schedule);
  // req 60: a humanities course of a bachelor schedule does not count toward the allowance (its extra-hours request covers it)
  const after = credit.usedHours + (course.bachelorHuma ? 0 : course.creditHours);
  if (after > credit.limit && !course.bachelorHuma) {
    throw new ApiError(400, `Adding ${course.code} makes ${after} credit hours, over the limit of ${limitText(credit)}`);
  }

  await assertBachelorLimits(schedule, [...schedule.entries.map((e) => e.course._id), course.courseId]);

  // Save only if nobody changed the draft meanwhile (same version check as req 63 and Module 9)
  const updated = await StudentSchedule.findOneAndUpdate(
    { _id: schedule._id, status: 'draft', version: schedule.version },
    {
      $push: { entries: { offering: course.offeringId, course: course.courseId, isMandatory: false } },
      $inc: { version: 1 },
    },
    { new: true }
  ).populate('entries.course', 'code name creditHours courseType');
  if (!updated) throw new ApiError(409, 'This draft was changed at the same moment. Reload the page and try again');

  res.status(201).json({ schedule: updated, credit: await creditSummary(student, term, updated.entries, updated) });
});

const SLOT_FIELDS = ['lectureGroup', 'tutorialGroup', 'labGroup'];

// DELETE /api/catalogue/advising-students/:studentId/draft-schedule/courses/:courseId?termId=  (req 72)
// Removes a non-mandatory course and gives back its seats, in one transaction (all or nothing).
export const removeDraftCourse = asyncHandler(async (req, res) => {
  const { student, term } = await loadDraftContext(req.params.studentId, req.query.termId, req.user);
  const { courseId } = req.params;

  let removedCode = null;
  const session = await mongoose.startSession();
  try {
    await session.withTransaction(async () => {
      const schedule = await StudentSchedule.findOne({ student: student._id, term: term._id })
        .populate('entries.course', 'code')
        .session(session);
      if (!schedule) throw new ApiError(404, 'Create the draft schedule first');
      if (schedule.status !== 'draft') throw new ApiError(400, 'Only a draft schedule can be changed');

      const entry = schedule.entries.find((e) => String(e.course._id) === String(courseId));
      if (!entry) throw new ApiError(404, 'This course is not in the draft');
      if (entry.isMandatory) {
        throw new ApiError(400, `${entry.course.code} is mandatory: untick it under Mandatory courses`);
      }

      // Give back every seat the course holds (Module 7's atomic helper)
      for (const field of SLOT_FIELDS) {
        if (entry[field]) await releaseSlot({ offeringId: entry.offering, groupId: entry[field], session });
      }

      // Remove it only if nobody changed the draft meanwhile (same version check as reqs 63, 71 and Module 9)
      const pulled = await StudentSchedule.updateOne(
        { _id: schedule._id, status: 'draft', version: schedule.version },
        { $pull: { entries: { course: entry.course._id } }, $inc: { version: 1 } },
        { session }
      );
      if (pulled.modifiedCount !== 1) {
        throw new ApiError(409, 'This draft was changed at the same moment. Reload the page and try again');
      }
      removedCode = entry.course.code;
    });
  } finally {
    await session.endSession();
  }

  res.json({ message: `${removedCode} removed from the draft` });
});
 