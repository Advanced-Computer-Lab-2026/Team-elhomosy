import { User, Course, Term, CourseOffering, StudentSchedule, ScheduleTemplate, SwapRequest, MandatoryRemovalRequest } from '../../models/index.js';
import { mandatoryCandidates } from '../../services/m09-schedule-rules.js';
import { sessionsOverlap } from '../../services/offeringRules.js';
import { CELLS, ROOMS, CAPACITY, makeAllocator, sessionsPerWeek } from './m07-offerings.js';

/**
 * Evaluation data, part 1 (runs after every module seed, before evaluation-finalize.js):
 *
 *  A. MANDATORY COURSES. Every mandatory course (failed / unattended, no approved removal) of every advising student gets a
 *     PUBLISHED offering in the current term, and is added to the student's schedule when they have one, with a clash-free
 *     lecture / tutorial / lab group. Then the validation the app runs (req 79) finds nothing missing, the builder lists the
 *     course as mandatory, and the offerings page, the catalogue and the schedules all agree. A course that is only taught
 *     in the other season gets this term's season added to its catalogue entry (the offering rule of Module 7 requires it).
 *
 *  B. GROUP TEMPLATES. Every standard schedule template (Winter 2026/2027) has at least 4 subjects, the same subjects in
 *     every group of one major / semester (swaps need the exact same course set), each group with its OWN tutorial and lab
 *     groups (req 28), no clash. The processed schedules of the students in a group follow their template, and the course
 *     sets saved on the swap requests follow the templates.
 *
 * Seats are recounted from the real schedules by evaluation-finalize.js afterwards.
 */

const id = (v) => String(v?._id ?? v);
const TYPES = ['lecture', 'tutorial', 'lab'];
const FIELD = { lecture: 'lectureGroup', tutorial: 'tutorialGroup', lab: 'labGroup' };

// the subjects added to a template so that it has at least 4 (semester courses of the major; their offerings are made when missing)
const TEMPLATE_EXTRAS = {
  'CS|3': ['PHYSt 301', 'PHYSp 301'],
  'DMET|3': ['PHYSt 301', 'PHYSp 301'],
  'CS|5': ['CSEN 605', 'CSEN 502', 'DMET 501'],
  'DMET|5': ['CSEN 605', 'DMET 501', 'DMET 502'],
  'CS|7': ['CSEN 702', 'CSEN 704', 'DMET 502'],
  'DMET|7': ['DMET 704', 'DMET 706'],
};

let usedCells; // "room|day|start" of every group of the term (so a new session never double-books a room)

function overlapsAny(sessions, avoid) {
  return sessions.some((a) => avoid.some((b) => sessionsOverlap(a, b)));
}

/** A new group of `type` for `offering`: sessions at cells that clash with none of `avoid`, in a free room. */
function newGroup(offering, course, type, avoid) {
  const hours = { lecture: course.lectureHours, tutorial: course.tutorialHours, lab: course.labHours };
  const sessions = [];
  for (let i = 0; i < sessionsPerWeek(hours[type]); i += 1) {
    const cell = CELLS.find((c) => !overlapsAny([c], [...avoid, ...sessions]) && ROOMS[type].some((r) => !usedCells.has(`${r}|${c.day}|${c.startTime}`)));
    if (!cell) throw new Error(`Evaluation seed: no free ${type} time for ${course.code}`);
    const room = ROOMS[type].find((r) => !usedCells.has(`${r}|${cell.day}|${cell.startTime}`));
    usedCells.add(`${room}|${cell.day}|${cell.startTime}`);
    sessions.push({ day: cell.day, startTime: cell.startTime, endTime: cell.endTime, room });
  }
  offering.groups.push({ type, groupNumber: Math.max(0, ...offering.groups.filter((g) => g.type === type).map((g) => g.groupNumber)) + 1, sessions, maxCapacity: CAPACITY[type], assignedCount: 0 });
  return offering.groups.at(-1);
}

/** A published offering of `course` in `term`: the existing one (published) or a new one with 1 lecture, 2 tutorials and 2 labs as the hours need. */
async function ensureOffering(course, term, alloc, instructor) {
  let o = await CourseOffering.findOne({ course: course._id, term: term._id });
  if (o) return o; // (an unpublished offering is a deliberate demo of req 27: it is left as it is)
  const hours = { lecture: course.lectureHours, tutorial: course.tutorialHours, lab: course.labHours };
  const counts = { lecture: hours.lecture > 0 ? 1 : 0, tutorial: hours.tutorial > 0 ? 2 : 0, lab: hours.lab > 0 ? 2 : 0 };
  const groups = [];
  for (const type of TYPES) {
    for (let n = 1; n <= counts[type]; n += 1) {
      const sessions = [];
      for (let i = 0; i < sessionsPerWeek(hours[type]); i += 1) {
        if (i > 0) alloc.skipToNextDay();
        sessions.push(alloc.next(type));
      }
      sessions.forEach((s) => usedCells.add(`${s.room}|${s.day}|${s.startTime}`));
      groups.push({ type, groupNumber: n, sessions, maxCapacity: CAPACITY[type], assignedCount: 0 });
    }
  }
  o = await CourseOffering.create({
    course: course._id, term: term._id, instructors: [instructor], isPublished: true,
    eligibleGroups: course.recommendedFor.map(({ major, semester }) => ({ major, semester })), groups,
  });
  return o;
}

const INSTRUCTORS = ['Dr. Mona Yehia', 'Dr. Ehab Ramzy', 'Dr. Rania Salem', 'Dr. Yasser Sabry', 'Dr. Ola Mekky', 'Dr. Hatem Elwan', 'Dr. Lobna Said', 'Dr. Nesma Zaher', 'Dr. Waleed Barakat'];

export default async function seed(ctx) {
  const term = await Term.findOne({ isCurrent: true });
  if (!term) return;
  const courses = await Course.find().lean();
  const courseByCode = new Map(courses.map((c) => [c.code, c]));
  const existing = await CourseOffering.find({ term: term._id }).lean();
  usedCells = new Set(existing.flatMap((o) => o.groups.flatMap((g) => g.sessions.map((s) => `${s.room}|${s.day}|${s.startTime}`))));
  const alloc = makeAllocator([...usedCells]);
  let instructorIndex = 0;
  const instructor = () => INSTRUCTORS[instructorIndex++ % INSTRUCTORS.length];
  const report = [];

  /* ------------------------------------------------------------ A. mandatory courses */
  const advising = await User.find({ role: 'student', 'student.studentType': 'advising' }).sort({ 'student.studentId': 1 });
  const approved = await MandatoryRemovalRequest.find({ term: term._id, status: 'Approved' }).lean();
  const approvedBy = (s) => new Set(approved.filter((r) => id(r.student) === id(s)).map((r) => r.courseCode));
  const mandatoryOf = new Map();
  for (const s of advising) {
    const list = (await mandatoryCandidates(s._id)).map((c) => c.courseCode).filter((code) => !approvedBy(s._id).has(code));
    mandatoryOf.set(id(s), list);
  }
  const codes = [...new Set([...mandatoryOf.values()].flat())].sort();
  const offeredNow = [];
  for (const code of codes) {
    const course = courseByCode.get(code);
    if (!course) continue;
    if (!(course.offeringSeasons ?? []).includes(term.season)) {
      await Course.updateOne({ _id: course._id }, { $addToSet: { offeringSeasons: term.season } }); // the offering rule needs the season in the catalogue
    }
    const before = await CourseOffering.exists({ course: course._id, term: term._id });
    const o = await ensureOffering(courseByCode.get(code), term, alloc, instructor());
    if (!before) offeredNow.push(code);
    if (!o.isPublished) report.push(`${code}: its offering is unpublished`);
  }
  report.push(`${offeredNow.length} mandatory-course offerings added (${offeredNow.join(', ') || 'none'})`);

  // seats held by the real schedules, so a student is only put in a group that has room
  const allSchedules = await StudentSchedule.find({ term: term._id });
  const held = new Map();
  const count = (e) => { for (const f of Object.values(FIELD)) if (e[f]) held.set(id(e[f]), (held.get(id(e[f])) ?? 0) + 1); };
  for (const s of allSchedules) s.entries.forEach(count);

  let added = 0;
  for (const student of advising) {
    const schedule = allSchedules.find((s) => id(s.student) === id(student) && s.kind === 'advising');
    if (!schedule) continue;
    const have = new Set();
    const offs = await CourseOffering.find({ term: term._id });
    const offById = new Map(offs.map((o) => [id(o), o]));
    for (const e of schedule.entries) have.add(courses.find((c) => id(c) === id(e.course))?.code);
    const sessionsOf = () => schedule.entries.flatMap((e) => {
      const o = offById.get(id(e.offering));
      return TYPES.flatMap((t) => (e[FIELD[t]] ? o?.groups.find((g) => id(g._id) === id(e[FIELD[t]]))?.sessions ?? [] : []));
    });
    for (const code of mandatoryOf.get(id(student)) ?? []) {
      if (have.has(code)) continue;
      const course = courseByCode.get(code);
      const o = offs.find((x) => id(x.course) === id(course));
      if (!o?.isPublished) continue;
      const entry = { offering: o._id, course: o.course, lectureGroup: null, tutorialGroup: null, labGroup: null, isMandatory: true };
      for (const type of TYPES) {
        if (!o.groups.some((g) => g.type === type)) continue;
        const avoid = sessionsOf().concat(TYPES.flatMap((t) => (entry[FIELD[t]] ? o.groups.find((g) => id(g._id) === id(entry[FIELD[t]]))?.sessions ?? [] : [])));
        let g = o.groups.filter((x) => x.type === type && (held.get(id(x._id)) ?? 0) < x.maxCapacity - 1 && !overlapsAny(x.sessions, avoid)).sort((a, b) => a.groupNumber - b.groupNumber)[0];
        if (!g) g = newGroup(o, course, type, avoid);
        entry[FIELD[type]] = g._id;
      }
      await o.save();
      schedule.entries.push(entry);
      count(entry);
      added += 1;
    }
    schedule.markModified('entries');
    await schedule.save();
  }
  report.push(`${added} mandatory courses added to existing schedules`);

  /* ------------------------------------------------------------ B. group templates: at least 4 subjects */
  const templates = await ScheduleTemplate.find({ term: term._id }).sort({ major: 1, semester: 1, groupNumber: 1 });
  const usedByTemplates = new Set(templates.flatMap((t) => t.entries.flatMap((e) => [e.tutorialGroup, e.labGroup].filter(Boolean).map(id))));
  let extended = 0;
  for (const t of templates) {
    const extras = TEMPLATE_EXTRAS[`${t.major}|${t.semester}`];
    if (!extras) continue;
    const offs = await CourseOffering.find({ term: term._id });
    const offById = new Map(offs.map((o) => [id(o), o]));
    const sessionsOf = (entries) => entries.flatMap((e) => {
      const o = offById.get(id(e.offering));
      return TYPES.flatMap((ty) => (e[FIELD[ty]] ? o?.groups.find((g) => id(g._id) === id(e[FIELD[ty]]))?.sessions ?? [] : []));
    });
    const haveCodes = new Set(t.entries.map((e) => courses.find((c) => id(c) === id(e.course))?.code));
    for (const code of extras) {
      if (haveCodes.has(code)) continue;
      const course = courseByCode.get(code);
      if (!(course.offeringSeasons ?? []).includes(term.season)) await Course.updateOne({ _id: course._id }, { $addToSet: { offeringSeasons: term.season } });
      const o0 = await ensureOffering(course, term, alloc, instructor());
      const o = await CourseOffering.findById(o0._id);
      if (!o.isPublished) continue; // never put an unpublished offering in a template
      offById.set(id(o), o);
      const entry = { offering: o._id, course: o.course, lectureGroup: null, tutorialGroup: null, labGroup: null };
      for (const type of TYPES) {
        if (!o.groups.some((g) => g.type === type)) continue;
        const avoid = sessionsOf(t.entries).concat(TYPES.flatMap((ty) => (entry[FIELD[ty]] ? o.groups.find((g) => id(g._id) === id(entry[FIELD[ty]]))?.sessions ?? [] : [])));
        let g = o.groups.filter((x) => x.type === type && (type === 'lecture' || !usedByTemplates.has(id(x._id))) && !overlapsAny(x.sessions, avoid)).sort((a, b) => a.groupNumber - b.groupNumber)[0];
        if (!g) g = newGroup(o, course, type, avoid);
        if (type !== 'lecture') usedByTemplates.add(id(g._id));
        entry[FIELD[type]] = g._id;
      }
      await o.save();
      t.entries.push(entry);
      extended += 1;
    }
    t.markModified('entries');
    await t.save();
  }
  report.push(`${extended} subjects added to ${templates.length} templates`);

  // the processed schedules follow their template; the swap requests follow the course set of their group
  const tplById = new Map((await ScheduleTemplate.find({ term: term._id })).map((t) => [id(t), t]));
  const codeOf = new Map(courses.map((c) => [id(c), c.code]));
  let followed = 0;
  for (const s of await StudentSchedule.find({ term: term._id, kind: 'standard', template: { $ne: null } })) {
    const t = tplById.get(id(s.template));
    if (!t) continue;
    s.entries = t.entries.map((e) => (e.toObject ? e.toObject() : e));
    await s.save();
    followed += 1;
  }
  for (const r of await SwapRequest.find({ term: term._id })) {
    const t = tplById.get(id(r.currentGroup?.template));
    if (!t) continue;
    r.currentEntries = t.entries.map((e) => (e.toObject ? e.toObject() : e));
    r.courseCodes = [...new Set(t.entries.map((e) => codeOf.get(id(e.course))))].sort();
    await r.save();
  }
  report.push(`${followed} standard schedules follow their template`);
  console.log(`    ${report.join(' · ')}`);
}
