import mongoose from 'mongoose';
import {
  Course, CourseOffering, PREFERENCE_KEYS, ScheduleTemplate, SchedulingPreference, StudentSchedule, SWAP_STATUSES, SwapRequest, Term, User,
} from '../models/index.js';
import { DAYS, GUC_SLOTS, MAJORS, NORMAL_WORKFLOW_STATUSES, ROLES, SLOT_TYPES, STUDENT_TYPES, TIME_REGEX } from '../constants/enums.js';
import { ApiError } from '../utils/ApiError.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { escapeRegex, paging, studentSearch, toArray } from '../utils/query.js';
import { createNotification, NOTIFICATION_TYPES } from '../utils/notify.js';
import { notifyNewChains } from './m08-swap-chains.controller.js';

/**
 * MODULE 8: Schedule Templates & Preferences.
 * Slice 1 (req 28): create a standard schedule template, list templates, open one, and the
 * options (terms + published offerings) the create form picks from.
 * Slice 2 (req 29): update a template; students who follow it move with it (schedules + seats).
 * Req 30 assigns students to a template, req 34 shows a normal student the groups they could swap into, and
 * req 57 lets an advising student submit their scheduling preferences.
 * Rule for both: lectures can be shared, but each study group has its OWN tutorial and lab groups.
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

/**
 * Tutorial and lab groups already used by OTHER templates of the term: Map(groupId -> { _id, studyGroup: "7CS2" }).
 * Lectures are left out on purpose: one lecture group is shared by all study groups of a semester.
 */
async function groupOwners(termId, excludeIds = []) {
  const filter = { term: termId };
  if (excludeIds.length) filter._id = { $nin: excludeIds };
  const templates = await ScheduleTemplate.find(filter).select('studyGroup entries.tutorialGroup entries.labGroup').lean();
  const owners = new Map();
  for (const t of templates) {
    for (const e of t.entries) {
      for (const gid of [e.tutorialGroup, e.labGroup]) if (gid) owners.set(String(gid), { _id: t._id, studyGroup: t.studyGroup });
    }
  }
  return owners;
}

/** "CSEN 701 tutorial 4", for messages. */
async function groupName(offeringId, groupId) {
  const offering = await CourseOffering.findById(offeringId).populate('course', 'code');
  const group = offering?.groups.id(groupId);
  return group ? `${offering.course.code} ${group.type} ${group.groupNumber}` : 'a group';
}

/** 409 when a chosen tutorial or lab group already belongs to another template of the term (not counting `excludeIds`). */
export async function assertOwnGroups(termId, entries, excludeIds = []) {
  const owners = await groupOwners(termId, excludeIds);
  for (const e of entries) {
    for (const field of ['tutorialGroup', 'labGroup']) {
      const owner = e[field] && owners.get(String(e[field]));
      if (!owner) continue;
      throw new ApiError(409, `${await groupName(e.offering, e[field])} is already used by ${owner.studyGroup}. Each study group needs its own tutorial and lab groups`);
    }
  }
}

/** Map(templateId -> number of students whose schedule follows it). */
async function studentCounts(templateIds) {
  const rows = await StudentSchedule.aggregate([
    { $match: { template: { $in: templateIds } } },
    { $group: { _id: '$template', count: { $sum: 1 } } },
  ]);
  return new Map(rows.map((r) => [String(r._id), r.count]));
}

/**
 * Takes `n` seats in one group ATOMICALLY: the update only matches while the group still has n free seats
 * (and its capacity is what we read), so two coordinators or advisors can never take the same last seat.
 * Returns false when the seats are no longer there.
 */
export async function takeSeats(offeringId, group, n) {
  const { modifiedCount } = await CourseOffering.updateOne(
    { _id: offeringId, groups: { $elemMatch: { _id: group._id, maxCapacity: group.maxCapacity, assignedCount: { $lte: group.maxCapacity - n } } } },
    { $inc: { 'groups.$.assignedCount': n } }
  );
  return modifiedCount === 1;
}

/** Gives `n` seats back to a group (atomic, and never below zero). */
export async function releaseSeats(offeringId, groupId, n) {
  const { modifiedCount } = await CourseOffering.updateOne(
    { _id: offeringId, groups: { $elemMatch: { _id: groupId, assignedCount: { $gte: n } } } },
    { $inc: { 'groups.$.assignedCount': -n } }
  );
  if (modifiedCount !== 1) console.warn(`Module 8: could not release ${n} seat(s) of group ${groupId} in offering ${offeringId}`);
}

/** "offering|group" for every group a template uses -> { offering, group } */
const groupKeysOf = (entries) =>
  new Map(
    entries.flatMap((e) =>
      Object.values(FIELD_OF)
        .filter((f) => e[f])
        .map((f) => [`${e.offering}|${e[f]}`, { offering: e.offering, group: e[f] }])
    )
  );

/**
 * Net seat change per group when templates change: [{ offering, group, n }] (n > 0 = seats to take, n < 0 = to give back).
 * participants: [{ count, before, after }] = students following a template, its entries before and after.
 * Netting matters for swaps: 7CS1 leaving tutorial 1 while 7CS3 joins it only needs the difference.
 */
function seatChanges(participants) {
  const net = new Map();
  const add = (key, v, n) => {
    const cur = net.get(key) ?? { ...v, n: 0 };
    cur.n += n;
    net.set(key, cur);
  };
  for (const { count, before, after } of participants) {
    if (!count) continue;
    const b = groupKeysOf(before);
    const a = groupKeysOf(after);
    for (const [k, v] of a) if (!b.has(k)) add(k, v, count);
    for (const [k, v] of b) if (!a.has(k)) add(k, v, -count);
  }
  return [...net.values()].filter((c) => c.n !== 0);
}

/** A template entry as plain ids (the shape validateEntries() takes, and what a template stores). */
const plainEntry = (e) => ({
  offering: e.offering,
  course: e.course,
  lectureGroup: e.lectureGroup ?? null,
  tutorialGroup: e.tutorialGroup ?? null,
  labGroup: e.labGroup ?? null,
});

/** A template with its courses and chosen groups spelled out (sessions, rooms, seats) for the UI. */
export async function presentTemplate(id) {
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

  const studentCount = await StudentSchedule.countDocuments({ template: template._id });
  return { ...template, term: termSummary(template.term), entries, studentCount };
}

// ---------------------------------------------------------------- GET /api/templates/options   (req 28 form)

/**
 * What the create form can pick from:
 *   GET /api/templates/options?term=<termId>&major=CS&semester=7&exclude=<templateId being edited>
 *   - terms      every term (newest first), for the term picker
 *   - term       the chosen term (the current one by default)
 *   - offerings  the term's PUBLISHED offerings with all their groups and remaining seats.
 *                `eligible` is true when Module 7 marked the offering for this major + semester;
 *                eligible ones come first, but any published offering may be used (e.g. an elective).
 *                A tutorial/lab group already used by another template has `usedBy: "7CS2"`, plus `ownerBusy`
 *                (the owner's other class times) and `ownerStudents`, so the edit pop-up only offers possible swaps.
 */
export const getTemplateOptions = asyncHandler(async (req, res) => {
  const term = await resolveTerm(req.query.term);
  const { major } = req.query;
  const semester = Number(req.query.semester);
  const exclude = isId(req.query.exclude) ? req.query.exclude : null;

  const [terms, offerings, used, allOfTerm, otherTemplates] = await Promise.all([
    Term.find().sort({ termStart: -1 }),
    CourseOffering.find({ term: term._id, isPublished: true }).populate('course', 'code name creditHours').lean(),
    groupOwners(term._id, exclude ? [exclude] : []),
    CourseOffering.find({ term: term._id }).select('groups._id groups.sessions').lean(),
    ScheduleTemplate.find({ term: term._id, ...(exclude && { _id: { $ne: exclude } }) }).select('entries').lean(),
  ]);

  // For swapping (req 29): each owned tutorial/lab group carries its owner's busy times (the owner's OTHER classes)
  // and how many students follow the owner, so the UI only offers swaps the owner can really take.
  const sessionsById = new Map(allOfTerm.flatMap((o) => o.groups.map((g) => [String(g._id), g.sessions])));
  const counts = await studentCounts(otherTemplates.map((t) => t._id));
  const ownerInfo = new Map(); // groupId -> { busy, students }
  for (const t of otherTemplates) {
    const ids = t.entries.flatMap((e) => [e.lectureGroup, e.tutorialGroup, e.labGroup]).filter(Boolean).map(String);
    for (const e of t.entries) {
      for (const gid of [e.tutorialGroup, e.labGroup].filter(Boolean).map(String)) {
        const busy = ids.filter((x) => x !== gid).flatMap((x) => sessionsById.get(x) ?? []);
        ownerInfo.set(gid, { busy, students: counts.get(String(t._id)) ?? 0 });
      }
    }
  }

  const items = offerings
    .filter((o) => o.course)
    .map((o) => ({
      _id: o._id,
      course: o.course,
      eligible: Boolean(major && semester) && o.eligibleGroups.some((g) => g.major === major && g.semester === semester),
      groups: o.groups
        .map((g) => ({
          _id: g._id,
          type: g.type,
          groupNumber: g.groupNumber,
          sessions: g.sessions,
          maxCapacity: g.maxCapacity,
          assignedCount: g.assignedCount,
          remainingCapacity: g.maxCapacity - g.assignedCount,
          usedBy: used.get(String(g._id))?.studyGroup ?? null,
          ownerBusy: used.has(String(g._id)) ? ownerInfo.get(String(g._id))?.busy ?? [] : undefined,
          ownerStudents: used.has(String(g._id)) ? ownerInfo.get(String(g._id))?.students ?? 0 : undefined,
        }))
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

  const counts = await studentCounts(templates.map((t) => t._id));
  const items = templates.map((t) => ({
    _id: t._id,
    studyGroup: t.studyGroup,
    major: t.major,
    semester: t.semester,
    groupNumber: t.groupNumber,
    isPublished: t.isPublished,
    courseCodes: t.entries.map((e) => e.course?.code).filter(Boolean).sort(),
    studentCount: counts.get(String(t._id)) ?? 0,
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

// ---------------------------------------------------------------- taking a group another study group owns (reqs 28/29)

/**
 * Each study group owns its tutorial/lab groups, so a template can only use another group's one by TAKING it, and the
 * owner always gets a replacement of the same course and part:
 *  - the group this template has SAVED for that course part (an exchange, when editing), or
 *  - a FREE group the coordinator confirmed (when creating, or for a course this template did not have yet).
 * takes: [{ offering, field: 'tutorialGroup' | 'labGroup', replacement? }]
 * Returns `others` (the owners' templates after the move) and `moves` (for the message), after checking that every
 * owner's timetable still works and that no tutorial/lab ends up with two owners. Called only when takes are sent,
 * so plain create/edit never runs this code.
 */
async function planTakes({ termId, entries, takes, selfId = null, selfSaved = [] }) {
  const takeByKey = new Map(takes.map((t) => [`${t?.offering}|${t?.field}`, t]));
  const owners = await groupOwners(termId, selfId ? [selfId] : []);
  const byOwner = new Map(); // ownerId -> { studyGroup, list: [{ offering, field, take, give }] }
  const usedHere = new Set(entries.flatMap((e) => [e.tutorialGroup, e.labGroup]).filter(Boolean).map(String));

  for (const e of entries) {
    for (const field of ['tutorialGroup', 'labGroup']) {
      const owner = e[field] && owners.get(String(e[field]));
      if (!owner) continue;
      const name = await groupName(e.offering, e[field]);
      const take = takeByKey.get(`${e.offering}|${field}`);
      if (!take) {
        throw new ApiError(409, `${name} is already used by ${owner.studyGroup}. Each study group needs its own tutorial and lab groups`);
      }
      // What the owner gets instead: our saved group of this course part (exchange), else the confirmed free group
      let give = selfSaved.find((x) => String(x.offering) === String(e.offering))?.[field] ?? null;
      if (!give) {
        if (!isId(take.replacement)) throw new ApiError(400, `Choose a free group for ${owner.studyGroup} to move to instead of ${name}`);
        const offering = await CourseOffering.findById(e.offering);
        const repl = offering?.groups.id(take.replacement);
        const takenGroup = offering?.groups.id(e[field]);
        if (!repl || repl.type !== takenGroup.type) throw new ApiError(400, `The replacement for ${owner.studyGroup} must be another ${takenGroup.type} group of the same course`);
        if (owners.has(String(repl._id)) || usedHere.has(String(repl._id))) {
          throw new ApiError(409, `${await groupName(e.offering, repl._id)} is no longer free, so ${owner.studyGroup} cannot move there`);
        }
        give = repl._id;
      }
      const item = byOwner.get(String(owner._id)) ?? { studyGroup: owner.studyGroup, list: [] };
      item.list.push({ offering: e.offering, field, take: e[field], give });
      byOwner.set(String(owner._id), item);
    }
  }

  const others = [];
  const moves = [];
  for (const [ownerId, { studyGroup, list }] of byOwner) {
    const doc = await ScheduleTemplate.findById(ownerId);
    const before = doc.entries.map((x) => plainEntry(x.toObject()));
    const after = before.map((x) => {
      const move = list.find((s) => String(s.offering) === String(x.offering) && String(x[s.field]) === String(s.take));
      return move ? { ...x, [move.field]: move.give } : x;
    });
    try {
      await validateEntries(termId, after);
    } catch (err) {
      throw new ApiError(409, `This would break ${studyGroup}'s timetable: ${err.message}`);
    }
    others.push({ doc, studyGroup, before, after, count: await StudentSchedule.countDocuments({ template: doc._id }) });
    for (const m of list) {
      const offering = await CourseOffering.findById(m.offering);
      const g = offering.groups.id(m.give);
      moves.push({ studyGroup, type: g.type, groupNumber: g.groupNumber });
    }
  }

  // No tutorial/lab may end up with two owners (this template, the owners, everyone else)
  const involved = [...(selfId ? [selfId] : []), ...others.map((o) => o.doc._id)];
  await assertOwnGroups(termId, entries, involved);
  for (const o of others) await assertOwnGroups(termId, o.after, involved);
  const seen = new Map();
  for (const [label, list] of [['this template', entries], ...others.map((o) => [o.studyGroup, o.after])]) {
    for (const gid of list.flatMap((x) => [x.tutorialGroup, x.labGroup]).filter(Boolean).map(String)) {
      if (seen.has(gid) && seen.get(gid) !== label) throw new ApiError(409, `${seen.get(gid)} and ${label} would share a group. Pick another one`);
      seen.set(gid, label);
    }
  }
  return { others, moves };
}

/**
 * Saves template changes and moves the students who follow them, so that nothing is left half-done:
 * seats are taken where the NET change is positive (atomic, refused if full), then the owners' templates and this one
 * are saved, then the students' schedules follow, then freed seats are given back. On a failure before the saves are
 * done, taken seats are released and saved templates are put back.
 * self: { count, before, after } for the template being saved; saveSelf() saves it and returns the document.
 */
async function applyTemplateChanges({ self, others, saveSelf }) {
  const changes = seatChanges([self, ...others]);
  const taken = [];
  const savedOthers = [];
  let saved;
  try {
    for (const c of changes.filter((x) => x.n > 0)) {
      const doc = await CourseOffering.findById(c.offering);
      const g = doc.groups.id(c.group);
      if (!(await takeSeats(c.offering, g, c.n))) {
        const fresh = (await CourseOffering.findById(c.offering)).groups.id(c.group);
        const free = Math.max(0, fresh.maxCapacity - fresh.assignedCount);
        throw new ApiError(409, `${await groupName(c.offering, c.group)} has ${free} seat${free === 1 ? '' : 's'} left, but ${c.n} more student${c.n === 1 ? '' : 's'} would need it`);
      }
      taken.push(c);
    }
    for (const o of others) {
      o.doc.set({ entries: o.after });
      await o.doc.save();
      savedOthers.push(o);
    }
    saved = await saveSelf();
  } catch (err) {
    for (const o of savedOthers) {
      o.doc.set({ entries: o.before });
      await o.doc.save();
    }
    for (const c of taken) await releaseSeats(c.offering, c.group, c.n);
    throw err;
  }

  // Students follow their template (only when its groups really changed), then freed seats go back
  for (const p of [{ id: saved._id, ...self }, ...others.map((o) => ({ id: o.doc._id, ...o }))]) {
    const changed = seatChanges([{ count: 1, before: p.before, after: p.after }]).length > 0;
    if (!p.count || !changed) continue;
    await StudentSchedule.updateMany(
      { template: p.id },
      { $set: { entries: p.after.map((e) => ({ ...plainEntry(e), isMandatory: false })) }, $inc: { version: 1 } }
    );
  }
  for (const c of changes.filter((x) => x.n < 0)) await releaseSeats(c.offering, c.group, -c.n);
  return saved;
}

/** takes from the body (`swaps` is the older name used by the edit pop-up) */
const takesOf = (body) => (Array.isArray(body.takes) ? body.takes : Array.isArray(body.swaps) ? body.swaps : []);

// ---------------------------------------------------------------- POST /api/templates   (req 28)

/**
 * Body: { term, major, semester, groupNumber, isPublished?, entries: [{ offering, lectureGroup, tutorialGroup, labGroup }],
 *         takes?: [{ offering, field, replacement }] }
 * The course of each entry and the "7CS3" label are filled in here, never trusted from the client.
 * Creating a template takes NO seats: seats are taken when students are assigned to it (req 30). Only when it takes a
 * group another study group owns do that group's students move (to the confirmed free replacement).
 */
export const createTemplate = asyncHandler(async (req, res) => {
  const header = await validateHeader(req.body);
  await assertUniqueGroup(header);
  const entries = await validateEntries(header.term._id, req.body.entries);
  const takes = takesOf(req.body);
  const fields = {
    term: header.term._id,
    major: header.major,
    semester: header.semester,
    groupNumber: header.groupNumber,
    studyGroup: header.studyGroup,
    isPublished: req.body.isPublished === true,
    entries,
  };
  const duplicate = () => new ApiError(409, `Template ${header.studyGroup} already exists for ${header.term.name}`);

  // Plain create: only free groups
  if (takes.length === 0) {
    await assertOwnGroups(header.term._id, entries);
    let created;
    try {
      created = await ScheduleTemplate.create(fields);
    } catch (err) {
      // Two coordinators saving the same group at the same moment: the unique index catches the second one
      if (err.code === 11000) throw duplicate();
      throw err;
    }
    return res.status(201).json({ template: await presentTemplate(created._id), moves: [] });
  }

  // Create while taking groups other study groups own: they move to the confirmed free replacements
  const { others, moves } = await planTakes({ termId: header.term._id, entries, takes });
  let created;
  try {
    created = await applyTemplateChanges({
      self: { count: 0, before: [], after: entries },
      others,
      saveSelf: () => ScheduleTemplate.create(fields),
    });
  } catch (err) {
    if (err.code === 11000) throw duplicate();
    throw err;
  }
  res.status(201).json({ template: await presentTemplate(created._id), moves });
});

// ---------------------------------------------------------------- PUT /api/templates/:id   (req 29)

/**
 * Body: same as create ({ major, semester, groupNumber, isPublished, entries, takes? }). The term never changes.
 * Same checks as create, plus, while students follow the template (their StudentSchedule points to it):
 *  - major / semester / group number are locked (they ARE that group), and it cannot be unpublished
 *  - the students move with it (schedules + seats), see applyTemplateChanges
 * Taking another study group's tutorial/lab: see planTakes (an exchange with this template's saved group, or a
 * confirmed free replacement for a course the template did not have yet).
 */
export const updateTemplate = asyncHandler(async (req, res) => {
  if (!isId(req.params.id)) throw new ApiError(400, 'Invalid template id');
  const template = await ScheduleTemplate.findById(req.params.id);
  if (!template) throw new ApiError(404, 'Template not found');
  if (req.body.term && String(req.body.term) !== String(template.term)) throw new ApiError(400, 'The term of a template cannot be changed');

  const header = await validateHeader({ ...req.body, term: template.term });
  const termId = header.term._id;
  const isPublished = req.body.isPublished === undefined ? template.isPublished : req.body.isPublished === true;
  const studentCount = await StudentSchedule.countDocuments({ template: template._id });
  const followers = studentCount === 1 ? '1 student follows' : `${studentCount} students follow`; // "2 students follow 7CS1"

  if (studentCount > 0) {
    const renamed = header.major !== template.major || header.semester !== template.semester || header.groupNumber !== template.groupNumber;
    if (renamed) throw new ApiError(400, `${followers} ${template.studyGroup}, so its major, semester and group number cannot change`);
    if (!isPublished) throw new ApiError(400, `${template.studyGroup} cannot be unpublished while ${followers} it`);
  }
  await assertUniqueGroup(header, template._id);
  const entries = await validateEntries(termId, req.body.entries);
  const selfBefore = template.entries.map((x) => plainEntry(x.toObject()));

  const takes = takesOf(req.body);
  let others = [];
  let moves = [];
  if (takes.length > 0) ({ others, moves } = await planTakes({ termId, entries, takes, selfId: template._id, selfSaved: selfBefore }));
  else await assertOwnGroups(termId, entries, [template._id]);

  try {
    await applyTemplateChanges({
      self: { count: studentCount, before: selfBefore, after: entries },
      others,
      saveSelf: async () => {
        template.set({ major: header.major, semester: header.semester, groupNumber: header.groupNumber, studyGroup: header.studyGroup, isPublished, entries });
        return template.save();
      },
    });
  } catch (err) {
    if (err.code === 11000) throw new ApiError(409, `Template ${header.studyGroup} already exists for ${header.term.name}`);
    throw err;
  }

  res.json({ template: await presentTemplate(template._id), moves, swappedWith: others.map((o) => o.studyGroup) });
});

// ---------------------------------------------------------------- normal students and their study groups (req 30)

// The workflow status a normal student gets once a standard schedule group is assigned (derived, never typed in)
const SCHEDULE_ASSIGNED = NORMAL_WORKFLOW_STATUSES[0]; // 'Schedule Assigned'
const NO_GROUP = 'none'; // ?group=none -> students not in any study group this term

/**
 * GET /api/templates/students?term=&search=&major=CS,DMET&semester=5,7&group=7CS1,none&page=&limit=
 * The "Student groups" page: every active normal student with the study group they follow in the term (current term
 * by default). search = student ID, full name or GUC email; group = study group labels and/or "none".
 * Returns { items, total, page, limit, term, groups } where groups = the term's study group labels (for the filter).
 */
export const listGroupStudents = asyncHandler(async (req, res) => {
  const term = await resolveTerm(req.query.term);
  const { page, limit, skip } = paging(req.query, { defaultLimit: 20, maxLimit: 100 });

  // Which study group each student follows this term
  const schedules = await StudentSchedule.find({ term: term._id, kind: 'standard', template: { $ne: null } })
    .populate('template', 'studyGroup')
    .select('student template')
    .lean();
  const groupOf = new Map(schedules.filter((s) => s.template).map((s) => [String(s.student), s.template.studyGroup]));
  const labels = (await ScheduleTemplate.find({ term: term._id }).select('studyGroup semester major groupNumber').sort({ semester: 1, major: 1, groupNumber: 1 }).lean()).map((t) => t.studyGroup);

  const filter = {
    role: ROLES.STUDENT,
    isActive: true,
    'student.studentType': STUDENT_TYPES.NORMAL,
    ...studentSearch(req.query.search),
  };
  const majors = toArray(req.query.major);
  if (majors) filter['student.major'] = { $in: majors };
  const semesters = toArray(req.query.semester)?.map(Number).filter(Number.isInteger);
  if (semesters?.length) filter['student.currentSemester'] = { $in: semesters };
  const groups = toArray(req.query.group);
  if (groups?.length) {
    const inGroups = [...groupOf].filter(([, label]) => groups.includes(label)).map(([id]) => new mongoose.Types.ObjectId(id));
    const or = [{ _id: { $in: inGroups } }];
    if (groups.includes(NO_GROUP)) or.push({ _id: { $nin: [...groupOf.keys()].map((id) => new mongoose.Types.ObjectId(id)) } });
    filter.$and = [{ $or: or }];
  }

  const [students, total] = await Promise.all([
    User.find(filter).sort({ 'student.currentSemester': 1, 'student.major': 1, fullName: 1 }).skip(skip).limit(limit).lean(),
    User.countDocuments(filter),
  ]);

  res.json({
    items: students.map((u) => ({
      _id: u._id,
      fullName: u.fullName,
      email: u.email,
      studentId: u.student.studentId,
      major: u.student.major,
      semester: u.student.currentSemester,
      currentGroup: groupOf.get(String(u._id)) ?? null, // e.g. "7CS1", or null when not in any group this term
    })),
    total,
    page,
    limit,
    term: termSummary(term),
    groups: labels,
  });
});

/**
 * PATCH /api/templates/:id/students   Body: { studentIds: [...] }   (req 30)
 * Assigns (or reassigns) normal students to this study group. Each student's processed schedule becomes a copy of
 * the template, and they take one seat in each of its groups; a student moving from another group gives those seats
 * back. Rules:
 *  - published templates only; normal students with an active account, of the template's major and semester
 *  - all or nothing: if any group is full (net of the students leaving it) nothing changes, and the message says which
 *  - students already in this group are skipped
 * Afterwards each student's workflow status is "Schedule Assigned" and their study group label is the template's.
 */
export const assignStudents = asyncHandler(async (req, res) => {
  if (!isId(req.params.id)) throw new ApiError(400, 'Invalid template id');
  const template = await ScheduleTemplate.findById(req.params.id);
  if (!template) throw new ApiError(404, 'Template not found');
  if (!template.isPublished) throw new ApiError(400, `${template.studyGroup} is a draft. Publish it before assigning students`);

  const ids = Array.isArray(req.body.studentIds) ? [...new Set(req.body.studentIds.map(String))] : [];
  if (ids.length === 0) throw new ApiError(400, 'Choose at least one student');
  if (ids.length > 200) throw new ApiError(400, 'Assign at most 200 students at a time');
  if (ids.some((id) => !isId(id))) throw new ApiError(400, 'Invalid student id');

  const students = await User.find({ _id: { $in: ids } });
  if (students.length !== ids.length) throw new ApiError(404, 'One of the chosen students no longer exists');
  for (const u of students) {
    const s = u.student;
    if (u.role !== ROLES.STUDENT || s?.studentType !== STUDENT_TYPES.NORMAL) throw new ApiError(400, `${u.fullName} is not a normal student`);
    if (!u.isActive) throw new ApiError(400, `${u.fullName}'s account is deactivated`);
    if (s.major !== template.major || s.currentSemester !== template.semester) {
      throw new ApiError(400, `${u.fullName} is ${s.major} semester ${s.currentSemester}, but ${template.studyGroup} is for ${template.major} semester ${template.semester}`);
    }
  }

  // Their current schedules this term: who is already here, who moves from another group, who has none yet
  const existing = await StudentSchedule.find({ term: template.term, student: { $in: ids } }).populate('template', 'studyGroup');
  const scheduleOf = new Map(existing.map((s) => [String(s.student), s]));
  const moving = students.filter((u) => String(scheduleOf.get(String(u._id))?.template?._id) !== String(template._id));
  const skipped = students.length - moving.length;
  if (moving.length === 0) {
    return res.json({ template: await presentTemplate(template._id), assigned: 0, skipped, moved: [] });
  }

  // Seats: everyone takes the template's groups; students moving from another group give theirs back (net per group)
  const after = template.entries.map((x) => plainEntry(x.toObject()));
  const changes = seatChanges(
    moving.map((u) => {
      const old = scheduleOf.get(String(u._id));
      return { count: 1, before: old ? old.entries.map((x) => plainEntry(x.toObject())) : [], after };
    })
  );
  const taken = [];
  const snapshots = moving.map((u) => ({ student: u._id, before: scheduleOf.get(String(u._id))?.toObject() ?? null }));
  const now = new Date();
  let wroteSchedules = false;
  try {
    for (const c of changes.filter((x) => x.n > 0)) {
      const doc = await CourseOffering.findById(c.offering);
      const g = doc.groups.id(c.group);
      if (!(await takeSeats(c.offering, g, c.n))) {
        const fresh = (await CourseOffering.findById(c.offering)).groups.id(c.group);
        const free = Math.max(0, fresh.maxCapacity - fresh.assignedCount);
        throw new ApiError(409, `${await groupName(c.offering, c.group)} has ${free} seat${free === 1 ? '' : 's'} left, but ${c.n} more student${c.n === 1 ? '' : 's'} would need it. Nobody was assigned`);
      }
      taken.push(c);
    }

    // The processed schedule = a copy of the template (one schedule per student per term)
    wroteSchedules = true;
    await StudentSchedule.bulkWrite(
      moving.map((u) => ({
        updateOne: {
          filter: { student: u._id, term: template.term },
          update: {
            $set: {
              kind: 'standard',
              template: template._id,
              groupNumber: template.groupNumber,
              status: 'processed',
              entries: after.map((e) => ({ ...e, isMandatory: false })),
              processedAt: now,
            },
            $inc: { version: 1 },
          },
          upsert: true,
        },
      }))
    );
  } catch (err) {
    // Put every schedule back exactly as it was (raw write, so timestamps stay too), then give back the seats taken
    if (wroteSchedules) {
      for (const snap of snapshots) {
        if (snap.before) await StudentSchedule.collection.replaceOne({ _id: snap.before._id }, snap.before);
        else await StudentSchedule.deleteOne({ student: snap.student, term: template.term });
      }
    }
    for (const c of taken) await releaseSeats(c.offering, c.group, c.n);
    throw err;
  }

  await User.updateMany(
    { _id: { $in: moving.map((u) => u._id) } },
    {
      $set: {
        'student.studyGroup': template.studyGroup,
        'student.workflow.status': SCHEDULE_ASSIGNED,
        'student.workflow.blockingStep': null,
        'student.workflow.updatedAt': now,
      },
    }
  );
  for (const c of changes.filter((x) => x.n < 0)) await releaseSeats(c.offering, c.group, -c.n);

  // An open swap request was made from the old group, so it no longer makes sense (req 35-39)
  await SwapRequest.updateMany(
    { student: { $in: moving.map((u) => u._id) }, term: template.term, status: SWAP_STATUSES.OPEN },
    { $set: { status: SWAP_STATUSES.WITHDRAWN, withdrawnAt: now, withdrawnReason: `The coordinator moved you to ${template.studyGroup}` } }
  );

  res.json({
    template: await presentTemplate(template._id),
    assigned: moving.length,
    skipped,
    moved: moving
      .filter((u) => scheduleOf.get(String(u._id))?.template)
      .map((u) => ({ fullName: u.fullName, from: scheduleOf.get(String(u._id)).template.studyGroup })),
  });
});

// ---------------------------------------------------------------- GET /api/templates/swap-destinations   (req 34)

/** Student-visible group details, including whether any course section is full but not its seat counts. */
export const forStudent = (t) => ({
  _id: t._id,
  studyGroup: t.studyGroup,
  major: t.major,
  semester: t.semester,
  groupNumber: t.groupNumber,
  isFull: t.entries.some((e) => [e.lectureGroup, e.tutorialGroup, e.labGroup].some((g) => g && g.remainingCapacity <= 0)),
  entries: t.entries.map((e) => {
    const part = (g) => (g ? { _id: g._id, type: g.type, groupNumber: g.groupNumber, sessions: g.sessions } : null);
    return { offering: e.offering, course: e.course, lectureGroup: part(e.lectureGroup), tutorialGroup: part(e.tutorialGroup), labGroup: part(e.labGroup) };
  }),
});

/**
 * The swap picture of a NORMAL student this term: their schedule (null when they have no group) and the study groups
 * they could move to. A group is eligible when it is in the same term, published, of the same major and semester as
 * the student's group, not their own group, and has EXACTLY the same set of courses as the student's schedule.
 * Shared by req 34 (show the groups) and req 35 (only these can be requested).
 */
async function swapContext(studentId, term) {
  const schedule = await StudentSchedule.findOne({ student: studentId, term: term._id, kind: 'standard', template: { $ne: null } })
    .populate('template', 'major semester groupNumber studyGroup')
    .lean();
  if (!schedule?.template) return { schedule: null, eligible: [] };

  // The student's own course set: from THEIR schedule (what they actually follow)
  const mine = new Set(schedule.entries.map((e) => String(e.course)));
  const sameCourses = (t) => t.entries.length === mine.size && t.entries.every((e) => mine.has(String(e.course)));

  const candidates = await ScheduleTemplate.find({
    term: term._id,
    isPublished: true,
    major: schedule.template.major,
    semester: schedule.template.semester,
    _id: { $ne: schedule.template._id },
  })
    .select('entries.course groupNumber studyGroup')
    .sort({ groupNumber: 1 })
    .lean();
  return { schedule, eligible: candidates.filter(sameCourses) };
}

/**
 * For a NORMAL student (always the logged-in one, so students only ever see their own options):
 * the study groups they could move to in a whole-schedule swap, each with its full weekly schedule.
 * Returns { term: { ...name, swapDeadline, swapOpen }, current, groups } (current = null when the student has no group yet).
 */
export const getSwapDestinations = asyncHandler(async (req, res) => {
  const term = await resolveTerm();
  const termInfo = { ...termSummary(term), swapDeadline: term.swapDeadline, swapOpen: swapOpen(term) };

  const { schedule, eligible } = await swapContext(req.user._id, term);
  if (!schedule) return res.json({ term: termInfo, current: null, groups: [] });

  const [current, ...groups] = await Promise.all([schedule.template._id, ...eligible.map((t) => t._id)].map((id) => presentTemplate(id)));
  res.json({ term: termInfo, current: forStudent(current), groups: groups.filter(Boolean).map(forStudent) });
});

// ---------------------------------------------------------------- /api/templates/swap-requests   (reqs 35, 38, 39)

/** Swaps are allowed until the end of the term's swap deadline day. */
const swapOpen = (term) => {
  if (!term.swapDeadline) return true;
  const end = new Date(term.swapDeadline);
  end.setUTCHours(23, 59, 59, 999);
  return Date.now() <= end.getTime();
};

const setWorkflow = (studentIds, status, blockingStep = null) =>
  User.updateMany(
    { _id: { $in: studentIds } },
    { $set: { 'student.workflow.status': status, 'student.workflow.blockingStep': blockingStep, 'student.workflow.updatedAt': new Date() } }
  );

/** After the swap deadline, every Open request of the term becomes Expired (and its student's status follows). */
async function expireOverdue(term) {
  if (swapOpen(term)) return;
  const overdue = await SwapRequest.find({ term: term._id, status: SWAP_STATUSES.OPEN }).select('student').lean();
  if (overdue.length === 0) return;
  await SwapRequest.updateMany(
    { _id: { $in: overdue.map((r) => r._id) }, status: SWAP_STATUSES.OPEN },
    { $set: { status: SWAP_STATUSES.EXPIRED, expiredAt: new Date() } }
  );
  await setWorkflow(overdue.map((r) => r.student), 'Swap Expired');
}

/** What the student sees of one of their requests (req 38). */
async function presentSwapRequests(requests) {
  const courseIds = [...new Set(requests.flatMap((r) => r.currentEntries.map((e) => String(e.course))))];
  const offeringIds = [...new Set(requests.flatMap((r) => r.currentEntries.map((e) => String(e.offering))))];
  const [courses, offerings] = await Promise.all([
    Course.find({ _id: { $in: courseIds } }).select('code name').lean(),
    CourseOffering.find({ _id: { $in: offeringIds } }).select('groups').lean(),
  ]);
  const courseById = new Map(courses.map((c) => [String(c._id), c]));
  const groupById = new Map(offerings.flatMap((o) => o.groups.map((g) => [String(g._id), g])));
  const part = (gid) => {
    const g = gid && groupById.get(String(gid));
    return g ? { type: g.type, groupNumber: g.groupNumber, sessions: g.sessions.map(({ day, startTime, endTime, room }) => ({ day, startTime, endTime, room })) } : null;
  };

  return requests.map((r) => ({
    _id: r._id,
    status: r.status,
    currentGroup: { studyGroup: r.currentGroup.studyGroup, groupNumber: r.currentGroup.groupNumber },
    desiredGroups: r.desiredGroups.map((g) => ({ studyGroup: g.studyGroup, groupNumber: g.groupNumber })),
    // The schedule they had when they asked (req 35: auto-filled, never edited)
    currentSchedule: r.currentEntries.map((e) => ({
      course: courseById.get(String(e.course)) ?? { code: '?', name: 'Deleted course' },
      lectureGroup: part(e.lectureGroup),
      tutorialGroup: part(e.tutorialGroup),
      labGroup: part(e.labGroup),
    })),
    submittedAt: r.createdAt,
    withdrawnAt: r.withdrawnAt,
    withdrawnReason: r.withdrawnReason,
    expiredAt: r.expiredAt,
    completedAt: r.completedAt,
    canWithdraw: r.status === SWAP_STATUSES.OPEN,
  }));
}

/**
 * GET /swap-requests/me (req 38): the logged-in normal student's swap requests this term, newest first, with their
 * group details and statuses (Open, Completed, Withdrawn, Expired). Open requests past the deadline are expired first.
 */
export const getMySwapRequests = asyncHandler(async (req, res) => {
  const term = await resolveTerm();
  await expireOverdue(term);
  const requests = await SwapRequest.find({ student: req.user._id, term: term._id }).sort({ createdAt: -1 }).lean();
  res.json({
    term: { ...termSummary(term), swapDeadline: term.swapDeadline, swapOpen: swapOpen(term) },
    items: await presentSwapRequests(requests),
    hasOpenRequest: requests.some((r) => r.status === SWAP_STATUSES.OPEN),
  });
});

/**
 * POST /swap-requests { desiredGroups: [templateId, ...] } (req 35).
 * Rules: before the swap deadline; the student follows a PROCESSED standard schedule this term; at most one Open
 * request; every desired group is one of the student's eligible groups (req 34). The current group and the complete
 * current schedule are copied by the server from the processed schedule: nothing about them comes from the browser.
 */
export const createSwapRequest = asyncHandler(async (req, res) => {
  const created = await createSwapRequestFor(req.user, req.body?.desiredGroups);
  const [item] = await presentSwapRequests([created.toObject()]);
  res.status(201).json({ request: item });
});

/**
 * The read-only checks of a swap request (req 35), in the same order as before: before the swap deadline; at least one
 * valid group id; the student is in a group with a PROCESSED standard schedule; no Open request already; every desired
 * group is eligible (req 34). Throws the same ApiErrors; returns { term, schedule, eligibleById, desiredIds }.
 * It never writes (the assistant uses it to check a proposal); createSwapRequestFor expires overdue requests first.
 */
export async function swapRequestChecks(user, rawDesired, term = null) {
  term = term ?? (await resolveTerm());
  if (!swapOpen(term)) throw new ApiError(403, 'The swap deadline has passed, so swap requests can no longer be submitted');

  const raw = rawDesired;
  if (!Array.isArray(raw) || raw.length === 0) throw new ApiError(400, 'Choose at least one desired group');
  const desiredIds = [...new Set(raw.map(String))];
  if (desiredIds.some((id) => !isId(id))) throw new ApiError(400, 'Invalid group');

  const { schedule, eligible } = await swapContext(user._id, term);
  if (!schedule) throw new ApiError(400, "You're not in a study group yet, so there is nothing to swap");
  if (schedule.status !== 'processed') throw new ApiError(400, 'Your schedule is not processed yet, so it cannot be swapped');

  if (await SwapRequest.exists({ student: user._id, term: term._id, status: SWAP_STATUSES.OPEN })) {
    throw new ApiError(409, 'You already have an open swap request. Withdraw it first to send a new one');
  }

  const eligibleById = new Map(eligible.map((t) => [String(t._id), t]));
  const notEligible = desiredIds.filter((id) => !eligibleById.has(id));
  if (notEligible.length) {
    if (notEligible.includes(String(schedule.template._id))) throw new ApiError(400, `${schedule.template.studyGroup} is your own group`);
    throw new ApiError(400, 'You can only choose groups with exactly your courses in your major and semester');
  }
  return { term, schedule, eligibleById, desiredIds };
}

/**
 * POST /swap-requests as a plain function (the handler above and the assistant's confirmed send_swap_request action
 * both use it): expires overdue requests, runs swapRequestChecks, creates the Open request, sets the workflow to
 * "Swap Request Open" and notifies the student. Returns the created SwapRequest document.
 */
export async function createSwapRequestFor(user, rawDesired) {
  const term = await resolveTerm();
  await expireOverdue(term);
  const { schedule, eligibleById, desiredIds } = await swapRequestChecks(user, rawDesired, term);

  const courses = await Course.find({ _id: { $in: schedule.entries.map((e) => e.course) } }).select('code').lean();
  const group = (t) => ({ template: t._id, studyGroup: t.studyGroup, groupNumber: t.groupNumber });

  let created;
  try {
    created = await SwapRequest.create({
      student: user._id,
      term: term._id,
      schedule: schedule._id,
      currentGroup: group(schedule.template),
      currentEntries: schedule.entries.map(({ offering, course, lectureGroup, tutorialGroup, labGroup }) => ({ offering, course, lectureGroup, tutorialGroup, labGroup })),
      courseCodes: courses.map((c) => c.code).sort(),
      desiredGroups: desiredIds.map((id) => group(eligibleById.get(id))).sort((a, b) => a.groupNumber - b.groupNumber),
    });
  } catch (err) {
    // Two submissions at the same moment: the unique index on (student, term, Open) lets only one through
    if (err.code === 11000) throw new ApiError(409, 'You already have an open swap request. Withdraw it first to send a new one');
    throw err;
  }
  await setWorkflow([user._id], 'Swap Request Open', 'Waiting for a student in a desired group to accept the swap');
  await createNotification({
    userId: user._id,
    type: NOTIFICATION_TYPES.SWAP_REQUEST_OPEN,
    title: 'Swap request sent',
    message: `Your request to move from ${created.currentGroup.studyGroup} to ${created.desiredGroups.map((g) => g.studyGroup).join(', ')} is open.`,
    link: '/swap-groups',
  }).catch(() => {}); // a failed notification never undoes the request
  await notifyNewChains(term._id, user).catch(() => {}); // tell the students a new swap chain just became possible
  return created;
}

/**
 * PATCH /swap-requests/:id/withdraw (req 39): the logged-in student withdraws their OWN Open request.
 * Completed, withdrawn or expired requests can't be withdrawn. The status change is conditional, so a request that
 * is completed (req 37) at the same moment can't also be withdrawn.
 */
export const withdrawSwapRequest = asyncHandler(async (req, res) => {
  const updated = await withdrawSwapRequestFor(req.user, req.params.id);
  const [item] = await presentSwapRequests([updated]);
  res.json({ request: item });
});

/**
 * PATCH /swap-requests/:id/withdraw as a plain function (the handler above and the assistant's confirmed
 * withdraw_swap_request action both use it): expires overdue requests, then withdraws the student's OWN Open request
 * (conditional update) and sets the workflow to "Swap Withdrawn". Returns the updated request (lean).
 */
export async function withdrawSwapRequestFor(user, requestId) {
  if (!isId(requestId)) throw new ApiError(400, 'Invalid swap request');
  const term = await resolveTerm();
  await expireOverdue(term);

  const request = await SwapRequest.findOne({ _id: requestId, student: user._id }).lean();
  if (!request) throw new ApiError(404, 'Swap request not found'); // also for someone else's request: never reveal it exists
  if (request.status !== SWAP_STATUSES.OPEN) {
    throw new ApiError(409, `This request is ${request.status.toLowerCase()}, so it can't be withdrawn`);
  }

  const updated = await SwapRequest.findOneAndUpdate(
    { _id: request._id, status: SWAP_STATUSES.OPEN },
    { $set: { status: SWAP_STATUSES.WITHDRAWN, withdrawnAt: new Date() } },
    { new: true }
  ).lean();
  if (!updated) throw new ApiError(409, 'This request is no longer open, so it can\'t be withdrawn');
  await setWorkflow([user._id], 'Swap Withdrawn');
  return updated;
}

// ---------------------------------------------------------------- swap requests I can accept   (reqs 36, 37)

const sameId = (a, b) => String(a?._id ?? a) === String(b?._id ?? b);

/** The sorted course-code set of a schedule's entries ("CSEN 701,CSEN 703"). */
async function courseCodesOf(entries, session = null) {
  const courses = await Course.find({ _id: { $in: entries.map((e) => e.course) } }).select('code').session(session).lean();
  return courses.map((c) => c.code).sort().join(',');
}

/** A normal student's processed standard schedule this term, with its template (null when there is none). */
const processedScheduleOf = (studentId, term, session = null) =>
  StudentSchedule.findOne({ student: studentId, term: term._id, kind: 'standard', template: { $ne: null }, status: 'processed' })
    .populate('template', 'studyGroup groupNumber')
    .session(session);

/**
 * GET /swap-requests/available (req 36): the open swap requests the logged-in normal student could accept.
 * Only two-way matches are shown: the request asks for MY current group AND the requester's group is one of the groups
 * I asked for in my own open request. With no open request of my own we don't know what I want, so nothing is shown
 * (`needsOwnRequest: true` tells the page to ask for one first). We also need the exact same course-code set, the same
 * term, and both schedules processed. The requester's identity is never sent: only their group, its complete weekly
 * schedule and their desired groups.
 */
export const getAvailableSwapRequests = asyncHandler(async (req, res) => {
  const term = await resolveTerm();
  await expireOverdue(term);
  const termInfo = { ...termSummary(term), swapDeadline: term.swapDeadline, swapOpen: swapOpen(term) };
  const found = await availableSwapsFor(req.user, term);
  res.json({ term: termInfo, ...found });
});

/** The current term's swap state (read-only): { term, open, deadline }. For the assistant's swap tools. */
export async function swapTermState() {
  const term = await resolveTerm();
  return { term, open: swapOpen(term), deadline: term.swapDeadline ?? null };
}

/**
 * The matching part of GET /swap-requests/available as a plain function (read-only; the handler expires overdue
 * requests first): -> { items } (no processed schedule), { items: [], needsOwnRequest: true } or
 * { items, needsOwnRequest: false }. Items never carry the requester's identity.
 */
export async function availableSwapsFor(user, term) {
  const mine = await processedScheduleOf(user._id, term);
  if (!mine) return { items: [] };
  const myOpen = await SwapRequest.findOne({ student: user._id, term: term._id, status: SWAP_STATUSES.OPEN }).lean();
  if (!myOpen) return { items: [], needsOwnRequest: true };
  const myCodes = await courseCodesOf(mine.entries);

  const candidates = await SwapRequest.find({
    term: term._id,
    status: SWAP_STATUSES.OPEN,
    student: { $ne: user._id },
    'desiredGroups.template': mine.template._id, // they want my group
    'currentGroup.template': { $in: myOpen.desiredGroups.map((g) => g.template) }, // and I want theirs
  })
    .sort({ createdAt: 1 })
    .lean();

  const items = [];
  for (const r of candidates) {
    // Re-check against the requester's LIVE schedule: still in that group, still processed, same courses as mine
    const theirs = await processedScheduleOf(r.student, term);
    if (!theirs || !sameId(theirs.template._id, r.currentGroup.template)) continue;
    if ((await courseCodesOf(theirs.entries)) !== myCodes) continue;

    const group = await presentTemplate(theirs.template._id);
    items.push({
      _id: r._id,
      fromGroup: { studyGroup: r.currentGroup.studyGroup, groupNumber: r.currentGroup.groupNumber },
      desiredGroups: r.desiredGroups.map((g) => ({ studyGroup: g.studyGroup, groupNumber: g.groupNumber })),
      yourGroup: { studyGroup: mine.template.studyGroup, groupNumber: mine.template.groupNumber },
      schedule: group ? forStudent(group).entries : [], // the requester's group's complete weekly schedule
      submittedAt: r.createdAt,
    });
  }
  return { items, needsOwnRequest: false };
}

/**
 * POST /swap-requests/:id/complete (req 37): the logged-in normal student accepts an open swap request and the two
 * students exchange groups. Immediately before completing, everything is checked again: the deadline, the request is
 * still Open, my group is still one of its desired groups, I have my own open request that asks for their group (a
 * two-way match; that request is completed too), both schedules are processed in the same term with the exact
 * same course-code set, and the requester is still in the group they asked from. Then, in ONE transaction, the request
 * becomes Completed (only if it is still Open, so only the first valid completion wins) and both schedules swap their
 * group, every lecture, tutorial and lab slot. Nothing else changes (the registered courses stay the same).
 * Seats need no change: each group loses one student and gains one.
 */
export const completeSwapRequest = asyncHandler(async (req, res) => {
  res.json(await completeSwapRequestFor(req.user, req.params.id));
});

/**
 * Every check POST /swap-requests/:id/complete makes before completing (req 37), in the same order with the same errors:
 * the request exists in this term, is not my own and is still Open; my schedule is processed and my group is one it asked
 * for; the requester is still in the group they asked from; I have my own Open request asking for their group (two-way);
 * both have the exact same course-code set. Read-only. Inside the transaction it gets the session; the assistant's
 * accept_swap recheck calls it without one. -> { request, mine, theirs, myRequest }
 */
export async function completeSwapChecks(user, requestId, term, session = null) {
  if (!isId(requestId)) throw new ApiError(400, 'Invalid swap request');
  const request = await SwapRequest.findById(requestId).session(session);
  if (!request || !sameId(request.term, term._id)) throw new ApiError(404, 'Swap request not found');
  if (sameId(request.student, user._id)) throw new ApiError(400, "You can't accept your own swap request");
  if (request.status !== SWAP_STATUSES.OPEN) throw new ApiError(409, `This request is already ${request.status.toLowerCase()}. Refresh the page`);

  const mine = await processedScheduleOf(user._id, term, session);
  if (!mine) throw new ApiError(400, 'Your schedule is not processed, so it cannot be swapped');
  if (!request.desiredGroups.some((g) => sameId(g.template, mine.template._id))) {
    throw new ApiError(403, 'Your group is not one of the groups this student asked for');
  }
  const theirs = await processedScheduleOf(request.student, term, session);
  if (!theirs || !sameId(theirs.template._id, request.currentGroup.template)) {
    throw new ApiError(409, "The other student's schedule changed since they asked, so this swap is no longer possible");
  }
  // Two-way match only: I must have my own open request that asks for their group
  const myRequest = await SwapRequest.findOne({ student: user._id, term: term._id, status: SWAP_STATUSES.OPEN }).session(session);
  if (!myRequest || !myRequest.desiredGroups.some((g) => sameId(g.template, theirs.template._id))) {
    throw new ApiError(403, "Their group is not one of the groups you asked for, so you can't accept this swap");
  }
  // (one at a time: operations inside a transaction must not run in parallel)
  const myCodes = await courseCodesOf(mine.entries, session);
  const theirCodes = await courseCodesOf(theirs.entries, session);
  if (myCodes !== theirCodes || theirCodes !== request.courseCodes.join(',')) {
    throw new ApiError(409, "Your courses and the other student's courses are no longer the same, so this swap is no longer possible");
  }
  return { request, mine, theirs, myRequest };
}

/**
 * POST /swap-requests/:id/complete as a plain function (the handler above and the assistant's confirmed accept_swap
 * action both use it): expires overdue requests, checks the deadline, then in ONE transaction re-runs
 * completeSwapChecks and swaps the two students (see the handler's comment above), then notifies both.
 * -> { studyGroup, previousGroup }
 */
export async function completeSwapRequestFor(user, requestId) {
  if (!isId(requestId)) throw new ApiError(400, 'Invalid swap request');
  const term = await resolveTerm();
  await expireOverdue(term);
  if (!swapOpen(term)) throw new ApiError(403, 'The swap deadline has passed, so swaps can no longer be completed');

  let result;
  const session = await mongoose.startSession();
  try {
    await session.withTransaction(async () => {
      const { request, mine, theirs, myRequest } = await completeSwapChecks(user, requestId, term, session);

      // Only the first valid completion wins: the request must still be Open when we mark it Completed
      const now = new Date();
      const claimed = await SwapRequest.updateOne(
        { _id: request._id, status: SWAP_STATUSES.OPEN },
        { $set: { status: SWAP_STATUSES.COMPLETED, completedAt: now, completedBy: user._id } },
        { session }
      );
      if (claimed.modifiedCount !== 1) throw new ApiError(409, 'Another student already accepted this request. Refresh the page');

      // Exchange the two schedules' group and every slot. Each update only applies to the exact version we checked.
      const plain = (s) => s.entries.map((e) => (e.toObject ? e.toObject() : e));
      const myEntries = plain(mine);
      const theirEntries = plain(theirs);
      const moveTo = (schedule, template, entries) =>
        StudentSchedule.updateOne(
          { _id: schedule._id, version: schedule.version, template: schedule.template._id },
          { $set: { template: template._id, groupNumber: template.groupNumber, entries, processedAt: now }, $inc: { version: 1 } },
          { session }
        );
      const a = await moveTo(theirs, mine.template, myEntries);
      const b = await moveTo(mine, theirs.template, theirEntries);
      if (a.modifiedCount !== 1 || b.modifiedCount !== 1) throw new ApiError(409, 'One of the schedules changed meanwhile. Nothing was swapped; try again');

      const done = { 'student.workflow.status': 'Swap Completed', 'student.workflow.blockingStep': null, 'student.workflow.updatedAt': now };
      await User.updateOne({ _id: request.student }, { $set: { 'student.studyGroup': mine.template.studyGroup, ...done } }, { session });
      await User.updateOne({ _id: user._id }, { $set: { 'student.studyGroup': theirs.template.studyGroup, ...done } }, { session });

      // My own open request asked for their group (checked above), so this swap completes it too
      myRequest.set({ status: SWAP_STATUSES.COMPLETED, completedAt: now, completedBy: request.student });
      await myRequest.save({ session });

      result = { requester: request.student, from: mine.template.studyGroup, to: theirs.template.studyGroup };
    });
  } finally {
    await session.endSession();
  }

  // Notifications (Module 2's types). Never undo a completed swap because a notification failed.
  await Promise.allSettled([
    createNotification({
      userId: result.requester,
      type: NOTIFICATION_TYPES.SWAP_COMPLETED,
      title: 'Your swap request was accepted',
      message: `You are now in ${result.from}. Your schedule was updated.`,
      link: '/my-schedule',
    }),
    createNotification({
      userId: user._id,
      type: NOTIFICATION_TYPES.SWAP_COMPLETED,
      title: 'Swap completed',
      message: `You are now in ${result.to}. Your schedule was updated.`,
      link: '/my-schedule',
    }),
  ]);

  return { studyGroup: result.to, previousGroup: result.from };
}

// ---------------------------------------------------------------- /api/templates/preferences/me   (req 57)

const DAY_LISTS = ['preferredDays', 'avoidedDays', 'desiredDaysOff'];
const RANGE_LISTS = ['preferredTimeRanges', 'avoidedTimeRanges'];
const MAX_ITEMS = 20; // per kind, so one request can't grow the document without limit
const DAY_START = GUC_SLOTS[0].start; // 08:15, slot 1 starts
const DAY_END = GUC_SLOTS.at(-1).end; // 17:15, slot 5 ends

/** Editing is open until the end of the advising deadline day. */
const preferencesOpen = (term) => {
  const end = new Date(term.advisingDeadline);
  end.setUTCHours(23, 59, 59, 999);
  return Date.now() <= end.getTime();
};

const preferenceTerm = (term) => ({ ...termSummary(term), advisingDeadline: term.advisingDeadline });

/**
 * Req 57, "Preferred groups": the study groups the student can name, as [{ groupNumber, label }] with the same labels
 * as everywhere else ("7DMET1", studyGroupLabel). A preference still stores the group NUMBER (unchanged schema).
 * The published templates of the term for the student's semester and major; with no declared major, every major of
 * that semester, one option per number ("3CS1 / 3DMET1").
 */
async function preferenceGroups(user, term) {
  const semester = user.student?.currentSemester;
  if (!semester) return [];
  const major = user.student?.major;
  const declared = major && major !== 'UNDECLARED';
  const templates = await ScheduleTemplate.find({ term: term._id, isPublished: true, semester, ...(declared && { major }) })
    .select('semester major groupNumber studyGroup')
    .sort({ groupNumber: 1, major: 1 })
    .lean();
  const byNumber = new Map();
  for (const t of templates) {
    const label = t.studyGroup || studyGroupLabel(t);
    byNumber.set(t.groupNumber, [...(byNumber.get(t.groupNumber) ?? []), label]);
  }
  return [...byNumber].map(([groupNumber, labels]) => ({ groupNumber, label: labels.join(' / ') }));
}

const rangesOf = (list) => list.map(({ day, start, end }) => ({ day, start, end }));

/** What the student (and later their advisor, req 58) sees; null when nothing was submitted. */
const presentPreferences = (p) =>
  p
    ? {
        preferredDays: p.preferredDays,
        avoidedDays: p.avoidedDays,
        desiredDaysOff: p.desiredDaysOff,
        preferredTimeRanges: rangesOf(p.preferredTimeRanges),
        avoidedTimeRanges: rangesOf(p.avoidedTimeRanges),
        preferredGroups: p.preferredGroups,
        note: p.note ?? '',
        priorityOrder: p.priorityOrder,
        updatedAt: p.updatedAt,
      }
    : null;

const listOf = (body, key) => {
  const v = body[key] ?? [];
  if (!Array.isArray(v)) throw new ApiError(400, `${key} must be a list`);
  if (v.length > MAX_ITEMS) throw new ApiError(400, `At most ${MAX_ITEMS} items per preference type`);
  return v;
};

/**
 * Checks and cleans a preferences body (req 57). Rules:
 *  - days are teaching days (Saturday..Thursday); a time range's day may also be 'Any'
 *  - every time range has a valid start and end ("HH:mm"), ends after it starts and stays inside the teaching
 *    day (08:15, the start of slot 1, to 17:15, the end of slot 5)
 *  - group numbers are whole numbers from 1
 *  - the same day can't be both preferred and avoided, and a desired day off can't also be a preferred day
 *  - priorityOrder has no repeats and only known kinds; empty kinds are dropped and filled kinds missing
 *    from it are added at the end, so the order always covers exactly what was submitted
 */
export function cleanPreferences(body) {
  const clean = {};

  for (const key of DAY_LISTS) {
    const days = listOf(body, key);
    const bad = days.find((d) => !DAYS.includes(d));
    if (bad !== undefined) throw new ApiError(400, `"${bad}" is not a teaching day`);
    clean[key] = DAYS.filter((d) => days.includes(d)); // week order, no repeats
  }

  for (const key of RANGE_LISTS) {
    const seen = new Set();
    clean[key] = [];
    for (const r of listOf(body, key)) {
      const day = r?.day ?? 'Any';
      if (day !== 'Any' && !DAYS.includes(day)) throw new ApiError(400, `"${day}" is not a teaching day`);
      if (!TIME_REGEX.test(r?.start ?? '') || !TIME_REGEX.test(r?.end ?? '')) {
        throw new ApiError(400, 'Every time range needs a start and an end time (HH:mm)');
      }
      if (r.end <= r.start) throw new ApiError(400, `The time range ${r.start}-${r.end} must end after it starts`);
      if (r.start < DAY_START || r.end > DAY_END) throw new ApiError(400, `Times must be between ${DAY_START} and ${DAY_END}, the teaching day`);
      const k = `${day} ${r.start} ${r.end}`;
      if (!seen.has(k)) clean[key].push({ day, start: r.start, end: r.end });
      seen.add(k);
    }
  }

  const groups = listOf(body, 'preferredGroups');
  if (groups.some((g) => !Number.isInteger(g) || g < 1)) throw new ApiError(400, 'Group numbers must be whole numbers from 1');
  clean.preferredGroups = [...new Set(groups)].sort((a, b) => a - b);

  const both = clean.preferredDays.find((d) => clean.avoidedDays.includes(d));
  if (both) throw new ApiError(400, `${both} can't be both a preferred and an avoided day`);
  const offAndPreferred = clean.desiredDaysOff.find((d) => clean.preferredDays.includes(d));
  if (offAndPreferred) throw new ApiError(400, `${offAndPreferred} can't be both a day off and a preferred day`);

  const note = body.note ?? '';
  if (typeof note !== 'string') throw new ApiError(400, 'The note must be text');
  if (note.trim().length > 1000) throw new ApiError(400, 'The note can be at most 1000 characters');
  clean.note = note.trim();

  const order = body.priorityOrder ?? [];
  if (!Array.isArray(order)) throw new ApiError(400, 'priorityOrder must be a list');
  const unknown = order.find((k) => !PREFERENCE_KEYS.includes(k));
  if (unknown !== undefined) throw new ApiError(400, `Unknown preference type "${unknown}"`);
  if (new Set(order).size !== order.length) throw new ApiError(400, 'Each preference type can appear only once in the priority order');
  const filled = PREFERENCE_KEYS.filter((k) => clean[k].length > 0);
  clean.priorityOrder = [...order.filter((k) => filled.includes(k)), ...filled.filter((k) => !order.includes(k))];

  return clean;
}

/**
 * GET: the logged-in advising student's preferences for the current term (null when none yet), the term with its
 * advising deadline, and whether editing is still open.
 */
export const getMyPreferences = asyncHandler(async (req, res) => {
  const term = await resolveTerm();
  const [prefs, groups] = await Promise.all([
    SchedulingPreference.findOne({ student: req.user._id, term: term._id }).lean(),
    preferenceGroups(req.user, term),
  ]);
  res.json({ term: preferenceTerm(term), open: preferencesOpen(term), preferences: presentPreferences(prefs), groups });
});

/**
 * PUT: submit or update (upsert) the logged-in advising student's preferences for the current term.
 * Refused after the term's advising deadline. Preferences are wishes: nothing here changes a schedule.
 */
export const saveMyPreferences = asyncHandler(async (req, res) => {
  const { term, prefs } = await savePreferencesFor(req.user, req.body ?? {});
  res.json({ term: preferenceTerm(term), open: true, preferences: presentPreferences(prefs), groups: await preferenceGroups(req.user, term) });
});

/**
 * The Save of the Preferences page as a plain function (the PUT handler above and the assistant's confirmed
 * save_preferences action both use it): refused after the advising deadline, cleaned by cleanPreferences, upserted.
 * Returns { term, prefs }.
 */
export async function savePreferencesFor(user, body) {
  const term = await resolveTerm();
  if (!preferencesOpen(term)) throw new ApiError(403, 'The advising deadline has passed, so preferences can no longer be changed');
  const clean = cleanPreferences(body ?? {});
  const prefs = await SchedulingPreference.findOneAndUpdate(
    { student: user._id, term: term._id },
    { $set: clean },
    { upsert: true, new: true, runValidators: true, setDefaultsOnInsert: true }
  ).lean();
  return { term, prefs };
}

// ---------------------------------------------------------------- GET /api/templates/preferences/:studentId   (req 58)

/**
 * For an advisor or the coordinator working on an advising student's draft schedule: the student's latest
 * preferences for the current term, in their priority order, with the last update time (preferences = null when the
 * student submitted none). Read-only. Like the rest of the advising pages (reqs 50-53), any advisor in the advising
 * system may open any advising student.
 */
export const getStudentPreferences = asyncHandler(async (req, res) => {
  if (!isId(req.params.studentId)) throw new ApiError(400, 'Invalid student id');
  const student = await User.findOne({ _id: req.params.studentId, role: ROLES.STUDENT, 'student.studentType': STUDENT_TYPES.ADVISING })
    .select('fullName email student.studentId student.major student.currentSemester')
    .lean();
  if (!student) throw new ApiError(404, 'Advising student not found');

  const term = await resolveTerm();
  const prefs = await SchedulingPreference.findOne({ student: student._id, term: term._id }).lean();
  res.json({
    student: { _id: student._id, fullName: student.fullName, email: student.email, studentId: student.student.studentId, major: student.student.major, semester: student.student.currentSemester },
    term: preferenceTerm(term),
    open: preferencesOpen(term),
    preferences: presentPreferences(prefs),
  });
});
