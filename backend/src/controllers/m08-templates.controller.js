import mongoose from 'mongoose';
import { CourseOffering, ScheduleTemplate, Term } from '../models/index.js';
import { MAJORS, SLOT_TYPES } from '../constants/enums.js';
import { ApiError } from '../utils/ApiError.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { escapeRegex, paging, toArray } from '../utils/query.js';

/**
 * MODULE 8: Schedule Templates & Preferences.
 * Slice 1 (req 28): create a standard schedule template, list templates, open one, and the
 * options (terms + published offerings) the create form picks from.
 * Only the Module 8 owner edits this file.
 */

// ---------------------------------------------------------------- small helpers

// Normal students always have a declared major, so a template is for CS or DMET only.
const TEMPLATE_MAJORS = MAJORS.filter((m) => m !== 'UNDECLARED');

// Which template entry field holds the chosen group of each slot type
const FIELD_OF = { lecture: 'lectureGroup', tutorial: 'tutorialGroup', lab: 'labGroup' };
const TYPE_ORDER = { lecture: 0, tutorial: 1, lab: 2 };

const isId = (v) => mongoose.isValidObjectId(v);

/** "7CS3": the study group label, always generated here (never typed by the user). */
export const studyGroupLabel = ({ semester, major, groupNumber }) => `${semester}${major}${groupNumber}`;

const termSummary = (t) => ({ _id: t._id, name: `${t.season} ${t.academicYear}`, season: t.season, academicYear: t.academicYear, isCurrent: t.isCurrent });

/** The term from ?term=<id>, or the current term when none is given. */
async function resolveTerm(termId) {
  if (termId && !isId(termId)) throw new ApiError(400, 'Invalid term');
  const term = termId ? await Term.findById(termId) : await Term.findOne({ isCurrent: true });
  if (!term) throw new ApiError(404, termId ? 'Term not found' : 'No current term is set');
  return term;
}

/** Two sessions clash when they are on the same day and their times overlap ("HH:mm" strings compare correctly). */
export const clashes = (a, b) => a.day === b.day && a.startTime < b.endTime && b.startTime < a.endTime;

const describe = (code, group) => `${code} ${group.type} ${group.groupNumber} (${group.sessions[0].day} ${group.sessions[0].startTime})`;

/**
 * Checks the entries of a template against the term's offerings and returns clean entries
 * [{ offering, course, lectureGroup, tutorialGroup, labGroup }] ready to save.
 * Rules (req 28/29):
 *  - at least one course, no course twice
 *  - every offering belongs to the template's term and is PUBLISHED (req 27)
 *  - a chosen group exists in that offering and has the right type
 *  - every slot type the offering has (lecture / tutorial / lab) gets a group
 *  - no two sessions in the template clash
 */
export async function validateEntries(termId, rawEntries) {
  if (!Array.isArray(rawEntries) || rawEntries.length === 0) throw new ApiError(400, 'Add at least one course to the template');

  const offeringIds = rawEntries.map((e) => e?.offering);
  if (offeringIds.some((id) => !isId(id))) throw new ApiError(400, 'Every course row needs a valid offering');
  if (new Set(offeringIds.map(String)).size !== offeringIds.length) throw new ApiError(400, 'A course can appear only once in a template');

  const offerings = await CourseOffering.find({ _id: { $in: offeringIds } }).populate('course', 'code');
  const byId = new Map(offerings.map((o) => [String(o._id), o]));

  const entries = [];
  const chosen = []; // [{ code, group }] for the clash check
  for (const raw of rawEntries) {
    const offering = byId.get(String(raw.offering));
    if (!offering || !offering.course) throw new ApiError(400, 'One of the chosen offerings no longer exists');
    const code = offering.course.code;
    if (!offering.term.equals(termId)) throw new ApiError(400, `${code} is offered in a different term`);
    if (!offering.isPublished) throw new ApiError(400, `${code} is not published yet, so it cannot be used in a schedule`);

    const entry = { offering: offering._id, course: offering.course._id, lectureGroup: null, tutorialGroup: null, labGroup: null };
    for (const type of SLOT_TYPES) {
      const field = FIELD_OF[type];
      const groupId = raw[field];
      const offeredTypes = offering.groups.filter((g) => g.type === type);

      if (!groupId) {
        if (offeredTypes.length > 0) throw new ApiError(400, `Choose a ${type} group for ${code}`);
        continue;
      }
      if (!isId(groupId)) throw new ApiError(400, `Invalid ${type} group for ${code}`);
      const group = offering.groups.id(groupId);
      if (!group) throw new ApiError(400, `The chosen ${type} group does not exist in ${code}`);
      if (group.type !== type) throw new ApiError(400, `${code} ${group.type} ${group.groupNumber} is not a ${type} group`);

      entry[field] = group._id;
      chosen.push({ code, group });
    }
    entries.push(entry);
  }

  for (let i = 0; i < chosen.length; i++) {
    for (let j = i + 1; j < chosen.length; j++) {
      const a = chosen[i];
      const b = chosen[j];
      if (a.group.sessions.some((s) => b.group.sessions.some((t) => clashes(s, t)))) {
        throw new ApiError(400, `Timetable clash: ${describe(a.code, a.group)} overlaps ${describe(b.code, b.group)}`);
      }
    }
  }
  return entries;
}

/** Checks the header fields (term, major, semester, group number) and returns them clean. */
export async function validateHeader(body) {
  const { term: termId, major } = body;
  const semester = Number(body.semester);
  const groupNumber = Number(body.groupNumber);

  if (!isId(termId)) throw new ApiError(400, 'Choose a term');
  const term = await Term.findById(termId);
  if (!term) throw new ApiError(404, 'Term not found');
  if (!TEMPLATE_MAJORS.includes(major)) throw new ApiError(400, `Major must be one of ${TEMPLATE_MAJORS.join(', ')}`);
  if (!Number.isInteger(semester) || semester < 1 || semester > 10) throw new ApiError(400, 'Semester must be a whole number from 1 to 10');
  if (!Number.isInteger(groupNumber) || groupNumber < 1) throw new ApiError(400, 'Group number must be a whole number of 1 or more');

  return { term, major, semester, groupNumber, studyGroup: studyGroupLabel({ semester, major, groupNumber }) };
}

/** 409 when another template already uses this term + major + semester + group. */
export async function assertUniqueGroup({ term, major, semester, groupNumber, studyGroup }, excludeId = null) {
  const filter = { term: term._id, major, semester, groupNumber };
  if (excludeId) filter._id = { $ne: excludeId };
  if (await ScheduleTemplate.exists(filter)) throw new ApiError(409, `Template ${studyGroup} already exists for ${term.name}`);
}

/** A template with its courses and chosen groups spelled out (sessions, rooms, seats) for the UI. */
async function presentTemplate(id) {
  const template = await ScheduleTemplate.findById(id)
    .populate('term')
    .populate({ path: 'entries.offering', populate: { path: 'course', select: 'code name creditHours' } })
    .lean();
  if (!template) return null;

  const entries = template.entries
    .filter((e) => e.offering?.course) // skip entries whose offering or course was deleted
    .map((e) => {
      const groupOf = (gid) => {
        const g = gid && e.offering.groups.find((x) => x._id.equals(gid));
        return g ? { _id: g._id, type: g.type, groupNumber: g.groupNumber, sessions: g.sessions, maxCapacity: g.maxCapacity, assignedCount: g.assignedCount, remainingCapacity: g.maxCapacity - g.assignedCount } : null;
      };
      return {
        offering: e.offering._id,
        course: e.offering.course,
        lectureGroup: groupOf(e.lectureGroup),
        tutorialGroup: groupOf(e.tutorialGroup),
        labGroup: groupOf(e.labGroup),
      };
    })
    .sort((a, b) => a.course.code.localeCompare(b.course.code, undefined, { numeric: true }));

  return { ...template, term: termSummary(template.term), entries };
}

// ---------------------------------------------------------------- GET /api/templates/options   (req 28 form)

/**
 * What the create form can pick from:
 *   GET /api/templates/options?term=<termId>&major=CS&semester=7
 *   - terms      every term (newest first), for the term picker
 *   - term       the chosen term (the current one by default)
 *   - offerings  the term's PUBLISHED offerings with all their groups and remaining seats.
 *                `eligible` is true when Module 7 marked the offering for this major + semester;
 *                eligible ones come first, but any published offering may be used (e.g. an elective).
 */
export const getTemplateOptions = asyncHandler(async (req, res) => {
  const term = await resolveTerm(req.query.term);
  const { major } = req.query;
  const semester = Number(req.query.semester);

  const [terms, offerings] = await Promise.all([
    Term.find().sort({ termStart: -1 }),
    CourseOffering.find({ term: term._id, isPublished: true }).populate('course', 'code name creditHours').lean(),
  ]);

  const items = offerings
    .filter((o) => o.course)
    .map((o) => ({
      _id: o._id,
      course: o.course,
      eligible: Boolean(major && semester) && o.eligibleGroups.some((g) => g.major === major && g.semester === semester),
      groups: o.groups
        .map((g) => ({ _id: g._id, type: g.type, groupNumber: g.groupNumber, sessions: g.sessions, maxCapacity: g.maxCapacity, assignedCount: g.assignedCount, remainingCapacity: g.maxCapacity - g.assignedCount }))
        .sort((a, b) => TYPE_ORDER[a.type] - TYPE_ORDER[b.type] || a.groupNumber - b.groupNumber),
    }))
    .sort((a, b) => Number(b.eligible) - Number(a.eligible) || a.course.code.localeCompare(b.course.code, undefined, { numeric: true }));

  res.json({ terms: terms.map(termSummary), term: termSummary(term), offerings: items });
});

// ---------------------------------------------------------------- GET /api/templates   (list)

/**
 * GET /api/templates?term=<termId>&search=7cs&major=CS,DMET&semester=5,7&status=published|draft&page=1&limit=20
 * Returns { items, total, page, limit, term }.
 */
export const listTemplates = asyncHandler(async (req, res) => {
  const { page, limit, skip } = paging(req.query);
  const term = await resolveTerm(req.query.term);

  const filter = { term: term._id };
  const search = String(req.query.search ?? '').trim();
  if (search) filter.studyGroup = new RegExp(escapeRegex(search), 'i');
  const majors = toArray(req.query.major);
  if (majors) filter.major = { $in: majors };
  const semesters = toArray(req.query.semester)?.map(Number).filter(Number.isInteger);
  if (semesters?.length) filter.semester = { $in: semesters };
  const statuses = toArray(req.query.status);
  if (statuses?.length === 1) filter.isPublished = statuses[0] === 'published';

  const [templates, total] = await Promise.all([
    ScheduleTemplate.find(filter)
      .sort({ semester: 1, major: 1, groupNumber: 1 })
      .skip(skip)
      .limit(limit)
      .populate({ path: 'entries.course', select: 'code' })
      .lean(),
    ScheduleTemplate.countDocuments(filter),
  ]);

  const items = templates.map((t) => ({
    _id: t._id,
    studyGroup: t.studyGroup,
    major: t.major,
    semester: t.semester,
    groupNumber: t.groupNumber,
    isPublished: t.isPublished,
    courseCodes: t.entries.map((e) => e.course?.code).filter(Boolean).sort(),
    updatedAt: t.updatedAt,
  }));

  res.json({ items, total, page, limit, term: termSummary(term) });
});

// ---------------------------------------------------------------- GET /api/templates/:id

export const getTemplate = asyncHandler(async (req, res) => {
  if (!isId(req.params.id)) throw new ApiError(400, 'Invalid template id');
  const template = await presentTemplate(req.params.id);
  if (!template) throw new ApiError(404, 'Template not found');
  res.json({ template });
});

// ---------------------------------------------------------------- POST /api/templates   (req 28)

/**
 * Body: { term, major, semester, groupNumber, isPublished?, entries: [{ offering, lectureGroup, tutorialGroup, labGroup }] }
 * The course of each entry and the "7CS3" label are filled in here, never trusted from the client.
 * Creating a template takes NO seats: seats are taken when students are assigned to it (req 30).
 */
export const createTemplate = asyncHandler(async (req, res) => {
  const header = await validateHeader(req.body);
  await assertUniqueGroup(header);
  const entries = await validateEntries(header.term._id, req.body.entries);

  let created;
  try {
    created = await ScheduleTemplate.create({
      term: header.term._id,
      major: header.major,
      semester: header.semester,
      groupNumber: header.groupNumber,
      studyGroup: header.studyGroup,
      isPublished: req.body.isPublished === true,
      entries,
    });
  } catch (err) {
    // Two coordinators saving the same group at the same moment: the unique index catches the second one
    if (err.code === 11000) throw new ApiError(409, `Template ${header.studyGroup} already exists for ${header.term.name}`);
    throw err;
  }

  res.status(201).json({ template: await presentTemplate(created._id) });
});
