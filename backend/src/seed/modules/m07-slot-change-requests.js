import { User, CourseOffering, StudentSchedule, SlotChangeRequest } from '../../models/index.js';
import { assignSlot, moveSlot } from '../../services/seats.js';
import { syncSlotChangeWorkflow } from '../../services/slotChangeWorkflow.js';

/**
 * Module 7 seed, part 2: slot-change requests (runs AFTER Module 9, because a request belongs to a schedule).
 * Gives Modules 5 (review), 9 (processing is blocked while pending) and 2 (notifications) real data to build on.
 *
 * Each student below gets a clash-free schedule that is "Ready for Student Review" for the current term (only if
 * they have no schedule for it yet), with real seats taken through the seat helper, and then these requests.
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
    ],
  },
  {
    student: 'Ali Ashraf', // CS, semester 3, a different advisor: TWO pending requests, one of them a LAB
    requests: [
      { course: 'CSEN 301', type: 'lab', status: 'pending', daysAgo: 2, note: 'My lab is the last slot on Sunday. Could I move to an earlier lab?' },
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
  }).populate('course', 'code');

  const taken = []; // sessions already in the student's week
  const entries = [];
  for (const o of offerings) {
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
  return { schedule, offerings, taken };
}

export default async function seed(ctx) {
  const term = ctx.currentTerm;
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
}