import {
  Term,
  Course,
  CourseOffering,
  AcademicRecord,
  ScheduleTemplate,
  StudentSchedule,
  User,
  SchedulingPreference,
} from '../models/index.js';
import { ROLES, STUDENT_TYPES } from '../constants/enums.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { ApiError } from '../utils/ApiError.js';
import { findCurrentTerm, deadlineStatus } from '../services/termDeadlines.js';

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
async function loadDraftContext(studentId, termId) {
  const student = await User.findById(studentId);
  if (!student || student.role !== ROLES.STUDENT) {
    throw new ApiError(404, 'Student not found');
  }
  if (student.student.studentType !== STUDENT_TYPES.ADVISING) {
    throw new ApiError(400, 'Draft schedules are only for advising students');
  }

  const term = termId ? await Term.findById(termId) : await findCurrentTerm();
  if (!term) throw new ApiError(404, termId ? 'Term not found' : 'No current term is set');

  // Preferences are optional: if the student never submitted any, this is null (req 62 rule)
  const preferences = await SchedulingPreference.findOne({ student: student._id, term: term._id });

  return { student, term, preferences };
}


// GET /api/catalogue/advising-students/:studentId/draft-schedule?termId=  (req 62)
export const getDraftSchedule = asyncHandler(async (req, res) => {
  const { student, term, preferences } = await loadDraftContext(req.params.studentId, req.query.termId);

  const schedule = await StudentSchedule.findOne({ student: student._id, term: term._id })
    .populate('entries.course', 'code name creditHours');

  res.json({
    student,
    term,
    schedule, // null if no draft yet
    preferences, // null if none submitted
    canCreate: !schedule && term.isBeforeDeadline('advisingDeadline'),
  });
});


// POST /api/catalogue/advising-students/:studentId/draft-schedule   body: { termId? }  (req 62)
export const createDraftSchedule = asyncHandler(async (req, res) => {
  const { student, term, preferences } = await loadDraftContext(req.params.studentId, req.body?.termId);

  if (!term.isBeforeDeadline('advisingDeadline')) {
    throw new ApiError(400, `The advising deadline for ${term.name} has passed`);
  }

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

  res.status(201).json({ schedule, preferences });
});
 