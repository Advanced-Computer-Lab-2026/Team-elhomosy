import { ApiError } from '../utils/ApiError.js';
import { DAYS, SLOT_TYPES, TIME_REGEX } from '../constants/enums.js';

/**
 * MODULE 7 (reqs 22, 25, 26, 27): the business rules for course offerings.
 *
 * Everything here is a PURE function: no database, no req/res. The controller loads the data
 * (the offering + every offering of the same term), calls one assert* function, and either
 * gets on with saving or an ApiError bubbles up to the error handler.
 *
 * Status codes used:
 *   400  the input itself is wrong (bad day, end before start, empty sessions...)
 *   409  the input is fine but clashes with the current data (timetable clash, group has
 *        students, duplicate group number...)
 *
 * Shapes (see models/CourseOffering.js):
 *   offering = { _id?, course, instructors[], groups[], isPublished }
 *   group    = { _id?, type, groupNumber, sessions[{ day, startTime, endTime, room }], maxCapacity, assignedCount }
 *
 * The controller should populate `course` (at least `code`) on the offerings it passes in,
 * so error messages can say "CSEN 301 tutorial 5" instead of "another course".
 * `assignedCount` is system-managed: the controller must NEVER take it from the request body.
 */

// ---------------------------------------------------------------- small helpers

const norm = (s) => String(s ?? '').trim().toLowerCase();
const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

/** "08:15" -> 495 */
export function toMinutes(hhmm) {
  const [h, m] = String(hhmm).split(':').map(Number);
  return h * 60 + m;
}

/** Two sessions overlap when they are on the same day and their time ranges intersect. Back-to-back is fine. */
export function sessionsOverlap(a, b) {
  return a.day === b.day && toMinutes(a.startTime) < toMinutes(b.endTime) && toMinutes(b.startTime) < toMinutes(a.endTime);
}

const sameId = (a, b) => a === b || (a?._id != null && b?._id != null && String(a._id) === String(b._id));

const courseLabel = (offering) => offering?.course?.code || 'this course';
const groupLabel = (offering, group) => `${offering?.course?.code || 'another course'} ${group.type} ${group.groupNumber}`;
const sessionLabel = (s) => `${s.day} ${s.startTime}-${s.endTime}`;
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);

// ---------------------------------------------------------------- input validation (400)

/** Is this ONE group well-formed? Throws ApiError(400) with the first problem (all problems in `details`). */
export function validateGroupInput(group) {
  const errors = [];
  const label = group?.type && group?.groupNumber ? `${cap(String(group.type))} ${group.groupNumber}` : 'Group';

  if (!SLOT_TYPES.includes(group?.type)) errors.push(`${label}: type must be one of ${SLOT_TYPES.join(', ')}`);
  if (!Number.isInteger(group?.groupNumber) || group.groupNumber < 1) errors.push(`${label}: group number must be a whole number, 1 or more`);
  if (!Number.isInteger(group?.maxCapacity) || group.maxCapacity < 1) errors.push(`${label}: maximum capacity must be a whole number, 1 or more`);

  const sessions = group?.sessions;
  if (!Array.isArray(sessions) || sessions.length === 0) {
    errors.push(`${label}: add at least one session (day, time and room)`);
  } else {
    sessions.forEach((s, i) => {
      const at = `${label}, session ${i + 1}`;
      if (!DAYS.includes(s?.day)) errors.push(`${at}: day must be one of ${DAYS.join(', ')}`);
      const startOk = typeof s?.startTime === 'string' && TIME_REGEX.test(s.startTime);
      const endOk = typeof s?.endTime === 'string' && TIME_REGEX.test(s.endTime);
      if (!startOk) errors.push(`${at}: start time must look like 08:15`);
      if (!endOk) errors.push(`${at}: end time must look like 09:45`);
      if (startOk && endOk && toMinutes(s.endTime) <= toMinutes(s.startTime)) errors.push(`${at}: end time must be after start time`);
      if (!norm(s?.room)) errors.push(`${at}: room is required`);
    });
    // a group cannot be in two places at once, so its own sessions must not overlap
    if (errors.length === 0) {
      for (let i = 0; i < sessions.length; i++) {
        for (let j = i + 1; j < sessions.length; j++) {
          if (sessionsOverlap(sessions[i], sessions[j])) errors.push(`${label}: sessions ${i + 1} and ${j + 1} overlap (${sessionLabel(sessions[i])})`);
        }
      }
    }
  }

  if (errors.length) throw new ApiError(400, errors[0], errors);
}

// ---------------------------------------------------------------- timetable conflicts (409)

/**
 * All clashes between `group` and every other group in `termOfferings` (which must be ALL offerings
 * of the same term, including the one that owns `group`). `owner` is the offering that `group` belongs
 * to (needed for its instructors). Returns [{ kind: 'room' | 'instructor', message }].
 *
 * Two kinds of clash (req 24 also names exactly these two: "flag room or instructor conflicts"):
 *   room        same room, same day, overlapping time (any group type)
 *   instructor  a shared instructor, same day, overlapping time. ONLY checked between two LECTURES:
 *               `instructors` lists the lecturers of an offering, while tutorials and labs are run by
 *               TAs who are not recorded, so checking those would raise false alarms.
 * A group never clashes with itself (matched by _id or identity), which is what makes editing possible.
 */
export function findConflicts(group, owner, termOfferings) {
  const found = new Map(); // message -> conflict, so a two-session group doesn't repeat itself
  const mine = new Set((owner?.instructors ?? []).map(norm).filter(Boolean));

  for (const other of termOfferings ?? []) {
    for (const og of other.groups ?? []) {
      if (sameId(og, group)) continue;
      for (const s of group.sessions ?? []) {
        for (const os of og.sessions ?? []) {
          if (!sessionsOverlap(s, os)) continue;

          if (norm(s.room) && norm(s.room) === norm(os.room)) {
            const message = `Room ${s.room} is already used on ${sessionLabel(os)} by ${groupLabel(other, og)}`;
            found.set(message, { kind: 'room', message });
          }

          if (group.type === 'lecture' && og.type === 'lecture') {
            const shared = (other.instructors ?? []).filter((name) => mine.has(norm(name)));
            if (shared.length) {
              const message = `${shared.join(', ')} already teaches ${groupLabel(other, og)} on ${sessionLabel(os)}`;
              found.set(message, { kind: 'instructor', message });
            }
          }
        }
      }
    }
  }
  return [...found.values()];
}

function throwIfConflicts(conflicts) {
  if (!conflicts.length) return;
  const extra = conflicts.length > 1 ? ` (+${conflicts.length - 1} more)` : '';
  throw new ApiError(409, `Timetable conflict: ${conflicts[0].message}${extra}`, conflicts);
}

// ---------------------------------------------------------------- duplicates and capacity (409)

/** Group numbers are unique per type inside one offering: only one "lecture 1", one "tutorial 5"... */
function assertNoDuplicateGroup(groups, group) {
  const dup = (groups ?? []).find((g) => !sameId(g, group) && g.type === group.type && g.groupNumber === group.groupNumber);
  if (dup) throw new ApiError(409, `${cap(group.type)} group ${group.groupNumber} already exists in this offering`);
}

/** Req 25: capacity can never drop below the number of students already assigned. Equal is fine. */
export function assertCapacityNotBelowAssigned(maxCapacity, assignedCount = 0) {
  if (maxCapacity < assignedCount) {
    throw new ApiError(409, `Capacity cannot be lower than the ${plural(assignedCount, 'student')} already assigned to this group`);
  }
}

// ---------------------------------------------------------------- sessions per week

const timesWord = (n) => (n === 1 ? 'once' : n === 2 ? 'twice' : `${n} times`);
const sessionsWord = (n) => `${n} session${n === 1 ? '' : 's'}`;

/**
 * How many weekly sessions a group of this type must have, or null when there is no rule yet.
 *   1) From the course's hours, "2 hours = 1 session": a 4-hour tutorial meets twice a week.
 *   2) If the course has 0 hours for this type (0 can mean "not filled in", e.g. after a CSV import),
 *      the other groups of the same type in this offering decide: all tutorials of a course meet
 *      the same number of times.
 *   3) Otherwise (the first group of that type, no hours known), anything goes.
 * Returns { count, message } so the screen and the server can explain it the same way.
 */
export function expectedSessions(offering, type, ignoreGroupId) {
  const code = offering?.course?.code || 'This course';
  const hours = offering?.course?.[`${type}Hours`];
  if (typeof hours === 'number' && hours > 0) {
    const count = Math.max(1, Math.ceil(hours / 2));
    return { count, message: `${code} ${type}s are ${hours} hours a week, so each ${type} group meets ${timesWord(count)} (${sessionsWord(count)})` };
  }
  const sibling = (offering?.groups ?? []).find((g) => g.type === type && !(ignoreGroupId != null && String(g._id) === String(ignoreGroupId)));
  if (sibling) {
    const count = sibling.sessions?.length ?? 1;
    return { count, message: `${code} ${type}s meet ${timesWord(count)} a week (like ${type} ${sibling.groupNumber}), so this group needs ${sessionsWord(count)}` };
  }
  return null;
}

/** Every group of the same type in one course meets the same number of times a week. */
export function assertSessionCount({ offering, group, ignoreGroupId }) {
  const rule = expectedSessions(offering, group.type, ignoreGroupId);
  if (rule && Array.isArray(group.sessions) && group.sessions.length !== rule.count) throw new ApiError(400, rule.message);
}

// ---------------------------------------------------------------- the main entry points for the controller

/**
 * Req 22 (create offering) and req 25 (update instructors / eligible groups):
 * every group is well-formed, no duplicate group numbers, and no timetable clash anywhere in the term.
 * Pass the offering AS IT WILL BE SAVED. If it already exists in `termOfferings` (same _id) the stored
 * copy is replaced by this one, so stale instructors can't cause false results.
 */
export function assertOfferingValid({ offering, termOfferings }) {
  const groups = offering.groups ?? [];
  groups.forEach(validateGroupInput);
  groups.forEach((g) => assertNoDuplicateGroup(groups, g));

  const others = (termOfferings ?? []).filter((o) => offering._id == null || !sameId(o, offering));
  const all = [...others, offering];
  for (const g of groups) throwIfConflicts(findConflicts(g, offering, all));
}

/**
 * Req 22/25: add a group (no `existingGroup`) or edit one (pass the stored `existingGroup`).
 * Also checks the number of weekly sessions (see expectedSessions).
 * `offering` is the stored offering that owns the group; `group` is the new/edited group data.
 */
export function assertGroupChangeValid({ offering, group, existingGroup, termOfferings }) {
  const candidate = existingGroup ? { ...group, _id: existingGroup._id } : group;

  validateGroupInput(candidate);
  assertSessionCount({ offering, group: candidate, ignoreGroupId: existingGroup?._id });
  assertNoDuplicateGroup(offering.groups, candidate);
  if (existingGroup) assertCapacityNotBelowAssigned(candidate.maxCapacity, existingGroup.assignedCount);

  const all = (termOfferings ?? []).some((o) => sameId(o, offering)) ? termOfferings : [...(termOfferings ?? []), offering];
  throwIfConflicts(findConflicts(candidate, offering, all));
}

// ---------------------------------------------------------------- Module 8 templates (409)

/*
 * `usages` = the schedule templates (Module 8) that use one offering: [{ label: '7CS1', groupIds: ['<group _id>', ...] }].
 * The controller reads them from the ScheduleTemplate collection. A template points at specific groups, so deleting
 * one of them, or the whole offering, or unpublishing it, would break that template even before any student is
 * assigned (Product Manager: block it).
 */
const listLabels = (labels) => (labels.length <= 3 ? labels.join(', ') : `${labels.slice(0, 3).join(', ')} and ${labels.length - 3} more`);
const templatesWord = (n) => `schedule template${n === 1 ? '' : 's'}`;

/** The labels of the templates that use this group, e.g. ['7CS1', '7CS2']. */
export function templatesUsingGroup(usages = [], group) {
  return usages.filter((u) => u.groupIds.includes(String(group._id))).map((u) => u.label);
}

export function assertGroupNotInTemplates(offering, group, usages = []) {
  const labels = templatesUsingGroup(usages, group);
  if (labels.length) {
    throw new ApiError(409, `${cap(groupLabel(offering, group))} is used by the ${templatesWord(labels.length)} ${listLabels(labels)}. Remove it from ${labels.length === 1 ? 'that template' : 'those templates'} first`);
  }
}

/** action: 'deleted' or 'unpublished' */
export function assertOfferingNotInTemplates(offering, usages = [], action) {
  if (usages.length) {
    const labels = usages.map((u) => u.label);
    throw new ApiError(409, `${courseLabel(offering)} cannot be ${action}: it is used by the ${templatesWord(labels.length)} ${listLabels(labels)}`);
  }
}

// ---------------------------------------------------------------- delete and publish guards (409)

export const groupHasAssignedStudents = (group) => (group?.assignedCount ?? 0) > 0;
export const totalAssigned = (offering) => (offering?.groups ?? []).reduce((sum, g) => sum + (g.assignedCount ?? 0), 0);

/** Req 26: a group with students cannot be deleted until they are moved or removed. */
export function assertCanDeleteGroup(offering, group) {
  if (groupHasAssignedStudents(group)) {
    throw new ApiError(
      409,
      `${cap(groupLabel(offering, group))} has ${plural(group.assignedCount, 'assigned student')}. Move or remove them before deleting it`
    );
  }
}

/** Req 26: same rule for the whole offering (looks at every group). */
export function assertCanDeleteOffering(offering) {
  const n = totalAssigned(offering);
  if (n > 0) {
    throw new ApiError(409, `${courseLabel(offering)} has ${plural(n, 'assigned student')}. Move or remove them before deleting the offering`);
  }
}

/** Req 27: an offering with no groups has nothing to schedule, so it cannot be published. */
export function assertCanPublish(offering) {
  if (!(offering?.groups ?? []).length) {
    throw new ApiError(409, `${courseLabel(offering)} has no groups yet. Add at least one before publishing`);
  }
}

/**
 * Req 27: unpublishing is blocked when it would invalidate an active or processed schedule.
 * In Sprint 1 the sign that a schedule uses an offering is that one of its groups has assigned students.
 * (If Module 8 later wants to also block offerings used by a published template, add that check here.)
 */
export function assertCanUnpublish(offering) {
  const n = totalAssigned(offering);
  if (n > 0) {
    throw new ApiError(409, `${courseLabel(offering)} cannot be unpublished: ${plural(n, 'student')} already have it in their schedule`);
  }
}