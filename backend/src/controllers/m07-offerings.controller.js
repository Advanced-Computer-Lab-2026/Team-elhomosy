import mongoose from 'mongoose';
import { CourseOffering, Course, Term, ScheduleTemplate } from '../models/index.js';
import { ApiError } from '../utils/ApiError.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { escapeRegex, paging } from '../utils/query.js';
import { MAJORS } from '../constants/enums.js';
import {
  assertGroupChangeValid,
  assertOfferingValid,
  assertCanDeleteGroup,
  assertCanDeleteOffering,
  assertCanPublish,
  assertCanUnpublish,
  templatesUsingGroup,
  findConflicts,
  assertGroupNotInTemplates,
  assertOfferingNotInTemplates,
} from '../services/offeringRules.js';
import { outlooksForOffering, compactOutlook, forecastForTerm, planningTerm } from '../services/demandForecast.js';

/**
 * MODULE 7: Course Offerings.
 * Slice 1 (req 23): list the offerings of a term, and open one offering with all its groups.
 * Slice 2 (req 22): the course picker, creating an offering, and adding groups to it.
 * Slice 3 (req 25): editing an offering and its groups.
 * Slice 4 (req 26): deleting a group or a whole offering.
 * Slice 5 (req 27): publishing and unpublishing.
 * Groups, offerings and publishing are also protected when a Module 8 schedule template uses them.
 * Sprint 2, req 24: copying a previous term's offerings into another term (preview, copy, clash markers).
 * The business rules (clashes, capacity, "has students") live in services/offeringRules.js.
 * Only the Module 7 owner edits this file.
 */

// ---------------------------------------------------------------- small helpers

/** { lecture: 1, tutorial: 5, lab: 3 }  (the wireframe shows this as "1 L · 5 T · 3 Lab") */
function countGroups(groups = []) {
  const counts = { lecture: 0, tutorial: 0, lab: 0 };
  for (const g of groups) counts[g.type] += 1;
  return counts;
}

/** Seats over all groups: { assigned: 325, total: 415 } (the wireframe shows "325 / 415 seats") */
function seatTotals(groups = []) {
  return groups.reduce(
    (sum, g) => ({ assigned: sum.assigned + (g.assignedCount ?? 0), total: sum.total + (g.maxCapacity ?? 0) }),
    { assigned: 0, total: 0 }
  );
}

const TYPE_ORDER = { lecture: 0, tutorial: 1, lab: 2 };

/** Which term? The one in ?term=, otherwise the CURRENT term (isCurrent: true). Every term-based endpoint uses this. */
async function findTerm(termId) {
  const term = termId ? await Term.findById(termId) : await Term.findOne({ isCurrent: true });
  if (!term) throw new ApiError(404, termId ? 'Term not found' : 'No current term is set');
  return term;
}

/**
 * "CHEMp 102 is not offered in Spring terms (Winter only)." when the course's offeringSeasons do not include the term's season,
 * else null. A course with no seasons recorded is not refused (nothing says where it is offered). Used when PUBLISHING only:
 * drafts can be made anywhere (Copy creates drafts from other terms), they just can't go live in the wrong season.
 */
function seasonProblem(course, term) {
  const seasons = course?.offeringSeasons ?? [];
  if (!course || !term || seasons.length === 0 || seasons.includes(term.season)) return null;
  const list = seasons.length > 1 ? `${seasons.slice(0, -1).join(', ')} and ${seasons[seasons.length - 1]}` : seasons[0];
  return `${course.code} is not offered in ${term.season} terms (${list} only).`;
}

const termSummary = (term) => ({ _id: term._id, name: term.name, season: term.season, academicYear: term.academicYear });

/** Loads one offering with its course and term filled in (or throws 404). */
async function loadOffering(id) {
  const offering = await CourseOffering.findById(id).populate('course', 'code name creditHours courseType lectureHours tutorialHours labHours').populate('term');
  if (!offering) throw new ApiError(404, 'Offering not found');
  return offering;
}

/** The JSON the right panel needs: groups in order (lectures, tutorials, labs), plus the group counts and seat totals. */
function shapeOffering(offering) {
  const data = offering.toJSON();
  data.groups.sort((a, b) => TYPE_ORDER[a.type] - TYPE_ORDER[b.type] || a.groupNumber - b.groupNumber);
  data.groupCounts = countGroups(data.groups);
  data.seats = seatTotals(data.groups);
  return data;
}

/**
 * Module 8's schedule templates that use these offerings: Map(offeringId -> [{ label: '7CS1', groupIds: [...] }]).
 * Read-only: we only look at which offering and groups each template points to.
 */
async function templateUsages(offeringIds) {
  const ids = offeringIds.map(String);
  const templates = await ScheduleTemplate.find({ 'entries.offering': { $in: ids } }).select('studyGroup major semester groupNumber entries').lean();
  const byOffering = new Map(ids.map((id) => [id, []]));
  for (const t of templates) {
    const label = t.studyGroup || `${t.major} sem ${t.semester} group ${t.groupNumber}`;
    for (const e of t.entries ?? []) {
      const list = byOffering.get(String(e.offering));
      if (!list) continue;
      let usage = list.find((u) => u.label === label);
      if (!usage) list.push((usage = { label, groupIds: [] }));
      usage.groupIds.push(...[e.lectureGroup, e.tutorialGroup, e.labGroup].filter(Boolean).map(String));
    }
  }
  return byOffering;
}

/**
 * Clash messages per group id for the given offerings, checked against EVERY offering of the term.
 * Used to put a warning next to clashing groups, e.g. after copying from another term (req 24).
 */
function conflictsByGroup(offerings, termOfferings) {
  const result = new Map();
  for (const o of offerings) {
    for (const g of o.groups ?? []) {
      const messages = findConflicts(g, o, termOfferings).map((c) => c.message);
      if (messages.length) result.set(String(g._id), messages);
    }
  }
  return result;
}

/**
 * The Demand Forecast's "outlook" (expected students against seats) of these offerings of one term: Map(offering id -> outlook).
 * It only ADDS information to the offerings screens, so a problem in the forecast must never break them: on any error the
 * outlooks are simply left out (an empty Map) and the offering shows as before.
 */
async function softOutlooks(term, offerings) {
  try {
    return await outlooksForOffering(term, offerings);
  } catch (err) {
    console.error('[demand forecast] left out:', err.message);
    return new Map();
  }
}

/** Sends one offering to the screen, marking which templates use it and which of its groups clash. */
async function sendOffering(res, offering, status = 200) {
  const data = shapeOffering(offering);
  // seats are read fresh from this offering, so the gauge changes the moment a group is added, edited or deleted
  data.outlook = (await softOutlooks(offering.term, [offering])).get(String(offering._id)) ?? null;
  const [usagesByOffering, termOfferings] = await Promise.all([templateUsages([offering._id]), loadTermOfferings(offering.term._id ?? offering.term)]);
  const usages = usagesByOffering.get(String(offering._id)) ?? [];
  const self = termOfferings.find((o) => String(o._id) === String(offering._id));
  const clashes = self ? conflictsByGroup([self], termOfferings) : new Map();
  data.usedByTemplates = usages.map((u) => u.label);
  for (const g of data.groups) {
    g.usedBy = templatesUsingGroup(usages, g);
    g.conflicts = clashes.get(String(g._id)) ?? [];
  }
  data.conflictCount = data.groups.filter((g) => g.conflicts.length).length;
  res.status(status).json({ offering: data });
}

// ---------------------------------------------------------------- GET /api/offerings   (req 23)

/**
 * The list on the left of the page.
 *   GET /api/offerings?term=<termId>&status=published|draft&search=csen&page=1&limit=20
 *   - term    optional. Without it we use the CURRENT term (the one with isCurrent: true).
 *   - status  optional. "published" or "draft". Without it you get both (the "All" tab).
 *   - search  optional. Matches the course code or the course name.
 * Returns { items, total, page, limit, term }, the shape every list in this project uses.
 */
export const listOfferings = asyncHandler(async (req, res) => {
  const { page, limit, skip } = paging(req.query);

  // 1) Which term?
  const term = await findTerm(req.query.term);

  const filter = { term: term._id };

  // 2) The All / Published / Drafts tabs
  if (req.query.status === 'published') filter.isPublished = true;
  if (req.query.status === 'draft') filter.isPublished = false;

  // 3) Search. An offering doesn't store its course's code or name (those live on the Course),
  //    so we first find the matching courses, then keep only the offerings of those courses.
  const search = String(req.query.search ?? '').trim();
  if (search) {
    const rx = new RegExp(escapeRegex(search), 'i');
    const courses = await Course.find({ $or: [{ code: rx }, { name: rx }] }).select('_id');
    filter.course = { $in: courses.map((c) => c._id) };
  }

  // 4) Load, sort by course code, and cut out the requested page.
  //    One term has only a few dozen offerings, so sorting and paging here in JavaScript is simple and fast enough.
  let offerings = (await CourseOffering.find(filter).populate('course', 'code name courseType lectureHours tutorialHours labHours').lean()).filter((o) => o.course); // skip offerings whose course was deleted
  offerings.sort((a, b) => a.course.code.localeCompare(b.course.code, undefined, { numeric: true }));

  // 3b) Demand Forecast: each offering's seat outlook, and the "Seat outlook" filter (?seats=short,tight)
  const outlooks = await softOutlooks(term, offerings);
  const wantedSeats = String(req.query.seats ?? '').split(',').map((v) => v.trim()).filter(Boolean);
  if (wantedSeats.length) offerings = offerings.filter((o) => wantedSeats.includes(outlooks.get(String(o._id))?.status));

  // how many groups of each offering clash with something in the term (shown on the cards)
  const termOfferings = await loadTermOfferings(term._id);
  const clashes = conflictsByGroup(termOfferings, termOfferings);
  const items = offerings.slice(skip, skip + limit).map((o) => ({
    _id: o._id,
    course: { _id: o.course._id, code: o.course.code, name: o.course.name },
    isPublished: o.isPublished,
    groupCounts: countGroups(o.groups),
    conflictCount: (o.groups ?? []).filter((g) => clashes.has(String(g._id))).length,
    outlook: outlooks.has(String(o._id)) ? compactOutlook(outlooks.get(String(o._id))) : null,
  }));

  res.json({
    items,
    total: offerings.length,
    page,
    limit,
    term: termSummary(term),
  });
});

// ---------------------------------------------------------------- GET /api/offerings/forecast   (Demand Forecast)

/**
 * Expected demand against seats for every course of one term: the Admin Home, the "New offering" hint and the "Copy" summary use it.
 *   GET /api/offerings/forecast?term=<termId>     (without term: the term being prepared, see planningTerm)
 * Returns { term, live, semesterShift, totals: { short, tight, enough }, courses: [...], notOffered: [...], assumptions }.
 * An ESTIMATE: see services/demandForecast.js for what is counted and how sure each part is. Read-only.
 */
export const getForecast = asyncHandler(async (req, res) => {
  const term = req.query.term ? await findTerm(req.query.term) : await planningTerm();
  if (!term) throw new ApiError(404, 'No term to forecast yet');
  res.json(await forecastForTerm(term));
});

// ---------------------------------------------------------------- GET /api/offerings/terms   (req 23)

/**
 * The term picker at the top of the page: every term, newest first, marking the current one.
 *   GET /api/offerings/terms   ->   { items: [{ _id, name, season, academicYear, isCurrent }] }
 * Read straight from the Term model (Module 6 owns terms; we only read them).
 */
export const listTerms = asyncHandler(async (_req, res) => {
  const terms = await Term.find().sort({ termStart: -1 });
  res.json({ items: terms.map((t) => ({ ...termSummary(t), termStart: t.termStart, isCurrent: Boolean(t.isCurrent) })) });
});

// ---------------------------------------------------------------- GET /api/offerings/available-courses   (req 22)

/**
 * The course picker of the "New offering" form: the catalogue courses that DON'T have an offering
 * in this term yet, so an admin can't pick the same course twice.
 *   GET /api/offerings/available-courses?term=<termId>&search=csen
 * Each course carries `recommendedFor` ([{ major, semester }]) so the form can pre-fill "eligible groups".
 * Not paged: the whole catalogue is only about a hundred courses, and the picker needs all of them.
 */
export const listAvailableCourses = asyncHandler(async (req, res) => {
  const term = await findTerm(req.query.term);

  const taken = await CourseOffering.distinct('course', { term: term._id });
  const filter = { _id: { $nin: taken } };

  const search = String(req.query.search ?? '').trim();
  if (search) {
    const rx = new RegExp(escapeRegex(search), 'i');
    filter.$or = [{ code: rx }, { name: rx }];
  }

  const courses = await Course.find(filter).select('code name creditHours courseType recommendedFor lectureHours tutorialHours labHours offeringSeasons').lean();
  courses.sort((a, b) => a.code.localeCompare(b.code, undefined, { numeric: true }));

  res.json({ items: courses, total: courses.length, term: termSummary(term) });
});

// ---------------------------------------------------------------- GET /api/offerings/:id   (req 23)

/**
 * The detail on the right of the page: the offering and ALL its groups with their sessions.
 * Each group includes `remainingCapacity`, which the model calculates (it is never stored).
 */
export const getOffering = asyncHandler(async (req, res) => {
  const offering = await loadOffering(req.params.id);
  await sendOffering(res, offering);
});

// ---------------------------------------------------------------- POST /api/offerings   (req 22)

/** ["  Dr. A ", "Dr. A", "Dr. B"] becomes ["Dr. A", "Dr. B"]: trimmed, no empty names, no repeats. */
function cleanInstructors(value = []) {
  if (!Array.isArray(value)) throw new ApiError(400, 'Instructors must be a list of names');
  const names = value.map((name) => String(name).trim()).filter(Boolean);
  if (names.some((name) => name.length > 100)) throw new ApiError(400, 'An instructor name is too long (100 characters at most)');
  return [...new Set(names)];
}

/** [{ major: 'CS', semester: 3 }, ...]: known majors, semester 1 to 10, no repeats. */
function cleanEligibleGroups(value = []) {
  if (!Array.isArray(value)) throw new ApiError(400, 'Eligible groups must be a list of { major, semester }');
  const seen = new Set();
  const groups = [];
  for (const item of value) {
    const semester = Number(item?.semester);
    if (!MAJORS.includes(item?.major)) throw new ApiError(400, `Unknown major "${item?.major}". Use one of: ${MAJORS.join(', ')}`);
    if (!Number.isInteger(semester) || semester < 1 || semester > 10) throw new ApiError(400, 'Semester must be a whole number from 1 to 10');
    const key = `${item.major}-${semester}`;
    if (seen.has(key)) continue;
    seen.add(key);
    groups.push({ major: item.major, semester });
  }
  return groups;
}

/**
 * Creates a new offering as a DRAFT with no groups yet (groups are added one by one afterwards).
 *   POST /api/offerings   { courseId, termId?, instructors?: [name], eligibleGroups?: [{ major, semester }] }
 *   - termId is optional: without it the offering goes into the CURRENT term.
 * Only the course is required, because a draft is allowed to be unfinished. Returns 201 { offering }.
 */
/** What a new offering would be: the course, the term, and a growing plain copy to check groups against. */
async function prepareNewOffering(body) {
  if (!body.courseId) throw new ApiError(400, 'Choose a course for the offering');
  const term = await findTerm(body.termId);
  const course = await Course.findById(body.courseId);
  if (!course) throw new ApiError(404, 'Course not found');
  const working = { _id: new mongoose.Types.ObjectId(), course, instructors: cleanInstructors(body.instructors), groups: [] };
  return { term, course, working };
}

/**
 * The New offering pop-up's check before its review step: the SAME rules as saving, but nothing is saved.
 *   POST /api/offerings/validate   { courseId, termId?, instructors, groups }
 *   -> { ok, alreadyExists, problems: [{ index, group, status, message }] }
 */
export const validateNewOffering = asyncHandler(async (req, res) => {
  const body = req.body ?? {};
  const { term, course, working } = await prepareNewOffering(body);
  const alreadyExists = Boolean(await CourseOffering.exists({ term: term._id, course: course._id }));
  const list = Array.isArray(body.groups) ? body.groups : [];
  const { problems } = checkNewGroups(working, list, await loadTermOfferings(term._id));
  res.json({ ok: !alreadyExists && problems.length === 0, alreadyExists, problems });
});

/**
 * Req 22: create an offering, optionally WITH its groups and published straight away (the guided pop-up).
 *   POST /api/offerings   { courseId, termId?, instructors, eligibleGroups, groups?: [...], publish?: true }
 * One document is saved, so the offering and its groups are created together or not at all.
 */
export const createOffering = asyncHandler(async (req, res) => {
  const body = req.body ?? {}; // a request with no body at all arrives as undefined, not as {}
  const { term, course, working } = await prepareNewOffering(body);

  // one offering per course per term (the database enforces it too, but this message is friendlier)
  if (await CourseOffering.exists({ term: term._id, course: course._id })) {
    throw new ApiError(409, `${course.code} already has an offering in ${term.name}`);
  }

  if (body.publish === true) {
    const wrongSeason = seasonProblem(course, term);
    if (wrongSeason) throw new ApiError(400, wrongSeason);
  }

  const list = Array.isArray(body.groups) ? body.groups : [];
  if (list.length > 30) throw new ApiError(400, 'At most 30 groups at a time');
  const { accepted, problems } = checkNewGroups(working, list, await loadTermOfferings(term._id));
  if (problems.length) throw problemsError(problems);
  if (body.publish === true && accepted.length === 0) throw new ApiError(409, `${course.code} has no groups yet. Add at least one before publishing`);

  const created = await CourseOffering.create({
    term: term._id,
    course: course._id,
    instructors: working.instructors,
    eligibleGroups: cleanEligibleGroups(body.eligibleGroups),
    isPublished: body.publish === true,
    groups: accepted.map((g) => ({ ...g, assignedCount: 0 })),
  });

  const offering = await loadOffering(created._id);
  await sendOffering(res, offering, 201);
});

// ---------------------------------------------------------------- helpers for groups

/** All offerings of one term, with the course code filled in. The rulebook compares a group against all of them. */
const loadTermOfferings = (termId) => CourseOffering.find({ term: termId }).populate('course', 'code').lean();

const toInt = (value) => (typeof value === 'string' && /^\s*\d+\s*$/.test(value) ? Number(value) : value);

/**
 * Takes ONLY the editable fields of a group from the request body.
 * assignedCount is never accepted: the system manages it, an admin can't type it in.
 */
function pickGroupInput(body) {
  return {
    type: body.type,
    groupNumber: toInt(body.groupNumber),
    maxCapacity: toInt(body.maxCapacity),
    sessions: Array.isArray(body.sessions)
      ? body.sessions.map((s) => ({ day: s?.day, startTime: s?.startTime, endTime: s?.endTime, room: typeof s?.room === 'string' ? s.room.trim() : s?.room }))
      : body.sessions,
  };
}

/** Finds a group inside an offering (or throws 404). */
function findGroup(offering, groupId) {
  const group = offering.groups.id(groupId);
  if (!group) throw new ApiError(404, 'Group not found');
  return group;
}

// ---------------------------------------------------------------- POST /api/offerings/:id/groups   (req 22)

/**
 * Adds one lecture / tutorial / lab group to an offering.
 *   POST /api/offerings/:id/groups
 *   { type: "tutorial", groupNumber: 3, maxCapacity: 25, sessions: [{ day: "Sunday", startTime: "10:00", endTime: "11:30", room: "C7.201" }] }
 * A group can meet more than once a week, so `sessions` is a list. The rulebook refuses a bad group,
 * a duplicate group number, and any clash with another group of the term (same room, or same lecturer).
 */
export const addGroup = asyncHandler(async (req, res) => {
  const offering = await loadOffering(req.params.id);
  const group = pickGroupInput(req.body ?? {});

  assertGroupChangeValid({ offering, group, termOfferings: await loadTermOfferings(offering.term._id) });

  offering.groups.push({ ...group, assignedCount: 0 });
  await offering.save();
  await sendOffering(res, offering, 201);
});

// ---------------------------------------------------------------- POST /api/offerings/:id/groups/bulk   (req 22)

const typeName = (t) => ({ lecture: 'Lecture', tutorial: 'Tutorial', lab: 'Lab' })[t];

/**
 * Checks NEW groups one by one against the term AND against the new groups before them (`working` grows as each
 * one passes). Returns { accepted, problems: [{ index, group: 'Tutorial 2', status, message }] } with EVERY problem,
 * not just the first, so a form can show each one on its own card.
 * Used by bulk add, the New offering check and create-with-groups.
 */
function checkNewGroups(working, list, others) {
  const accepted = [];
  const problems = [];
  list.forEach((raw, i) => {
    const group = pickGroupInput(raw ?? {});
    const name = typeName(group.type) && Number.isInteger(group.groupNumber) ? `${typeName(group.type)} ${group.groupNumber}` : `Group ${i + 1}`;
    try {
      assertGroupChangeValid({ offering: working, group, termOfferings: [...others, working] });
      working.groups = [...working.groups, { ...group, _id: `new-${i}` }];
      accepted.push(group);
    } catch (err) {
      if (!err.statusCode) throw err;
      problems.push({ index: i, group: name, status: err.statusCode, message: err.message });
    }
  });
  return { accepted, problems };
}

/** Turns the first problem into the error to send (the message names the group); all problems go in `details`. */
const problemsError = (problems) => new ApiError(problems[0].status, `${problems[0].group}: ${problems[0].message}`, problems);

/**
 * Adds SEVERAL groups at once (e.g. 1 lecture + 5 tutorials + 3 labs).
 *   POST /api/offerings/:id/groups/bulk   { groups: [ <same shape as one group>, ... ] }
 * All or nothing. Each group is checked against the term AND against the groups before it in the same request,
 * so two new tutorials can't take the same room at the same time. The error says which group failed.
 */
export const addGroups = asyncHandler(async (req, res) => {
  const list = (req.body ?? {}).groups;
  if (!Array.isArray(list) || list.length === 0) throw new ApiError(400, 'Add at least one group');
  if (list.length > 30) throw new ApiError(400, 'At most 30 groups at a time');

  const offering = await loadOffering(req.params.id);
  const others = (await loadTermOfferings(offering.term._id)).filter((o) => String(o._id) !== String(offering._id));
  // a plain copy of the offering that grows as each new group passes, so later ones are checked against it
  const working = { _id: offering._id, course: offering.course, instructors: offering.instructors, groups: offering.groups.map((g) => g.toObject()) };

  const { accepted, problems } = checkNewGroups(working, list, others);
  if (problems.length) throw problemsError(problems);

  for (const group of accepted) offering.groups.push({ ...group, assignedCount: 0 });
  await offering.save();
  await sendOffering(res, offering, 201);
});

// ---------------------------------------------------------------- PUT /api/offerings/:id/groups/:groupId   (req 25)

/**
 * Edits one group (same body as adding one). Refused if the new times/room clash with another group,
 * or if the capacity would drop below the number of students already assigned.
 */
export const updateGroup = asyncHandler(async (req, res) => {
  const offering = await loadOffering(req.params.id);
  const existing = findGroup(offering, req.params.groupId);
  const group = pickGroupInput(req.body ?? {});

  assertGroupChangeValid({ offering, group, existingGroup: existing, termOfferings: await loadTermOfferings(offering.term._id) });

  existing.set(group);
  await offering.save();
  await sendOffering(res, offering);
});

// ---------------------------------------------------------------- PUT /api/offerings/:id   (req 25)

/**
 * Edits the offering itself: its instructors and/or its eligible groups. Send only what changes.
 *   PUT /api/offerings/:id   { instructors?: [name], eligibleGroups?: [{ major, semester }] }
 * New instructors are checked against the timetable: a lecturer can't give two lectures at the same time.
 */
export const updateOffering = asyncHandler(async (req, res) => {
  const body = req.body ?? {};
  if (body.instructors === undefined && body.eligibleGroups === undefined) {
    throw new ApiError(400, 'Nothing to update. Send instructors and/or eligibleGroups');
  }

  const offering = await loadOffering(req.params.id);

  if (body.instructors !== undefined) {
    const instructors = cleanInstructors(body.instructors);
    assertOfferingValid({
      offering: { _id: offering._id, course: offering.course, instructors, groups: offering.groups },
      termOfferings: await loadTermOfferings(offering.term._id),
    });
    offering.instructors = instructors;
  }
  if (body.eligibleGroups !== undefined) offering.eligibleGroups = cleanEligibleGroups(body.eligibleGroups);

  await offering.save();
  await sendOffering(res, offering);
});

// ---------------------------------------------------------------- DELETE   (req 26)

/** Deletes one group. Refused while students are assigned to it. */
export const deleteGroup = asyncHandler(async (req, res) => {
  const offering = await loadOffering(req.params.id);
  const group = findGroup(offering, req.params.groupId);

  assertCanDeleteGroup(offering, group);
  assertGroupNotInTemplates(offering, group, (await templateUsages([offering._id])).get(String(offering._id)));

  offering.groups.pull({ _id: group._id });
  await offering.save();
  await sendOffering(res, offering);
});

/** Deletes a whole offering. Refused while students are assigned to any of its groups. */
export const deleteOffering = asyncHandler(async (req, res) => {
  const offering = await loadOffering(req.params.id);

  assertCanDeleteOffering(offering);
  assertOfferingNotInTemplates(offering, (await templateUsages([offering._id])).get(String(offering._id)), 'deleted');

  await offering.deleteOne();
  res.json({ message: `${offering.course.code} offering deleted` });
});

// ---------------------------------------------------------------- PATCH /api/offerings/publish   (req 27)

/**
 * Publishes or unpublishes several offerings at once (the checkboxes + the Publish / Unpublish buttons).
 *   PATCH /api/offerings/publish   { offeringIds: [id, ...], isPublished: true | false }
 * All or nothing: if even one offering is not allowed (no groups yet / students or a template already use it),
 * NOTHING changes and the answer lists every offering that blocked it.
 */
export const setPublished = asyncHandler(async (req, res) => {
  const body = req.body ?? {};
  if (typeof body.isPublished !== 'boolean') throw new ApiError(400, 'isPublished must be true or false');
  const ids = [...new Set((Array.isArray(body.offeringIds) ? body.offeringIds : []).map(String))];
  if (ids.length === 0) throw new ApiError(400, 'Select at least one offering');

  const offerings = await CourseOffering.find({ _id: { $in: ids } }).populate('course', 'code name offeringSeasons');
  if (offerings.length !== ids.length) throw new ApiError(404, 'Some of the selected offerings no longer exist');

  // publishing: a course that is not offered in the term's season can't go live (nothing that already exists is unpublished)
  if (body.isPublished) {
    const terms = new Map((await Term.find({ _id: { $in: offerings.map((o) => o.term) } }).select('season')).map((t) => [String(t._id), t]));
    for (const offering of offerings) {
      const wrongSeason = seasonProblem(offering.course, terms.get(String(offering.term)));
      if (wrongSeason) throw new ApiError(400, wrongSeason);
    }
  }

  const usages = body.isPublished ? new Map() : await templateUsages(ids);
  const problems = [];
  for (const offering of offerings) {
    try {
      if (body.isPublished) assertCanPublish(offering);
      else {
        assertCanUnpublish(offering);
        assertOfferingNotInTemplates(offering, usages.get(String(offering._id)), 'unpublished');
      }
    } catch (err) {
      if (!err.statusCode) throw err;
      problems.push({ offeringId: offering._id, course: offering.course?.code, message: err.message });
    }
  }
  if (problems.length) {
    const verb = body.isPublished ? 'published' : 'unpublished';
    throw new ApiError(409, problems.length === 1 ? problems[0].message : `${problems.length} offerings can't be ${verb}. ${problems[0].message}`, problems);
  }

  await CourseOffering.updateMany({ _id: { $in: ids } }, { $set: { isPublished: body.isPublished } });
  res.json({ updated: ids.length, isPublished: body.isPublished });
});

// ---------------------------------------------------------------- copying offerings between terms (req 24)

/** Loads the source and target terms, and checks the source comes BEFORE the target ("a previous term"). */
async function loadCopyTerms(fromId, toId) {
  if (!fromId || !toId) throw new ApiError(400, 'Choose the term to copy from and the term to copy into');
  if (String(fromId) === String(toId)) throw new ApiError(400, 'The source term and the target term must be different');
  const [from, to] = await Promise.all([Term.findById(fromId), Term.findById(toId)]);
  if (!from) throw new ApiError(404, 'Source term not found');
  if (!to) throw new ApiError(404, 'Target term not found');
  if (!(new Date(from.termStart) < new Date(to.termStart))) {
    throw new ApiError(400, `Copy from a previous term: ${from.name} does not come before ${to.name}`);
  }
  return { from, to };
}

/**
 * The copy of one offering for the target term: the same structure, as a DRAFT, with no students.
 * Copied: course, instructors, eligible groups, and every group with its days, times, rooms and maximum capacity.
 * Not copied: seat counts (they start at 0, so seats left = maximum capacity), schedules, requests,
 * published status and history. New _ids are made here so clashes can be checked before saving.
 */
function copyOf(source, targetTermId) {
  return {
    _id: new mongoose.Types.ObjectId(),
    term: targetTermId,
    course: { _id: source.course._id, code: source.course.code }, // filled in for clash messages; saved as the id
    instructors: [...(source.instructors ?? [])],
    eligibleGroups: (source.eligibleGroups ?? []).map(({ major, semester }) => ({ major, semester })),
    isPublished: false,
    groups: (source.groups ?? []).map((g) => ({
      _id: new mongoose.Types.ObjectId(),
      type: g.type,
      groupNumber: g.groupNumber,
      maxCapacity: g.maxCapacity,
      assignedCount: 0,
      sessions: g.sessions.map(({ day, startTime, endTime, room }) => ({ day, startTime, endTime, room })),
    })),
  };
}

/** A hint for the review: "CSEN 301 is normally offered in Winter" when the target term's season doesn't fit. */
function seasonHint(course, season) {
  const seasons = course?.offeringSeasons ?? [];
  return seasons.length && !seasons.includes(season) ? `${course.code} is normally offered in ${seasons.join(' and ')}` : null;
}

/** Clash messages for each copy, checked against the target term AND the other copies. */
function predictClashes(copies, targetOfferings) {
  const all = [...targetOfferings, ...copies];
  return copies.map((c) => c.groups.flatMap((g) => findConflicts(g, c, all).map((x) => `${typeName(g.type)} ${g.groupNumber}: ${x.message}`)));
}

const byCode = (a, b) => a.course.code.localeCompare(b.course.code, undefined, { numeric: true });

/**
 * The preview before copying.
 *   GET /api/offerings/copy-preview?from=<sourceTermId>&to=<targetTermId>
 * Every offering of the source term, with: already in the target (it will be skipped), the season hint, and the
 * clashes the copy would have in the target term.
 */
export const copyPreview = asyncHandler(async (req, res) => {
  const { from, to } = await loadCopyTerms(req.query.from, req.query.to);
  const [sources, targets] = await Promise.all([
    CourseOffering.find({ term: from._id }).populate('course', 'code name offeringSeasons').lean(),
    loadTermOfferings(to._id),
  ]);
  sources.sort(byCode);
  const inTarget = new Set(targets.map((o) => String(o.course?._id ?? o.course)));
  const toCopy = sources.filter((o) => !inTarget.has(String(o.course._id)));
  const clashes = predictClashes(toCopy.map((o) => copyOf(o, to._id)), targets);
  const clashBySource = new Map(toCopy.map((o, i) => [String(o._id), clashes[i]]));

  res.json({
    source: termSummary(from),
    target: termSummary(to),
    items: sources.map((o) => ({
      _id: o._id,
      course: { _id: o.course._id, code: o.course.code, name: o.course.name },
      isPublished: o.isPublished,
      groupCounts: countGroups(o.groups),
      alreadyInTarget: inTarget.has(String(o.course._id)),
      seasonHint: seasonHint(o.course, to.season),
      conflicts: clashBySource.get(String(o._id)) ?? [],
    })),
  });
});

/**
 * Copies the selected offerings into the target term as DRAFTS.
 *   POST /api/offerings/copy   { fromTermId, toTermId, offeringIds: [source offering ids] }
 * An offering whose course already has an offering in the target is SKIPPED, never overwritten (also when someone
 * else creates it at the same moment). Clashes are not blocked: they are reported here and stay marked on the
 * offering page until fixed, because the admin must review and publish the copies anyway.
 * Returns 201 { source, target, copied: [{ _id, course }], skipped: [{ course, reason }], conflicts: [{ offeringId, course, message }] }
 */
export const copyOfferings = asyncHandler(async (req, res) => {
  const body = req.body ?? {};
  const { from, to } = await loadCopyTerms(body.fromTermId, body.toTermId);
  const ids = [...new Set((Array.isArray(body.offeringIds) ? body.offeringIds : []).map(String))];
  if (ids.length === 0) throw new ApiError(400, 'Select at least one offering to copy');

  const sources = await CourseOffering.find({ _id: { $in: ids }, term: from._id }).populate('course', 'code name').lean();
  if (sources.length !== ids.length) throw new ApiError(400, `Some of the selected offerings are not in ${from.name}`);
  sources.sort(byCode);

  const targets = await loadTermOfferings(to._id);
  const inTarget = new Set(targets.map((o) => String(o.course?._id ?? o.course)));
  const skipped = [];
  const copied = [];
  for (const source of sources) {
    if (inTarget.has(String(source.course._id))) {
      skipped.push({ course: source.course.code, reason: `already in ${to.name}` });
      continue;
    }
    const copy = copyOf(source, to._id);
    try {
      await CourseOffering.create({ ...copy, course: copy.course._id });
      copied.push({ _id: copy._id, course: copy.course.code });
    } catch (err) {
      if (err.code !== 11000) throw err;
      skipped.push({ course: source.course.code, reason: `already in ${to.name}` }); // created by someone else just now
    }
  }

  // the clashes the new drafts have in the target term, now that they are saved
  const after = await loadTermOfferings(to._id);
  const copiedIds = new Set(copied.map((c) => String(c._id)));
  const conflicts = after
    .filter((o) => copiedIds.has(String(o._id)))
    .sort(byCode)
    .flatMap((o) => o.groups.flatMap((g) => findConflicts(g, o, after).map((x) => ({ offeringId: o._id, course: o.course.code, message: `${typeName(g.type)} ${g.groupNumber}: ${x.message}` }))));

  res.status(201).json({ source: termSummary(from), target: termSummary(to), copied, skipped, conflicts });
});