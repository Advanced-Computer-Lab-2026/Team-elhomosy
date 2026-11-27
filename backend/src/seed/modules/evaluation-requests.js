import { User, Course, Term, CourseOffering, StudentSchedule, GraduationPlan, MandatoryRemovalRequest, ExtraHoursRequest, EXTRA_HOUR_PRICES } from '../../models/index.js';
import { SlotChangeRequest } from '../../models/SlotChangeRequest.js';
import { sessionsOverlap } from '../../services/offeringRules.js';
import { extraHoursChecks } from '../extraHoursChecks.js';
import { CELLS, ROOMS, CAPACITY, sessionsPerWeek } from './m07-offerings.js';

/**
 * Evaluation data, requests of every type and case (runs after every module seed, before evaluation-offerings.js, so an
 * approved removal is known when the mandatory courses are put into the schedules):
 *   - mandatory-course removals: every reason (wrong designation / makeup, more than 157 hours, restricted pair, other) and
 *     every decision (pending, approved, rejected), each for a course the student really has as a failed / unattended course
 *   - slot changes: every component (lecture, tutorial, lab) and every status; an APPROVED one really moved the student
 *     to the replacement group (the schedule is updated like the API does), a rejected / withdrawn / pending one changed nothing
 *   - extra hours: a pending request for repeated hours, a pending one with a mix of new and repeated courses, a withdrawn one
 *   - a graduation plan the Coordinator sent back with feedback (a private draft again)
 * Every row follows the rules of the app (limits, prices, one pending request per student / course).
 */

const DAY = 24 * 60 * 60 * 1000;
const daysAgo = (n) => new Date(Date.now() - n * DAY);
const id = (v) => String(v?._id ?? v);
const TYPES = ['lecture', 'tutorial', 'lab'];
const FIELD = { lecture: 'lectureGroup', tutorial: 'tutorialGroup', lab: 'labGroup' };

export default async function seed() {
  const term = await Term.findOne({ isCurrent: true });
  const coordinator = await User.findOne({ role: 'coordinator' }).lean();
  if (!term || !coordinator) return;
  const student = async (name) => User.findOne({ role: 'student', fullName: name }).lean();
  const out = [];

  /* ------------------------------------------------------------ removals */
  const REMOVALS = [
    { who: 'Yara Mohsen', code: 'CSEN 301', type: 'wrong_designation_makeup', status: 'Approved', ago: 12,
      reason: 'CSEN 301 was marked mandatory, but Yara is still eligible for a makeup of it.', note: 'Approved: she keeps her makeup, so the course is not mandatory this term.' },
    { who: 'Mostafa Gamal', code: 'MATH 401', type: 'other', status: 'Approved', ago: 10,
      reason: 'The department waived MATH 401 for Mostafa after a grade appeal; the appeal decision is attached to his file.', note: 'Approved: the waiver is on his file.' },
    { who: 'Mostafa Gamal', code: 'PHYSt 301', type: 'other', status: 'Pending', ago: 2,
      reason: 'Mostafa asks to skip PHYSt 301 this term: the only open tutorials clash with his registered lab.' },
    { who: 'Youmna Adel', code: 'PHYSp 301', type: 'deferral_restricted_pair', status: 'Rejected', ago: 6,
      reason: 'Youmna would take PHYSp 301 together with CSEN 703 in the same term.', note: 'Rejected: PHYSp 301 and CSEN 703 are not a restricted pair.' },
    { who: 'Mostafa Gamal', code: 'CSEN 401', type: 'deferral_over_157_hours', status: 'Rejected', ago: 8,
      reason: 'Deferral asked because of the completed credit hours.', note: 'Rejected: Mostafa has completed 120 hours, below the 157-hour limit.' },
    { who: 'Seif Abdelrahman', code: 'EDPT 201', type: 'other', status: 'Rejected', ago: 9,
      reason: 'Seif asks to skip EDPT 201 because the tutorial clashes with his part-time job.', note: 'Rejected: a timetable preference is not a valid reason. Choose another tutorial group.' },
  ];
  let removals = 0;
  for (const r of REMOVALS) {
    const s = await student(r.who);
    if (!s?.student?.assignedAdvisor) continue;
    if (await MandatoryRemovalRequest.exists({ student: s._id, courseCode: r.code, status: r.status })) continue;
    await MandatoryRemovalRequest.create({
      student: s._id, advisor: s.student.assignedAdvisor, courseCode: r.code, reasonType: r.type, reason: r.reason, term: term._id, status: r.status,
      ...(r.status !== 'Pending' && { reviewedBy: coordinator._id, reviewedAt: daysAgo(r.ago - 1), coordinatorNotes: r.note }),
      createdAt: daysAgo(r.ago), updatedAt: daysAgo(r.status === 'Pending' ? r.ago : r.ago - 1),
    });
    removals += 1;
  }
  out.push(`${removals} removal requests`);

  /* ------------------------------------------------------------ slot changes */
  const offerings = new Map((await CourseOffering.find({ term: term._id }).lean()).map((o) => [id(o), o]));
  const schedules = await StudentSchedule.find({ term: term._id, kind: 'advising' });
  const held = new Map();
  for (const sc of await StudentSchedule.find({ term: term._id }).lean()) for (const e of sc.entries) for (const f of Object.values(FIELD)) if (e[f]) held.set(id(e[f]), (held.get(id(e[f])) ?? 0) + 1);
  const sessionsOfEntry = (e) => TYPES.flatMap((t) => (e[FIELD[t]] ? offerings.get(id(e.offering))?.groups.find((g) => id(g._id) === id(e[FIELD[t]]))?.sessions ?? [] : []));

  /** A slot of `type` in the student's schedule that has a clash-free other group with a free seat, or any slot of that type (for status !== approved). */
  async function slotChange(name, type, status, { note = '', response = '', byCoordinator = false, ago = 5 } = {}) {
    const s = await student(name);
    const schedule = s && schedules.find((x) => id(x.student) === id(s));
    if (!schedule) return false;
    for (const entry of schedule.entries) {
      const o = offerings.get(id(entry.offering));
      const current = o?.groups.find((g) => id(g._id) === id(entry[FIELD[type]]));
      if (!current) continue;
      const taken = await SlotChangeRequest.exists({ student: s._id, offering: o._id, slotType: type, status: 'pending' });
      if (status === 'pending' && taken) continue;
      let replacement = null;
      if (status === 'approved') {
        const others = schedule.entries.filter((e) => e !== entry).flatMap(sessionsOfEntry).concat(TYPES.filter((t) => t !== type).flatMap((t) => (entry[FIELD[t]] ? o.groups.find((g) => id(g._id) === id(entry[FIELD[t]]))?.sessions ?? [] : [])));
        replacement = o.groups.find((g) => g.type === type && id(g._id) !== id(current._id) && (held.get(id(g._id)) ?? 0) < g.maxCapacity - 1 && !g.sessions.some((a) => others.some((b) => sessionsOverlap(a, b))));
        if (!replacement) {
          // no other group fits this student's week: the offering gets one that does (a free room and time, no clash)
          const doc = await CourseOffering.findById(o._id);
          const c = await Course.findById(o.course).lean();
          const used = new Set([...offerings.values()].flatMap((x) => x.groups.flatMap((g) => g.sessions.map((q) => `${q.room}|${q.day}|${q.startTime}`))));
          const hours = { lecture: c.lectureHours, tutorial: c.tutorialHours, lab: c.labHours }[type];
          const sessions = [];
          for (let i = 0; i < sessionsPerWeek(hours); i += 1) {
            const cell = CELLS.find((x) => ![...others, ...sessions].some((b) => sessionsOverlap(x, b)) && ROOMS[type].some((r) => !used.has(`${r}|${x.day}|${x.startTime}`)));
            if (!cell) break;
            const room = ROOMS[type].find((r) => !used.has(`${r}|${cell.day}|${cell.startTime}`));
            used.add(`${room}|${cell.day}|${cell.startTime}`);
            sessions.push({ day: cell.day, startTime: cell.startTime, endTime: cell.endTime, room });
          }
          if (sessions.length === 0) continue;
          doc.groups.push({ type, groupNumber: Math.max(0, ...doc.groups.filter((g) => g.type === type).map((g) => g.groupNumber)) + 1, sessions, maxCapacity: CAPACITY[type], assignedCount: 0 });
          await doc.save();
          replacement = doc.groups.at(-1);
          offerings.set(id(o), doc.toObject());
        }
      }
      const reviewer = byCoordinator ? coordinator._id : s.student.assignedAdvisor;
      await SlotChangeRequest.create({
        student: s._id, schedule: schedule._id, term: term._id, advisor: s.student.assignedAdvisor, offering: o._id, course: o.course, slotType: type,
        currentGroup: current._id, note, status,
        ...(status === 'approved' && { replacementGroup: replacement._id }),
        ...(['approved', 'rejected'].includes(status) && { responseNote: response, reviewedBy: reviewer, reviewedAt: daysAgo(ago - 1) }),
        ...(status === 'withdrawn' && { withdrawnAt: daysAgo(ago - 1) }),
        createdAt: daysAgo(ago), updatedAt: daysAgo(ago - 1),
      });
      if (status === 'approved') {
        // the schedule really moves to the replacement group (the API does the same when it approves)
        entry[FIELD[type]] = replacement._id;
        held.set(id(current._id), (held.get(id(current._id)) ?? 1) - 1);
        held.set(id(replacement._id), (held.get(id(replacement._id)) ?? 0) + 1);
        schedule.markModified('entries');
        await schedule.save();
      }
      return true;
    }
    return false;
  }
  const SLOT_CASES = [
    ['Youssef Ibrahim', 'lecture', 'pending', { note: 'Could I have the later lecture? I work until noon.', ago: 3 }],
    ['Malek Fawzy', 'lecture', 'approved', { note: 'The first lecture is too early for me.', response: 'Approved: moved to the later lecture group.', ago: 9 }],
    ['Malek Fawzy', 'lab', 'approved', { note: 'Please move my lab away from the tutorial day.', response: 'Approved by the Coordinator: moved to the free lab group.', byCoordinator: true, ago: 7 }],
    ['Malek Fawzy', 'lab', 'rejected', { note: 'Can I take the Thursday lab instead?', response: 'Rejected: the Thursday lab is full.', ago: 4 }],
    ['Malek Fawzy', 'tutorial', 'withdrawn', { note: 'Sorry, I found a swap with a friend, ignore this.', ago: 6 }],
    ['Rawan Lotfy', 'lecture', 'approved', { note: 'I would like the Sunday lecture.', response: 'Approved.', ago: 8 }],
    ['Jana Tamer', 'lecture', 'rejected', { note: 'The lecture clashes with my training.', response: 'Rejected: no other lecture group fits her week without a clash.', ago: 5 }],
  ];
  let slots = 0;
  for (const [who, type, status, opts] of SLOT_CASES) if (await slotChange(who, type, status, opts)) slots += 1;
  out.push(`${slots} slot-change requests`);

  /* ------------------------------------------------------------ extra hours */
  const course = async (code) => Course.findOne({ code }).lean();
  const EXTRA = [
    { ref: 'EH-0050', who: 'Jomana Reda', status: 'pending', ago: 1, lines: [['MATH 401', 3, 'repeated']] },
    { ref: 'EH-0051', who: 'Laila Hosny', status: 'withdrawn', ago: 2, lines: [['CSEN 703', 2, 'repeated'], ['CSEN 704', 1, 'new']] },
    { ref: 'EH-0052', who: 'Nour Hassan', status: 'withdrawn', ago: 5, lines: [['CSEN 901', 2, 'new']] },
  ];
  let extra = 0;
  for (const r of EXTRA) {
    const s = await student(r.who);
    if (!s?.student?.assignedAdvisor || (await ExtraHoursRequest.exists({ reference: r.ref }))) continue;
    const courses = [];
    for (const [code, creditHours, kind] of r.lines) {
      const c = await course(code);
      if (c) courses.push({ course: c._id, creditHours, kind, pricePerHour: EXTRA_HOUR_PRICES[kind], subtotal: creditHours * EXTRA_HOUR_PRICES[kind] });
    }
    const hours = courses.reduce((n, c) => n + c.creditHours, 0);
    const checks = extraHoursChecks(s, hours);
    await ExtraHoursRequest.create({
      student: s._id, advisor: s.student.assignedAdvisor, term: term._id, reference: r.ref, status: r.status, settlementStatus: null,
      requestDetails: r.lines.map(([code, h]) => `${h} extra ${h === 1 ? 'hour' : 'hours'} for ${code}`).join(', '),
      courses, amount: courses.reduce((n, c) => n + c.subtotal, 0), checks,
      ...(r.status === 'withdrawn' && { withdrawnAt: daysAgo(r.ago - 1) }),
      createdAt: daysAgo(r.ago), updatedAt: daysAgo(r.ago),
    });
    extra += 1;
  }
  out.push(`${extra} extra-hours requests`);

  /* ------------------------------------------------------------ a plan sent back with feedback */
  const youmna = await student('Youmna Adel');
  if (youmna) {
    const res = await GraduationPlan.updateOne(
      { student: youmna._id, status: 'Draft', coordinatorNotes: '' },
      { $set: { coordinatorNotes: 'Sent back: PHYSp 301 and ELCT 301 were in the wrong term of the first version. This draft has them in Winter, so it can be submitted again.', decidedBy: coordinator._id, decidedAt: daysAgo(2), submittedAt: daysAgo(4) } }
    );
    out.push(`${res.modifiedCount} plan sent back with feedback`);
  }
  console.log(`    ${out.join(' · ')}`);
}
