import { GROUP_FIELDS, TYPE_LABEL, clashReason, overlaps } from './schedule';

/**
 * MODULE 8 (reqs 28-29): the template editor's rules, moved unchanged out of the old TemplateModal pop-up.
 * Used by useTemplateEditor (the /templates/new and /templates/:id/edit page).
 */

export const students = (n) => `${n} student${n === 1 ? '' : 's'}`;
export const groupLabel = (g) => `${TYPE_LABEL[g.type]} ${g.groupNumber}`;

/** Calendar sessions of one chosen group, tagged so the grid can highlight all sessions of the group together. */
export const sessionsOf = (row, group, color) =>
  group.sessions.map((s) => ({ ...s, code: row.course.code, name: row.course.name, type: group.type, color, groupNumber: group.groupNumber, groupKey: `${row.offering}|${group._id}` }));

/**
 * A new course row starts with, for each part (lecture / tutorial / lab), the first FREE group that does not clash
 * with what is already chosen (or the first free one when all clash: the clash message says so). A group another
 * study group owns is never picked automatically: a part with no free group starts empty.
 */
export function startingGroups(offering, takenSessions, usedHere) {
  const row = { offering: offering._id, lectureGroup: null, tutorialGroup: null, labGroup: null };
  const taken = [...takenSessions];
  for (const [type, field] of GROUP_FIELDS) {
    const free = offering.groups.filter((g) => g.type === type && !g.usedBy && !usedHere.has(g._id));
    if (free.length === 0) continue;
    const pick = free.find((g) => !clashReason(g, taken)) ?? free[0];
    row[field] = pick._id;
    taken.push(...pick.sessions.map((s) => ({ ...s, code: offering.course.code, type })));
  }
  return row;
}

/** Minutes since midnight, for "closest start time". */
const minutes = (t) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));

/**
 * Free groups the owner of `taken` could move to, best first: enough seats for the owner's students (required), then
 * the same day as the taken group, then the closest start time, then the lowest group number.
 * They must not clash with the owner's other classes, and must not be used by this template.
 */
export function replacementsFor(offering, taken, usedHere, freedId = null) {
  const first = taken.sessions[0];
  return offering.groups
    // freedId: the group this template has chosen for this part now; taking replaces it, so it becomes free
    .filter((g) => g.type === taken.type && g._id !== taken._id && !g.usedBy && (!usedHere.has(g._id) || g._id === freedId))
    .filter((g) => g.remainingCapacity >= (taken.ownerStudents ?? 0))
    .filter((g) => !g.sessions.some((s) => (taken.ownerBusy ?? []).some((b) => overlaps(s, b))))
    .sort(
      (a, b) =>
        Number(b.sessions.some((s) => s.day === first.day)) - Number(a.sessions.some((s) => s.day === first.day)) ||
        Math.abs(minutes(a.sessions[0].startTime) - minutes(first.startTime)) - Math.abs(minutes(b.sessions[0].startTime) - minutes(first.startTime)) ||
        a.groupNumber - b.groupNumber
    );
}

/** The ids of a saved template's entries, the shape the form works with. */
export const rowsOf = (template) =>
  template.entries.map((e) => ({
    offering: e.offering,
    lectureGroup: e.lectureGroup?._id ?? null,
    tutorialGroup: e.tutorialGroup?._id ?? null,
    labGroup: e.labGroup?._id ?? null,
  }));

/** The chosen class a group would clash with, in words: "CSEN 701 Lecture 1" ('' when it fits). Same rule as clashReason. */
export function clashWithText(group, takenSessions) {
  for (const s of group.sessions) {
    const hit = takenSessions.find((t) => overlaps(s, t));
    if (hit) return `${hit.code} ${TYPE_LABEL[hit.type]}${hit.groupNumber != null ? ` ${hit.groupNumber}` : ''}`;
  }
  return '';
}
