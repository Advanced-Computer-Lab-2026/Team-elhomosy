import { User, CourseOffering, StudentSchedule, SlotChangeRequest, AcademicRecord } from '../../models/index.js';
import { validateSchedule, draftBlockingStep } from '../../services/m09-schedule-rules.js';
import { getCreditAllowance } from '../../utils/advising.js';
import { assignSlot, moveSlot } from '../../services/seats.js';
import { syncSlotChangeWorkflow } from '../../services/slotChangeWorkflow.js';

/**
 * Module 7 seed, part 2 (runs AFTER Module 9, because both belong to schedules):
 *   A) complete, valid DRAFT schedules (reqs 75-78), see DRAFTS below
 *   B) slot-change requests (reqs 40-42), see PLAN below
 *
 * B) Slot-change requests
 * Gives Modules 5 (review), 9 (processing is blocked while pending) and 2 (notifications) real data to build on.
 *
 * Each student below gets a clash-free, valid schedule that is "Ready for Student Review" for the current term (only if
 * they have no schedule for it yet), with real seats taken through the seat helper, and then these requests. Only
 * courses the student can take are used: not passed, prerequisites passed, within the credit-hour allowance.
 * Together they cover: all 4 statuses, lecture / tutorial / lab, 3 different advisors, two pending requests for one
 * student, and a review by an Advisor and by the Coordinator.
 * Only the Module 7 owner edits this file.
 */
const PLAN = [
  {
    student: 'Youssef Ibrahim', // CS, semester 7, advisor 1
    requests: [
      { course: 'CSEN 701', type: 'tutorial', status: 'pending', daysAgo: 1, note: 'This tutorial clashes with my part-time job. Any later tutorial works for me.' },
      { course: 'CSEN 703', type: 'lecture', status: 'rejected', by: 'advisor', daysAgo: 4, note: 'Could I attend the other lecture group?', response: 'The other lecture group clashes with your other courses, so you stay in this one.' },
    ],
  },
  {
    student: 'Malak Hany', // DMET, semester 7, advisor 1
    requests: [
      { course: 'CSEN 701', type: 'tutorial', status: 'approved', by: 'advisor', daysAgo: 3, note: 'I would prefer a tutorial on a different day.' },
      { course: 'DMET 703', type: 'lecture', status: 'withdrawn', daysAgo: 2, note: 'Wrong course, sorry.' },
      // pending again for the same course (the first one was approved): see CONTEST, it competes with Youssef's request
      { course: 'CSEN 701', type: 'tutorial', status: 'pending', daysAgo: 0, note: 'The tutorial I was moved to is too early. Could I move again?' },
    ],
  },
  {
    student: 'Ali Ashraf', // CS, semester 3, a different advisor: TWO pending requests, one of them a LAB
    requests: [
      { course: 'ELCT 301', type: 'lab', status: 'pending', daysAgo: 2, note: 'My lab is the last slot on Sunday. Could I move to an earlier lab?' },
      { course: 'ELCT 301', type: 'tutorial', status: 'pending', daysAgo: 0, note: '' },
    ],
  },
  {
    student: 'Jana Tamer', // DMET, semester 7, a third advisor: rejected by the COORDINATOR
    requests: [
      { course: 'DMET 703', type: 'tutorial', status: 'rejected', by: 'coordinator', daysAgo: 5, note: 'Can I join my friends in another tutorial?', response: 'All other DMET 703 tutorials are reserved for their study groups.' },
    ],
  },
];

/**
 * CONTEST (to test req 48, "only the first approval gets the last seat"): Youssef's and Malak's pending CSEN 701 tutorial
 * requests can only move to ONE group, and that group has exactly ONE free seat left (every other tutorial group of the
 * offering is full). Approve one of them and the other must be refused with "no seat left".
 */
const CONTEST = { course: 'CSEN 701', type: 'tutorial', students: ['Youssef Ibrahim', 'Malak Hany'] };

/**
 * A) Drafts for reqs 75-78: an Advisor/Coordinator can still change each course's lecture, tutorial and lab group.
 *    Every course has all its groups chosen, clash-free, so each draft is valid and "Advisor must mark the schedule ready".
 *    Hamza and Rana take the semester-9 courses of this term (none of them passed, prerequisites passed).
 */
const DRAFTS = [
  { student: 'Hamza Wael', courses: [{ code: 'CSEN 901' }, { code: 'CSEN 903' }] }, // CS, semester 9, probation: 8 of 18 hours
  { student: 'Rana Magdy', courses: [{ code: 'DMET 901' }, { code: 'DMET 902' }, { code: 'DMET 904' }] }, // DMET, semester 9: 12 of 24 hours
];

const DAY_MS = 24 * 60 * 60 * 1000;
const ago = (days) => new Date(Date.now() - days * DAY_MS - 60 * 60 * 1000);
const minutes = (hhmm) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3));
const clashes = (a, b) => a.day === b.day && minutes(a.startTime) < minutes(b.endTime) && minutes(b.startTime) < minutes(a.endTime);
const sameSession = (a, b) => a.day === b.day && a.startTime === b.startTime && a.room === b.room;

/** First group of this type with a free seat whose sessions don't clash with what the student already has. */
function pickGroup(offering, type, taken, skip = []) {
  return offering.groups.find(
    (g) =>
      g.type === type &&
      g.assignedCount < g.maxCapacity &&
      !skip.some((id) => String(id) === String(g._id)) &&
      !g.sessions.some((s) => taken.some((t) => clashes(s, t)))
  );
}

/** Builds a clash-free "Ready for Student Review" schedule from the published offerings of the student's semester. */
async function buildSchedule(student, term) {
  const { major, currentSemester } = student.student;
  const offerings = await CourseOffering.find({
    term: term._id,
    isPublished: true,
    eligibleGroups: { $elemMatch: { major, semester: currentSemester } },
  }).populate('course', 'code prerequisites creditHours');

  // only courses this student can take: not passed, prerequisites passed, within the credit-hour allowance
  const passed = new Set(await AcademicRecord.distinct('courseCode', { student: student._id, status: 'passed' }));
  const allowance = getCreditAllowance(currentSemester, student.student.academicStanding);
  let hours = 0;
  const taken = []; // sessions already in the student's week
  const entries = [];
  for (const o of offerings) {
    if (passed.has(o.course.code) || (o.course.prerequisites ?? []).some((p) => !passed.has(p))) continue;
    if (hours + (o.course.creditHours ?? 0) > allowance) continue;
    hours += o.course.creditHours ?? 0;
    const entry = { offering: o._id, course: o.course._id, lectureGroup: null, tutorialGroup: null, labGroup: null, isMandatory: false };
    for (const type of ['lecture', 'tutorial', 'lab']) {
      if (!o.groups.some((g) => g.type === type)) continue;
      const group = pickGroup(o, type, taken);
      if (!group) continue;
      await assignSlot({ offeringId: o._id, groupId: group._id }); // the real seat helper
      taken.push(...group.sessions);
      entry[`${type}Group`] = group._id;
    }
    entries.push(entry);
  }

  const schedule = await StudentSchedule.create({ student: student._id, term: term._id, kind: 'advising', status: 'ready_for_review', version: 1, entries });
  await User.updateOne(
    { _id: student._id },
    { $set: { 'student.workflow.status': 'Ready for Student Review', 'student.workflow.blockingStep': 'Student is reviewing the schedule', 'student.workflow.updatedAt': new Date() } }
  );
  const { issues } = await validateSchedule(schedule, student);
  if (issues.length) console.warn(`  ! Module 7 seed: ${student.fullName}'s ready schedule has issues: ${issues.map((i) => i.message).join('; ')}`);
  return { schedule, offerings, taken };
}

/** A) Complete, valid draft schedules (every offered group chosen). */
async function seedDrafts(term) {
  for (const { student: name, courses } of DRAFTS) {
    const student = await User.findOne({ fullName: name, role: 'student' });
    if (!student || (await StudentSchedule.exists({ student: student._id, term: term._id }))) continue; // never overwrite a schedule

    const taken = [];
    const entries = [];
    for (const { code } of courses) {
      const offering = (await CourseOffering.find({ term: term._id, isPublished: true }).populate('course', 'code')).find((o) => o.course.code === code);
      if (!offering) continue;
      const entry = { offering: offering._id, course: offering.course._id, lectureGroup: null, tutorialGroup: null, labGroup: null, isMandatory: false };
      for (const type of ['lecture', 'tutorial', 'lab']) {
        if (!offering.groups.some((g) => g.type === type)) continue;
        const group = pickGroup(offering, type, taken);
        if (!group) continue;
        await assignSlot({ offeringId: offering._id, groupId: group._id }); // the real seat helper
        taken.push(...group.sessions);
        entry[`${type}Group`] = group._id;
      }
      entries.push(entry);
    }
    const schedule = await StudentSchedule.create({ student: student._id, term: term._id, kind: 'advising', status: 'draft', version: 1, entries });
    const { issues } = await validateSchedule(schedule, student);
    if (issues.length) console.warn(`  ! Module 7 seed: ${name}'s draft has issues: ${issues.map((i) => i.message).join('; ')}`);
    await User.updateOne(
      { _id: student._id },
      { $set: { 'student.workflow.status': 'Draft', 'student.workflow.blockingStep': draftBlockingStep(schedule, issues), 'student.workflow.updatedAt': new Date() } }
    );
  }
}

/** The sessions of everything in a schedule except one group type of one offering (what the student still attends). */
function otherSessions(schedule, offerings, skipOfferingId, skipType) {
  const out = [];
  for (const e of schedule.entries) {
    const o = offerings.find((x) => String(x._id) === String(e.offering));
    if (!o) continue;
    for (const type of ['lecture', 'tutorial', 'lab']) {
      if (String(e.offering) === String(skipOfferingId) && type === skipType) continue;
      const g = e[`${type}Group`] && o.groups.id(e[`${type}Group`]);
      if (g) out.push(...g.sessions);
    }
  }
  return out;
}

/** CONTEST: leave exactly one free seat, in a group both students can move to without a clash. */
async function seedContest(term) {
  const offerings = await CourseOffering.find({ term: term._id, isPublished: true }).populate('course', 'code');
  const offering = offerings.find((o) => o.course.code === CONTEST.course);
  if (!offering) return;
  const people = await Promise.all(CONTEST.students.map((name) => User.findOne({ fullName: name, role: 'student' })));
  const schedules = await Promise.all(people.map((p) => p && StudentSchedule.findOne({ student: p._id, term: term._id })));
  if (schedules.some((sc) => !sc)) return;

  const currents = schedules.map((sc) => sc.entries.find((e) => String(e.offering) === String(offering._id))?.[`${CONTEST.type}Group`]);
  if (currents.some((c) => !c)) return;
  const busy = schedules.map((sc) => otherSessions(sc, offerings, offering._id, CONTEST.type));
  const groups = offering.groups.filter((g) => g.type === CONTEST.type);
  const target = groups.find(
    (g) => !currents.some((c) => String(c) === String(g._id)) && busy.every((taken) => !g.sessions.some((s) => taken.some((t) => clashes(s, t))))
  );
  if (!target) return;

  for (const g of groups) {
    const assigned = g._id.equals(target._id) ? Math.max(0, g.maxCapacity - 1) : g.maxCapacity; // one seat left, here only
    await CourseOffering.updateOne({ _id: offering._id }, { $set: { 'groups.$[g].assignedCount': assigned } }, { arrayFilters: [{ 'g._id': g._id }] });
  }
}

export default async function seed(ctx) {
  const term = ctx.currentTerm;
  await seedDrafts(term);
  const coordinator = ctx.coordinator ?? (await User.findOne({ role: 'coordinator' }));

  for (const { student: name, requests } of PLAN) {
    const student = await User.findOne({ fullName: name, role: 'student' });
    if (!student || (await StudentSchedule.exists({ student: student._id, term: term._id }))) continue; // never overwrite a schedule

    const { schedule, offerings, taken } = await buildSchedule(student, term);
    const advisor = student.student.assignedAdvisor ?? null;

    for (const r of requests) {
      const offering = offerings.find((o) => o.course.code === r.course);
      const entry = offering && schedule.entries.find((e) => String(e.offering) === String(offering._id));
      const currentGroupId = entry?.[`${r.type}Group`];
      if (!currentGroupId) continue; // the course or that group type isn't in this student's schedule

      const request = {
        student: student._id,
        schedule: schedule._id,
        term: term._id,
        advisor,
        offering: offering._id,
        course: offering.course._id,
        slotType: r.type,
        currentGroup: currentGroupId,
        note: r.note,
        status: r.status,
        createdAt: ago(r.daysAgo),
      };
      const reviewer = r.by === 'coordinator' ? coordinator?._id : advisor;
      if (r.status === 'rejected') Object.assign(request, { responseNote: r.response, reviewedBy: reviewer, reviewedAt: ago(Math.max(r.daysAgo - 1, 0)) });
      if (r.status === 'withdrawn') request.withdrawnAt = ago(Math.max(r.daysAgo - 1, 0));

      if (r.status === 'approved') {
        // really move the student's seat, exactly like Module 5's approval will
        const current = offering.groups.id(currentGroupId);
        const others = taken.filter((s) => !current.sessions.some((c) => sameSession(c, s)));
        const replacement = pickGroup(offering, r.type, others, [current._id]);
        if (!replacement) continue;
        await moveSlot({ offeringId: offering._id, fromGroupId: current._id, toGroupId: replacement._id });
        entry[`${r.type}Group`] = replacement._id;
        await schedule.save();
        Object.assign(request, {
          replacementGroup: replacement._id,
          responseNote: `Approved: you are now in ${r.type} ${replacement.groupNumber}.`,
          reviewedBy: reviewer,
          reviewedAt: ago(Math.max(r.daysAgo - 1, 0)),
        });
      }
      await SlotChangeRequest.create(request);
    }
    await syncSlotChangeWorkflow(student._id);
  }

  await seedContest(term);
}