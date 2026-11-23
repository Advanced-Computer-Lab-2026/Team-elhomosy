import { User, Notification, GraduationPlan, ExitExamRequest } from '../../models/index.js';
import { env } from '../../config/env.js';

/**
 * Seed data for Email, OTP & Notifications (Module 2). Only this module's owner edits this file.
 * ctx = { users, advisors, advisingStudents, normalStudents, admin, coordinator, courses, courseByCode, terms, currentTerm }
 *
 * 1. REAL_EMAIL_ACCOUNTS: accounts that use a team member's REAL GUC email, so the password-reset code (req 2)
 *    really arrives in an inbox. They are extra NORMAL students, so the evaluation counts
 *    (10 advising students, 5 advisors, ...) stay the same. Emails only really send when SMTP_* is set in .env;
 *    otherwise they are printed in the API terminal.
 * 2. Sample notifications for EVERY seeded user (req 5), matched to their role: a mix of read and unread,
 *    with dates spread over the last month. Each has a short `message` (list) plus a `sender` and longer
 *    `details` that the notifications page shows in a pop-up when the user opens it.
 * 3. PROBATION_HISTORY (req 118): two probation students reach 2+ consecutive probation semesters, so the
 *    server sends them the probation warning email when it starts.
 * 4. GRADUATION_DEMO (reqs 114, 115): an ACCEPTED graduation plan + an approved exit exam (Rana Magdy) and a plan
 *    still under review + a pending exit exam (Malak Hany), so the student's Graduation Plan page shows both cases.
 *    Skipped when another module's seed already created graduation plans / exit exams for those students.
 *
 * Runs LAST in seed/index.js so the notifications cover every account, including the real-email ones.
 */

// Add a team member's real GUC email here to let them receive the OTP. Student IDs are made up (not real IDs).
const REAL_EMAIL_ACCOUNTS = [
  { fullName: 'Habiba Ali Galal', email: 'habiba.aligalal@student.guc.edu.eg', studentId: '64-19001', major: 'CS', currentSemester: 7, studyGroup: '7CS2', gpa: 1.9 },
];

// studentId -> consecutive probation semesters (req 118). Both students are on probation in seed/data/users.js.
const PROBATION_HISTORY = {
  '58-10231': 2, // Youssef Ibrahim: second consecutive probation semester -> warning email
  '55-30112': 3, // Hamza Wael: third -> warning email
};

const SYSTEM = 'GUC Scheduling (automatic)';
const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;
const ago = (ms) => new Date(Date.now() - ms);
const firstName = (u) => u.fullName.replace(/^Dr\.\s+/, '').split(' ')[0];
const lines = (...paragraphs) => paragraphs.filter(Boolean).join('\n\n');

/** One notification row. `daysAgo` sets when it arrived; `read` marks it read an hour later. */
function note(user, { title, message, details, sender = SYSTEM, type = 'general', link, daysAgo = 0, hoursAgo = 0, read = false }) {
  const createdAt = ago(daysAgo * DAY + hoursAgo * HOUR);
  return {
    user: user._id,
    title,
    message,
    details,
    sender,
    type,
    link,
    isRead: read,
    readAt: read ? new Date(createdAt.getTime() + HOUR) : null,
    createdAt,
    updatedAt: createdAt,
  };
}

const welcome = (user) =>
  note(user, {
    title: 'Welcome to GUC Scheduling',
    message: 'Your account is ready. You can view your profile and notifications from the sidebar.',
    details: lines(
      `Hi ${firstName(user)},`,
      'Welcome to GUC Scheduling, the system that replaces paper-based advising and scheduling at the GUC.',
      'Use the sidebar to move between your pages. Your profile shows your account details, and this Notifications page keeps every update about your account, schedule and requests in one place.',
      'Unread notifications have a dot next to them. Open one to read it in full, or use "Mark all as read" to clear them all at once.'
    ),
    daysAgo: 30,
    read: true,
  });

export default async function seed(ctx) {
  // ---- 1. Real-email accounts (req 2 demo) ----
  const realStudents = await User.create(
    REAL_EMAIL_ACCOUNTS.map((a) => ({
      fullName: a.fullName,
      email: a.email,
      role: 'student',
      password: env.SEED_PASSWORD,
      student: {
        studentId: a.studentId,
        studentType: 'normal',
        major: a.major,
        currentSemester: a.currentSemester,
        studyGroup: a.studyGroup,
        gpa: a.gpa,
        academicStanding: 'good',
        completedHours: (a.currentSemester - 1) * 30,
        workflow: { status: null, blockingStep: 'Coordinator must assign a schedule group', updatedAt: new Date() },
      },
    }))
  );

  // ---- 2. Notifications for everyone (req 5) ----
  // Read every account from the database (not ctx), so users added by other modules' seeds get notifications too.
  const rows = await buildNotifications(ctx.currentTerm, await User.find({}));
  await Notification.insertMany(rows);

  // ---- 3. Probation history (req 118) ----
  // The base seed gives every probation student 1 consecutive probation semester. Two of them have now stayed on
  // probation for a second (or third) semester, so the server emails them the warning the first time it starts
  // (services/probationWarnings.js). Ali Ashraf stays at 1, so the Probation warnings page shows "Not due yet" too.
  const updated = [];
  for (const [studentId, semesters] of Object.entries(PROBATION_HISTORY)) {
    const { modifiedCount } = await User.updateOne(
      { 'student.studentId': studentId, 'student.academicStanding': 'probation' },
      { $set: { 'student.consecutiveProbationSemesters': semesters } }
    );
    if (modifiedCount) updated.push(`${studentId} (${semesters})`);
  }

  // ---- 4. Graduation plan + exit exam demo (reqs 114, 115) ----
  const graduation = await seedGraduationDemo(ctx).catch((err) => `skipped (${err.message})`); // never breaks the seed
  const exitExams = await seedExitExamDemo(ctx).catch((err) => `skipped (${err.message})`);

  console.log(
    `    ${rows.length} notifications (${rows.filter((r) => !r.isRead).length} unread) for every seeded account\n` +
      `    Real-email accounts for the password-reset demo (password: ${env.SEED_PASSWORD}): ${realStudents.map((s) => s.email).join(', ')}\n` +
      `    Consecutive probation semesters (warning email due at 2+): ${updated.join(', ') || 'none'}
` +
      `    Graduation plan page (reqs 114, 115): ${graduation}
` +
      `    Exit exams (reqs 108, 109): ${exitExams}`
  );
}

// studentId of the demo students (seed/data/users.js)
const GRADUATION_DEMO = { accepted: '55-31940', underReview: '58-11420' }; // Rana Magdy, Malak Hany

/**
 * Reqs 103-115: Rana Magdy's ACCEPTED plan (visible to her, req 114) and Malak Hany's plans: a REJECTED first version
 * (kept as a record, req 113), an APPROVED exit exam for her only failed course (reqs 108, 109, 115) and her complete
 * SUBMITTED plan waiting for the Coordinator (req 110). Every plan follows the API's rules (req 103, 107).
 */
async function seedGraduationDemo(ctx) {
  const accepted = await User.findOne({ 'student.studentId': GRADUATION_DEMO.accepted });
  const underReview = await User.findOne({ 'student.studentId': GRADUATION_DEMO.underReview });
  if (!accepted || !underReview) return 'skipped (demo students not found)';
  const ids = [accepted._id, underReview._id];
  if ((await GraduationPlan.exists({ student: { $in: ids } })) || (await ExitExamRequest.exists({ student: { $in: ids } }))) {
    return 'skipped (another seed already added plans / exit exams)';
  }

  // Malak's terms: the Spring of the current academic year, then the next Winter, written as the API does ("2026/2027")
  const startYear = Number(String(ctx.currentTerm?.academicYear ?? '2026/2027').slice(0, 4)) || 2026;
  const MALAK_SPRING = `${startYear}/${startYear + 1}`;
  const MALAK_WINTER = `${startYear + 1}/${startYear + 2}`;
  const coordinator = ctx.coordinator?._id ?? (await User.findOne({ role: 'coordinator' }))?._id ?? null;
  const anyAdvisor = (await User.findOne({ role: 'advisor' }))?._id;
  const advisorOf = (u) => u.student.assignedAdvisor ?? anyAdvisor;

  await ExitExamRequest.create([
    {
      // req 108-109: PHYS 202 is Malak's only remaining failed course. Her 53 remaining hours don't fit in the two terms
      // before graduation (24 h each), so it can't be placed: the Coordinator approved an exit exam.
      student: underReview._id,
      advisor: advisorOf(underReview),
      courseCode: 'PHYS 202',
      reasonType: 'no_valid_placement',
      reason: 'Her 53 remaining hours do not fit in the two terms before graduation (24 h each), and PHYS 202 is offered only in Spring. It cannot be placed before she graduates.',
      status: 'Approved',
      coordinatorNotes: 'Approved: PHYS 202 is the only remaining failed course and cannot be placed in time. Book the exit exam with the examinations office.',
      decidedBy: coordinator,
      decidedAt: new Date(Date.now() - 6 * DAY),
      createdAt: new Date(Date.now() - 8 * DAY),
    },
  ]);

  await GraduationPlan.create([
    {
      student: accepted._id,
      advisor: advisorOf(accepted),
      status: 'Accepted',
      submittedAt: new Date(Date.now() - 6 * DAY),
      coordinatorNotes: 'Accepted. Follow the plan to graduate by the end of the year.',
      decidedBy: coordinator, // req 113: who accepted it and when (shown on the Coordinator's Graduation plans page)
      decidedAt: new Date(Date.now() - 5 * DAY),
      // Rana Magdy (semester 9 DMET, no failed course, 10 remaining courses, 34 h), checked against the API's plan rules:
      // every remaining course in a term that offers it, each term within its 24 h limit (semester 10)
      terms: [
        // 24 h: every Spring-only course and the first semester-10 elective
        { season: 'Spring', year: MALAK_SPRING, plannedCourses: ['MNGT 601', 'DMET 1001', 'DMET 1002', 'DMET 1003', 'HUMA 1001', 'SEMR 1001', 'ELECTIVE-10-I'] },
        // 4 h: DE 404 is the one remaining course offered in Summer
        { season: 'Summer', year: MALAK_SPRING, plannedCourses: ['DE 404'] },
        // 6 h: the bachelor project and the last elective
        { season: 'Winter', year: MALAK_WINTER, plannedCourses: ['BACHELOR-PROJECT', 'ELECTIVE-10-II'] },
      ],
    },
    // Malak Hany (semester 7 DMET, 14 remaining courses, 53 h), checked against the API's plan rules (req 103):
    // every remaining course placed in a term that offers it, prerequisites passed or earlier, each term within its
    // 24 h limit (semester 8 and up), and PHYS 202 covered by the approved exit exam (req 107). No remaining course is
    // offered in Summer, so the plan uses the next Spring and Winter.
    {
      // the first version, rejected (req 113): kept as a read-only record with the Coordinator's reply
      student: underReview._id,
      advisor: advisorOf(underReview),
      status: 'Rejected',
      submittedAt: new Date(Date.now() - 12 * DAY),
      coordinatorNotes:
        'Rejected: PHYS 202 is not in any term. Place it, or request an exit exam if it cannot be placed before graduation, then resubmit.',
      decidedBy: coordinator,
      decidedAt: new Date(Date.now() - 10 * DAY),
      terms: [
        { season: 'Spring', year: MALAK_SPRING, plannedCourses: ['DMET 1001', 'DMET 1002', 'DMET 1003', 'HUMA 1001', 'SEMR 1001', 'ELECTIVE-9-I', 'BACHELOR-PROJECT'] },
        { season: 'Winter', year: MALAK_WINTER, plannedCourses: ['DMET 901', 'DMET 902', 'DMET 904', 'ELECTIVE-9-II', 'ELECTIVE-10-I', 'ELECTIVE-10-II'] },
      ],
      createdAt: new Date(Date.now() - 13 * DAY),
    },
    {
      // the corrected plan, waiting for the Coordinator (reqs 107, 110): PHYS 202 is left to the approved exit exam
      student: underReview._id,
      advisor: advisorOf(underReview),
      status: 'Submitted', // still waiting for the Coordinator: the student must NOT see it yet
      submittedAt: new Date(Date.now() - DAY),
      exitExamCourse: 'PHYS 202',
      terms: [
        // 24 h: the Spring-only courses, the first semester-9 elective and the bachelor project
        { season: 'Spring', year: MALAK_SPRING, plannedCourses: ['DMET 1001', 'DMET 1002', 'DMET 1003', 'HUMA 1001', 'SEMR 1001', 'ELECTIVE-9-I', 'BACHELOR-PROJECT'] },
        // 24 h: the Winter-only courses and the remaining electives
        { season: 'Winter', year: MALAK_WINTER, plannedCourses: ['DMET 901', 'DMET 902', 'DMET 904', 'ELECTIVE-9-II', 'ELECTIVE-10-I', 'ELECTIVE-10-II'] },
      ],
      createdAt: new Date(Date.now() - 2 * DAY),
    },
  ]);
  return `${accepted.fullName} has an accepted plan (Spring, Summer, Winter); ${underReview.fullName} has a rejected plan, an approved exit exam (PHYS 202) and a complete plan under review`;
}

/**
 * Reqs 108-109: more exit-exam requests, so the Coordinator's page has pending, approved and rejected ones.
 * Each student has EXACTLY ONE remaining failed course and the request is for that course (the API's rule), and each
 * request is sent by the student's own Advisor. The current term is Winter 2026/2027, so:
 *  - Pending: Hamza (semester 9) graduates after Spring and CSEN 702 is offered only in Winter; Youssef (semester 7)
 *    has a Winter-only course whose next Winter already holds a full 24 h of semester-9 courses.
 *  - Approved: Jana (same situation as Youssef, decided).
 * (Yara Mohsen is left out: Module 6 creates her after this seed, as its own draft-builder demo student.)
 *  - Rejected: Seif (semester 5) and Ali (semester 3) have many terms left, so the course can still be repeated.
 * Malak Hany's approved PHYS 202 request comes from seedGraduationDemo above.
 */
const EXIT_EXAM_DEMO = [
  {
    studentId: '55-30112', // Hamza Wael
    courseCode: 'CSEN 702',
    reasonType: 'not_offered',
    reason: 'Hamza is in semester 9 and graduates after Spring 2026/2027. CSEN 702 is offered only in Winter, so the next time it runs is after his graduation.',
    status: 'Pending',
    daysAgo: 1,
  },
  {
    studentId: '58-10231', // Youssef Ibrahim
    courseCode: 'PHYSt 301',
    reasonType: 'no_valid_placement',
    reason: 'PHYSt 301 runs only in Winter and his Winter 2027/2028 term is full (24 h) with semester-9 courses that are also Winter-only. No other Winter remains before he graduates.',
    status: 'Pending',
    daysAgo: 3,
  },
  {
    studentId: '58-12876', // Jana Tamer
    courseCode: 'PHYSt 301',
    reasonType: 'no_valid_placement',
    reason: 'PHYSt 301 is offered only in Winter and her last Winter (2027/2028) is already at the 24 h limit with required semester-9 courses.',
    status: 'Approved',
    note: 'Approved: PHYSt 301 cannot be placed before graduation. Register her for the exit exam with the examinations office.',
    daysAgo: 9,
    decidedDaysAgo: 7,
  },
  {
    studentId: '61-20318', // Seif Abdelrahman
    courseCode: 'COMM 401',
    reasonType: 'not_offered',
    reason: 'COMM 401 is not offered this Winter and Seif would like to finish it without waiting for Spring.',
    status: 'Rejected',
    note: 'Rejected: Seif is in semester 5 and COMM 401 runs every Spring, so he can repeat it in Spring 2026/2027. Place it there in his plan.',
    daysAgo: 11,
    decidedDaysAgo: 10,
  },
  {
    studentId: '64-10045', // Ali Ashraf
    courseCode: 'CSEN 202',
    reasonType: 'no_valid_placement',
    reason: 'Ali has a heavy Spring ahead and the advisor suggests covering CSEN 202 with an exit exam instead of repeating it.',
    status: 'Rejected',
    note: 'Rejected: Ali is in semester 3 with many terms left. CSEN 202 is offered every Spring, so it must be repeated, not replaced by an exit exam.',
    daysAgo: 6,
    decidedDaysAgo: 4,
  },
];

async function seedExitExamDemo(ctx) {
  const coordinator = ctx.coordinator?._id ?? (await User.findOne({ role: 'coordinator' }))?._id ?? null;
  const students = await User.find({ 'student.studentId': { $in: EXIT_EXAM_DEMO.map((e) => e.studentId) } })
    .select('fullName student.studentId student.assignedAdvisor')
    .lean();
  const byId = Object.fromEntries(students.map((s) => [s.student.studentId, s]));
  const rows = [];
  for (const e of EXIT_EXAM_DEMO) {
    const student = byId[e.studentId];
    // one request per student and course, as the API allows; skip a student who is missing or has no Advisor
    if (!student?.student?.assignedAdvisor) continue;
    if (await ExitExamRequest.exists({ student: student._id, courseCode: e.courseCode })) continue;
    const decided = e.status !== 'Pending';
    rows.push({
      student: student._id,
      advisor: student.student.assignedAdvisor,
      courseCode: e.courseCode,
      reasonType: e.reasonType,
      reason: e.reason,
      status: e.status,
      coordinatorNotes: decided ? e.note : '',
      decidedBy: decided ? coordinator : null,
      decidedAt: decided ? new Date(Date.now() - e.decidedDaysAgo * DAY) : null,
      createdAt: new Date(Date.now() - e.daysAgo * DAY),
    });
  }
  if (rows.length) await ExitExamRequest.insertMany(rows);
  const count = (st) => rows.filter((x) => x.status === st).length;
  return `${rows.length} more requests (${count('Pending')} pending, ${count('Approved')} approved, ${count('Rejected')} rejected)`;
}

/**
 * The sample notifications (req 5) for the given accounts, matched to each one's role. Returns rows for insertMany.
 * Also used by scripts/seedNotifications.js, which adds them to accounts that have none WITHOUT wiping the database.
 */
export async function buildNotifications(currentTerm, everyone) {
  const termName = currentTerm ? `${currentTerm.season} ${currentTerm.academicYear}` : 'this term';
  const fmt = (d) => (d ? new Date(d).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' }) : null);
  const advisingDeadline = fmt(currentTerm?.advisingDeadline);
  const swapDeadline = fmt(currentTerm?.swapDeadline);
  // A deadline ends at the end of its day.
  const passed = (d) => (d ? Date.now() > new Date(d).setHours(23, 59, 59, 999) : false);
  const advisingClosed = passed(currentTerm?.advisingDeadline);
  const swapClosed = passed(currentTerm?.swapDeadline);

  const ofRole = (role) => everyone.filter((u) => u.role === role);
  const admins = ofRole('admin');
  const coordinators = ofRole('coordinator');
  const advisors = ofRole('advisor');
  const students = ofRole('student');
  const advisingStudents = students.filter((s) => s.student?.studentType === 'advising');
  const normalStudents = students.filter((s) => s.student?.studentType !== 'advising');

  const coordinatorLabel = coordinators[0] ? `${coordinators[0].fullName} (Coordinator)` : 'The coordinator';
  const adminLabel = admins[0] ? `${admins[0].fullName} (Administrator)` : 'The administrator';
  const advisorById = Object.fromEntries(advisors.map((a) => [String(a._id), a]));
  const rows = [];

  // Administrators
  for (const admin of admins) {
    rows.push(
      welcome(admin),
      note(admin, {
        title: advisingClosed ? 'Advising deadline has passed' : 'Advising deadline approaching',
        message: advisingClosed
          ? `The advising deadline for ${termName} was ${advisingDeadline}. Check the term dates are correct.`
          : `The advising deadline for ${termName} is coming up. Check the term dates are correct.`,
        details: lines(
          `Hi ${firstName(admin)},`,
          advisingClosed
            ? `The advising deadline for ${termName} was ${advisingDeadline}. Advising students can no longer submit or update their scheduling preferences, and advisors can no longer change draft schedules.`
            : `The advising deadline for ${termName} is ${advisingDeadline ? `on ${advisingDeadline}` : 'coming up soon'}. After it passes, advising students can no longer submit or update their scheduling preferences, and advisors can no longer change draft schedules.`,
          'Please check the term dates on the Academic Terms page:\n• Term start and end\n• Teaching start and end\n• Advising deadline\n• Normal-student whole-schedule swap deadline',
          'If a date needs to change, update the term before the deadline so nobody gets blocked by mistake.'
        ),
        link: '/terms',
        daysAgo: 2,
      }),
      note(admin, {
        title: 'Course offerings to publish',
        message: `Some course offerings for ${termName} are still drafts. Students only see published offerings.`,
        details: lines(
          `Hi ${firstName(admin)},`,
          `Some course offerings for ${termName} are still saved as drafts.`,
          'Only published offerings appear in schedule creation, graduation planning and slot-change requests, so a course without a published offering cannot be scheduled for any student.',
          'Open Course Offerings, review the lecture, tutorial and lab groups of each draft (days, times, rooms and capacity), then publish them for the term.'
        ),
        sender: coordinatorLabel,
        link: '/offerings',
        hoursAgo: 5,
      })
    );
  }

  // Coordinators
  const unassigned = advisingStudents.filter((s) => !s.student.assignedAdvisor);
  for (const coordinator of coordinators) {
    rows.push(
      welcome(coordinator),
      unassigned.length
        ? note(coordinator, {
            title: 'Advising students without an advisor',
            message: `${unassigned.length} advising ${unassigned.length === 1 ? 'student needs' : 'students need'} an advisor: ${unassigned.map((s) => s.fullName).join(', ')}.`,
            details: lines(
              `Hi ${firstName(coordinator)},`,
              `${unassigned.length} advising ${unassigned.length === 1 ? 'student does' : 'students do'} not have an advisor yet:`,
              unassigned.map((s) => `• ${s.fullName} (${s.student.studentId}), ${s.student.major}, semester ${s.student.currentSemester}`).join('\n'),
              'Until an advisor is assigned, nobody can start their draft schedule. Open Students, filter Student type: Advising and Advisor: Unassigned, then use Assign on each row. The advisor is notified automatically.'
            ),
            type: 'advisor_assigned',
            link: '/students?type=advising&advisor=none',
            daysAgo: 1,
          })
        : note(coordinator, {
            title: 'Every advising student has an advisor',
            message: 'All advising students are assigned. You can still reassign them from the Students page.',
            details: lines(
              `Hi ${firstName(coordinator)},`,
              'Every advising student currently has an advisor.',
              "You can still reassign an advising student from the Students page. Reassigning keeps the student's schedule, requests, plans and advisor history."
            ),
            link: '/students?type=advising',
            daysAgo: 1,
            read: true,
          }),
      note(coordinator, {
        title: 'Schedule templates',
        message: 'Create or update the standard schedule templates before normal students are assigned to groups.',
        details: lines(
          `Hi ${firstName(coordinator)},`,
          `Normal students get their schedule from the published template of their major, semester and study group. Please make sure every group has an up-to-date template for ${termName}.`,
          'After the templates are ready, assign or reassign normal students to their standard schedule groups so their processed schedules can be created.'
        ),
        sender: adminLabel,
        link: '/templates',
        daysAgo: 4,
        read: true,
      })
    );
  }

  // Advisors: one note per assigned student (like Module 5's assign action), plus a season reminder
  for (const advisor of advisors) {
    rows.push(welcome(advisor));
    if (!advisor.advisor?.inAdvisingSystem) continue;
    rows.push(
      note(advisor, {
        title: 'Advising season has started',
        message: `Advising for ${termName} is open. Review your advising students and start their draft schedules.`,
        details: lines(
          `Dear ${advisor.fullName},`,
          `Advising for ${termName} is now open${advisingDeadline ? ` and closes on ${advisingDeadline}` : ''}.`,
          'Please review your advising students, check their academic history, failed and unattended courses and submitted preferences, then start their draft schedules.',
          'Use the Advisor filter "Me (my assigned students)" on the Advising Students page to see only the students assigned to you.'
        ),
        sender: coordinatorLabel,
        link: '/advising-students',
        daysAgo: 6,
      })
    );
  }
  advisingStudents.forEach((s, i) => {
    const advisor = advisorById[String(s.student.assignedAdvisor)];
    if (!advisor) return;
    rows.push(
      note(advisor, {
        title: 'New advising student',
        message: `${s.fullName} (${s.student.studentId}) was assigned to you.`,
        details: lines(
          `Dear ${advisor.fullName},`,
          `${s.fullName} was assigned to you as an advising student.`,
          [
            `• Student ID: ${s.student.studentId}`,
            `• Email: ${s.email}`,
            `• Major: ${s.student.major}, semester ${s.student.currentSemester}`,
            s.student.gpa != null && `• GPA: ${s.student.gpa}`,
            `• Academic standing: ${s.student.academicStanding === 'probation' ? 'Probation' : 'Good standing'}`,
          ]
            .filter(Boolean)
            .join('\n'),
          'Open the student from the Advising Students page to see their academic history and preferences before you start the draft schedule.'
        ),
        sender: coordinatorLabel,
        type: 'advisor_assigned',
        link: `/advising-students/${s._id}`,
        daysAgo: 3,
        hoursAgo: i,
        read: i % 3 === 0,
      })
    );
  });

  // Advising students
  for (const s of advisingStudents) {
    const advisor = advisorById[String(s.student.assignedAdvisor)];
    rows.push(
      welcome(s),
      advisor
        ? note(s, {
            title: 'Advisor assigned',
            message: `${advisor.fullName} (${advisor.email}) is now your advisor.`,
            details: lines(
              `Hi ${firstName(s)},`,
              `${advisor.fullName} is now your academic advisor for ${termName}.`,
              `You can contact your advisor at ${advisor.email}. Your advisor will build your draft schedule, and you will be notified when it is ready for your review.`,
              'Before then, submit your scheduling preferences so your advisor knows your preferred days, times and groups.'
            ),
            sender: coordinatorLabel,
            type: 'advisor_assigned',
            link: '/profile',
            daysAgo: 3,
          })
        : note(s, {
            title: 'Waiting for an advisor',
            message: 'The coordinator will assign you an advisor soon. You will be notified when it happens.',
            details: lines(
              `Hi ${firstName(s)},`,
              'You do not have an advisor yet. The coordinator will assign one to you soon, and you will get a notification as soon as it happens.',
              'You can already submit your scheduling preferences in the meantime.'
            ),
            sender: coordinatorLabel,
            link: '/profile',
            daysAgo: 3,
            read: true,
          }),
      note(s, {
        title: 'Submit your scheduling preferences',
        message: 'Tell your advisor your preferred days, times and groups before the advising deadline.',
        details: lines(
          `Hi ${firstName(s)},`,
          `Please submit your scheduling preferences for ${termName}${advisingDeadline ? ` before ${advisingDeadline}` : ' before the advising deadline'}.`,
          'You can choose:\n• Preferred and avoided days\n• Preferred and avoided time ranges\n• Preferred groups\n• Desired days off\n• An optional note to your advisor',
          'Preferences are ranked by priority and are not guaranteed: they cannot override mandatory courses, prerequisites, capacity, clash rules or credit-hour limits. A student with no preferences can still get a schedule.'
        ),
        link: '/preferences',
        hoursAgo: 20,
      })
    );
  }

  // Normal students (including the real-email accounts)
  for (const s of normalStudents) {
    // A normal student has a schedule once they are in a study group (workflow status set, e.g. "Schedule Assigned").
    const hasSchedule = Boolean(s.student?.workflow?.status);
    rows.push(
      welcome(s),
      hasSchedule
        ? note(s, {
        title: 'Your schedule is available',
        message: `Your weekly schedule for ${termName} is ready to view.`,
        details: lines(
          `Hi ${firstName(s)},`,
          `Your weekly schedule for ${termName} is ready. It was created from the standard schedule of your study group${s.student?.studyGroup ? ` (${s.student.studyGroup})` : ''}.`,
          'Open My Schedule to see every lecture, tutorial and lab with its day, time and room. You can also download or print it.',
          'If something looks wrong, contact the coordinator.'
        ),
        sender: coordinatorLabel,
        type: 'schedule_ready',
        link: '/my-schedule',
        daysAgo: 2,
      })
        : note(s, {
            title: 'Waiting for your study group',
            message: `The coordinator will assign you to a study group for ${termName}. Your schedule appears once you are assigned.`,
            details: lines(
              `Hi ${firstName(s)},`,
              `You are not in a study group for ${termName} yet. The coordinator assigns normal students to a group, and your weekly schedule is created from that group's standard schedule.`,
              'You will be able to see it on My Schedule as soon as you are assigned.'
            ),
            sender: coordinatorLabel,
            link: '/my-schedule',
            daysAgo: 2,
          }),
      swapClosed
        ? note(s, {
            title: 'Group swap window has closed',
            message: `Whole-schedule swaps for ${termName} closed${swapDeadline ? ` on ${swapDeadline}` : ''}.`,
            details: lines(
              `Hi ${firstName(s)},`,
              `The swap deadline for ${termName}${swapDeadline ? ` was ${swapDeadline}` : ' has passed'}, so whole-schedule swap requests are closed for this term.`,
              'You can still open Swap Groups to compare the groups with exactly your courses, but you can no longer mark a group as desired.'
            ),
            link: '/swap-groups',
            hoursAgo: 8,
          })
        : note(s, {
            title: 'Group swap window is open',
            message: 'You can request a whole-schedule swap to another group with the same courses before the swap deadline.',
            details: lines(
              `Hi ${firstName(s)},`,
              `You can now request a whole-schedule swap${swapDeadline ? ` until ${swapDeadline}` : ' before the swap deadline'}.`,
              'Only groups in the same term with exactly the same set of courses as yours are shown, so you never gain or lose a course. Open Swap Groups to compare their full weekly schedules.',
              'After the deadline, swap requests are closed for this term.'
            ),
            link: '/swap-groups',
            hoursAgo: 8,
          })
    );
  }

  return rows;
}
