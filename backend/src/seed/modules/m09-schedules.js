import mongoose from 'mongoose';
import { User } from '../../models/User.js';
import { Term } from '../../models/Term.js';
import { AcademicRecord } from '../../models/AcademicRecord.js';
import { CourseOffering } from '../../models/CourseOffering.js';
import { StudentSchedule } from '../../models/StudentSchedule.js';
import { MandatoryRemovalRequest } from '../../models/MandatoryRemovalRequest.js';
import { ROLES } from '../../constants/enums.js';

/**
 * MODULE 9 SEED. Only the Module 9 owner edits this file.
 * ctx = { users, advisors, advisingStudents, normalStudents, admin, coordinator, courses, courseByCode, terms, currentTerm }
 *  1. A processed advising schedule for Seif Abdelrahman (reqs 31-33, 49).
 *  2. Mandatory-course removal requests for the Coordinator's review pages (reqs 65-68), see seedRemovalRequests.
 * Runs after Module 10, so the students' AcademicRecord rows already exist.
 */
export default async function seedM09(ctx) {
  console.log('Seeding Module 9: Student Schedules...');

  const studentEmail = 'seif.abdelrahman@student.guc.edu.eg';
  const student = await User.findOne({ email: studentEmail });
  if (!student) throw new Error(`Student not found: ${studentEmail}`);

  const currentTerm = await Term.findOne({ isCurrent: true });
  if (!currentTerm) throw new Error('Current academic term not defined.');

  // 1. Find 'in_progress' records for the current term
  const records = await AcademicRecord.find({
    student: student._id,
    academicYear: currentTerm.academicYear,
    season: currentTerm.season,
    status: 'in_progress'
  }).populate('course');

  if (!records || records.length === 0) {
    throw new Error(`No in_progress records found for student ${studentEmail} in the current term.`);
  }

  const entries = [];
  const occupiedSlots = new Set();

  // Course codes to seed: CSEN 501 and MATH 501
  const targets = ['CSEN 501', 'MATH 501'];

  for (const code of targets) {
    const record = records.find(r => r.course?.code === code || r.courseCode === code);
    if (!record) throw new Error(`Course ${code} not found in in_progress records for ${studentEmail}`);

    const courseId = record.course?._id || record._id;

    // Find published offering for this course and term
    const offering = await CourseOffering.findOne({
      course: courseId,
      term: currentTerm._id,
      isPublished: true
    });

    if (!offering) throw new Error(`No published offering found for course ${code} in the current term.`);

    // Helper to pick a group and avoid clashes
    const pickGroup = async (type) => {
      // Prefer high group numbers
      const groups = offering.groups
        .filter(g => g.type === type)
        .sort((a, b) => b.groupNumber - a.groupNumber);

      for (const group of groups) {
        const hasClash = group.sessions.some(s => occupiedSlots.has(`${s.day}-${s.startTime}`));
        if (!hasClash) {
          // Atomic update for capacity
          const updated = await CourseOffering.updateOne(
            {
              _id: offering._id,
              'groups._id': group._id,
              'groups.assignedCount': { $lt: group.maxCapacity }
            },
            { $inc: { 'groups.$.assignedCount': 1 } }
          );

          if (updated.modifiedCount === 1) {
            group.sessions.forEach(s => occupiedSlots.add(`${s.day}-${s.startTime}`));
            return group._id;
          }
        }
      }
      throw new Error(`Could not find available ${type} group for ${code} without clashes or capacity.`);
    };

    const lectureGroup = await pickGroup('lecture');
    const tutorialGroup = await pickGroup('tutorial');
    let labGroup = null;
    if (code === 'CSEN 501') {
      labGroup = await pickGroup('lab');
    }

    entries.push({
      offering: offering._id,
      course: courseId,
      lectureGroup,
      tutorialGroup,
      labGroup
    });
  }

  // Create or update StudentSchedule
  await StudentSchedule.findOneAndUpdate(
    { student: student._id, term: currentTerm._id },
    {
      kind: 'advising',
      template: null,
      status: 'processed',
      entries: entries,
      processedAt: new Date()
    },
    { upsert: true }
  );

  console.log(`Successfully seeded processed advising schedule for ${studentEmail}`);

  await seedRemovalRequests(ctx);
}

// ---------------------------------------------------------------- mandatory-course removal requests (reqs 65-68)

/**
 * 11 requests: 9 in the current term (Winter 2026/2027) and 2 in the previous term (Spring 2025/2026), so the
 * Coordinator's list can prove it defaults to the current term.
 * Every course is a real mandatory candidate in Module 10's records (never passed, latest attempt failed or
 * unattended), and the advisor is the student's assigned advisor. Mostafa Gamal and Nada Essam have no advisor,
 * so they have no requests. No StudentSchedule is created or changed here.
 *
 * Reason types (sheet: "incorrect mandatory designation due to first- or second-makeup eligibility, or deferral when
 * the student completed more than 157 hours or would otherwise take restricted pairs of CS, Math or Physics courses
 * in the same term"):
 *  - wrong_designation_makeup: Farida and Ali have one failed course, so a second makeup is still open to them.
 *    Seif's (three failed/unattended) and the unattended DE 303 are rejected for that reason.
 *  - deferral_over_157_hours: students with completedHours > 157 (checked below).
 *  - deferral_restricted_pair: the failed course would sit with in-progress CS courses (`pairWith`, checked below).
 */
const CURRENT = 'current';
const PREVIOUS = 'previous'; // Spring 2025/2026

const REMOVAL_REQUESTS = [
  {
    student: 'Ali Ashraf', course: 'CSEN 202', reasonType: 'wrong_designation_makeup', status: 'Rejected', term: CURRENT,
    submitted: [20, '10:15'], reviewed: [19, '13:40'],
    reason: "CSEN 202 is Ali's only failed course, so he is eligible for the second makeup. It should not be marked as a mandatory course this term.",
    note: "The second-makeup eligibility is not confirmed on the student's record yet. Attach the Examinations Office confirmation and resubmit.",
  },
  {
    student: 'Malak Hany', course: 'PHYS 202', reasonType: 'deferral_over_157_hours', status: 'Approved', term: CURRENT,
    submitted: [18, '09:30'], reviewed: [15, '11:00'],
    reason: 'Malak has completed 180 credit hours, more than 157, so PHYS 202 can be deferred to a later term without delaying her graduation.',
    note: 'Approved: more than 157 hours completed. PHYS 202 is deferred.',
  },
  {
    student: 'Seif Abdelrahman', course: 'COMM 401', reasonType: 'wrong_designation_makeup', status: 'Rejected', term: CURRENT,
    submitted: [16, '12:45'], reviewed: [14, '10:10'],
    reason: 'Seif failed COMM 401 in the Spring makeup. He should be allowed a second makeup instead of retaking the whole course.',
    note: 'Seif has three failed or unattended courses (COMM 401, EDPT 201 and DE 303). A second makeup is only available with one or two failed courses, so COMM 401 stays mandatory.',
  },
  {
    student: 'Hamza Wael', course: 'CSEN 702', reasonType: 'deferral_restricted_pair', status: 'Approved', term: CURRENT, pairWith: ['CSEN 901', 'CSEN 903'],
    submitted: [12, '11:20'], reviewed: [10, '14:30'],
    reason: 'Retaking CSEN 702 this term would put it in the same term as CSEN 901 and CSEN 903, a restricted pair of CS courses. Hamza has also completed 204 hours.',
    note: 'Approved: CSEN 702 is deferred to avoid the restricted CS pair with CSEN 901 and CSEN 903.',
  },
  {
    student: 'Rana Magdy', course: 'MNGT 601', reasonType: 'deferral_over_157_hours', status: 'Pending', term: CURRENT,
    submitted: [9, '10:05'],
    reason: 'Rana has completed 207 credit hours. MNGT 601 (unattended in Spring 2024/2025) can be deferred so she can focus on her semester 9 courses.',
  },
  {
    student: 'Jana Tamer', course: 'PHYSt 301', reasonType: 'deferral_over_157_hours', status: 'Pending', term: CURRENT,
    submitted: [6, '13:15'],
    reason: 'Jana has completed 180 credit hours and has already used both makeups for PHYSt 301. We ask to defer it to a later term.',
  },
  {
    student: 'Farida Mostafa', course: 'CSEN 202', reasonType: 'wrong_designation_makeup', status: 'Pending', term: CURRENT,
    submitted: [3, '09:50'],
    reason: "CSEN 202 is Farida's only failed course, so the second makeup is still open to her. It was marked as mandatory by mistake.",
  },
  {
    student: 'Youssef Ibrahim', course: 'PHYSt 301', reasonType: 'deferral_restricted_pair', status: 'Pending', term: CURRENT, pairWith: ['CSEN 701', 'CSEN 702', 'CSEN 703', 'CSEN 704'],
    submitted: [1, '15:25'],
    reason: 'Retaking PHYSt 301 this term would place it with CSEN 701, 702, 703 and 704, a restricted Physics and CS combination. We ask to defer it.',
  },
  {
    student: 'Ali Ashraf', course: 'CSEN 202', reasonType: 'wrong_designation_makeup', status: 'Pending', term: CURRENT,
    submitted: [0, '09:05'],
    reason: "Resubmitted with the Examinations Office confirmation: CSEN 202 is Ali's only failed course, so he is eligible for the second makeup.",
  },
  {
    student: 'Seif Abdelrahman', course: 'DE 303', reasonType: 'wrong_designation_makeup', status: 'Rejected', term: PREVIOUS,
    submitted: '2026-02-15T10:20:00', reviewed: '2026-02-18T12:05:00',
    reason: 'Seif missed DE 303 because of illness. He should sit the makeup instead of retaking the course.',
    note: 'DE 303 was unattended, and unattended courses have no makeup. The course stays mandatory.',
  },
  {
    student: 'Rana Magdy', course: 'DE 404', reasonType: 'deferral_over_157_hours', status: 'Approved', term: PREVIOUS,
    submitted: '2026-02-17T11:40:00', reviewed: '2026-02-19T09:30:00',
    reason: 'Rana has completed more than 157 credit hours. DE 404 (unattended in Spring 2023/2024) can be deferred.',
    note: 'Approved: more than 157 hours completed. DE 404 is deferred.',
  },
];

// What the self-check expects (change these together with the table above).
const EXPECTED = { total: 11, current: 9, Pending: 5, Approved: 3, Rejected: 3, minAdvisors: 3, reasonTypes: 3 };
const OVER_157_HOURS = 157;

/** [daysAgo, 'HH:mm'] -> that local day and time (never in the future); an ISO string -> that date. */
function when(value) {
  if (typeof value === 'string') return new Date(value);
  const [daysAgo, time] = value;
  const [h, m] = time.split(':').map(Number);
  const now = new Date();
  const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - daysAgo, h, m);
  return d > now ? new Date(now.getTime() - 60 * 1000) : d;
}

async function seedRemovalRequests(ctx) {
  const fail = (msg) => {
    throw new Error(`Module 9 seed (removal requests): ${msg}`);
  };

  const currentTerm = ctx.currentTerm;
  const previousTerm = ctx.terms.find((t) => !t.isCurrent && t.season === 'Spring' && t.academicYear === '2025/2026');
  if (!currentTerm) fail('no current term');
  if (!previousTerm) fail('the Spring 2025/2026 term is missing from seed/data/terms.js');
  if (!ctx.coordinator) fail('no coordinator account');

  // Fresh copies: Module 10 changes completedHours for Hamza and Rana after the users were created.
  const names = [...new Set(REMOVAL_REQUESTS.map((r) => r.student))];
  const students = await User.find({ role: ROLES.STUDENT, fullName: { $in: names } }).lean();
  const studentByName = new Map(students.map((s) => [s.fullName, s]));

  const docs = [];
  for (const r of REMOVAL_REQUESTS) {
    const label = `${r.student} / ${r.course}`;
    const student = studentByName.get(r.student);
    if (!student) fail(`student "${r.student}" not found`);
    if (!ctx.courseByCode[r.course]) fail(`course "${r.course}" is not in the catalogue`);

    const advisorId = student.student?.assignedAdvisor;
    if (!advisorId) fail(`${r.student} has no assigned advisor`);
    if (!ctx.advisors.some((a) => String(a._id) === String(advisorId))) fail(`${r.student}'s advisor is not a seeded advisor`);

    // Mandatory candidate (same rule as Module 10, req 61): never passed and the latest attempt is failed / unattended.
    // A course with an in-progress row is not a candidate (that row is always the latest).
    const attempts = await AcademicRecord.find({ student: student._id, courseCode: r.course }, 'status').lean();
    const statuses = attempts.map((a) => a.status);
    if (!statuses.some((s) => s === 'failed' || s === 'unattended') || statuses.includes('passed') || statuses.includes('in_progress')) {
      fail(`${label} is not a mandatory candidate in the academic records (${statuses.join(', ') || 'no attempts'})`);
    }

    if (r.reasonType === 'deferral_over_157_hours' && !(student.student.completedHours > OVER_157_HOURS)) {
      fail(`${label}: over-157-hours reason but ${r.student} has ${student.student.completedHours} hours`);
    }
    if (r.reasonType === 'deferral_restricted_pair') {
      const inProgress = await AcademicRecord.distinct('courseCode', {
        student: student._id,
        status: 'in_progress',
        courseCode: { $in: r.pairWith ?? [] },
      });
      if (!r.pairWith?.length || inProgress.length !== r.pairWith.length) {
        fail(`${label}: restricted-pair courses ${r.pairWith?.join(', ')} are not all in progress for ${r.student}`);
      }
    }

    const decided = r.status !== 'Pending';
    if (decided && (!r.reviewed || !r.note)) fail(`${label}: a ${r.status} request needs reviewed and note`);
    docs.push({
      student: student._id,
      advisor: advisorId,
      courseCode: r.course,
      reasonType: r.reasonType,
      reason: r.reason,
      term: r.term === CURRENT ? currentTerm._id : previousTerm._id,
      status: r.status,
      reviewedBy: decided ? ctx.coordinator._id : null,
      reviewedAt: decided ? when(r.reviewed) : null,
      coordinatorNotes: decided ? r.note : '',
      createdAt: when(r.submitted),
    });
  }

  // Oldest first, so Ali's rejected CSEN 202 request exists before his pending resubmission
  // (the model allows only one PENDING request per student and course).
  docs.sort((a, b) => a.createdAt - b.createdAt);
  for (const doc of docs) await MandatoryRemovalRequest.create(doc);

  // Self-check on what is now in the database.
  const count = (filter = {}) => MandatoryRemovalRequest.countDocuments(filter);
  const [total, current, pending, approved, rejected, advisors, reasonTypes] = await Promise.all([
    count(),
    count({ term: currentTerm._id }),
    count({ status: 'Pending' }),
    count({ status: 'Approved' }),
    count({ status: 'Rejected' }),
    MandatoryRemovalRequest.distinct('advisor'),
    MandatoryRemovalRequest.distinct('reasonType'),
  ]);
  const got = { total, current, Pending: pending, Approved: approved, Rejected: rejected };
  for (const [key, value] of Object.entries(got)) {
    if (value !== EXPECTED[key]) fail(`expected ${EXPECTED[key]} ${key} requests, found ${value}`);
  }
  if (advisors.length < EXPECTED.minAdvisors) fail(`expected at least ${EXPECTED.minAdvisors} advisors, found ${advisors.length}`);
  if (reasonTypes.length !== EXPECTED.reasonTypes) fail(`expected ${EXPECTED.reasonTypes} reason types, found ${reasonTypes.length}`);

  console.log(
    `    Removal requests: ${total} (${current} in ${currentTerm.season} ${currentTerm.academicYear}) · ` +
      `${pending} pending, ${approved} approved, ${rejected} rejected · ${advisors.length} advisors`
  );
}
