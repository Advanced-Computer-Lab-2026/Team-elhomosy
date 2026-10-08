import { User, Notification } from '../../models/index.js';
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
 *    with dates spread over the last month, each linking to a real page.
 *
 * Runs LAST in seed/index.js so the notifications cover every account, including the real-email ones.
 */

// Add a team member's real GUC email here to let them receive the OTP. Student IDs are made up (not real IDs).
const REAL_EMAIL_ACCOUNTS = [
  { fullName: 'Habiba Ali Galal', email: 'habiba.aligalal@student.guc.edu.eg', studentId: '64-19001', major: 'CS', currentSemester: 7, studyGroup: '7CS2', gpa: 1.9 },
];

const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;
const ago = (ms) => new Date(Date.now() - ms);

/** One notification row. `daysAgo` sets when it arrived; `read` marks it read an hour later. */
function note(user, { title, message, type = 'general', link, daysAgo = 0, hoursAgo = 0, read = false }) {
  const createdAt = ago(daysAgo * DAY + hoursAgo * HOUR);
  return {
    user: user._id,
    title,
    message,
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
    link: '/profile',
    daysAgo: 30,
    read: true,
  });

export default async function seed(ctx) {
  const { currentTerm } = ctx;
  const termName = currentTerm ? `${currentTerm.season} ${currentTerm.academicYear}` : 'this term';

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
  const everyone = await User.find({});
  const ofRole = (role) => everyone.filter((u) => u.role === role);
  const admins = ofRole('admin');
  const coordinators = ofRole('coordinator');
  const advisors = ofRole('advisor');
  const students = ofRole('student');
  const advisingStudents = students.filter((s) => s.student?.studentType === 'advising');
  const normalStudents = students.filter((s) => s.student?.studentType !== 'advising');

  const advisorById = Object.fromEntries(advisors.map((a) => [String(a._id), a]));
  const rows = [];

  // Administrators
  for (const admin of admins) {
    rows.push(
      welcome(admin),
      note(admin, {
        title: 'Advising deadline approaching',
        message: `The advising deadline for ${termName} is coming up. Check the term dates are correct.`,
        link: '/terms',
        daysAgo: 2,
      }),
      note(admin, {
        title: 'Course offerings to publish',
        message: `Some course offerings for ${termName} are still drafts. Students only see published offerings.`,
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
            type: 'advisor_assigned',
            link: '/advisors',
            daysAgo: 1,
          })
        : note(coordinator, {
            title: 'Every advising student has an advisor',
            message: 'All advising students are assigned. You can still reassign them from the Advisors page.',
            link: '/advisors',
            daysAgo: 1,
            read: true,
          }),
      note(coordinator, {
        title: 'Schedule templates',
        message: 'Create or update the standard schedule templates before normal students are assigned to groups.',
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
        link: '/advising-students',
        daysAgo: 6,
        read: true,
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
            type: 'advisor_assigned',
            link: '/profile',
            daysAgo: 3,
          })
        : note(s, {
            title: 'Waiting for an advisor',
            message: 'The coordinator will assign you an advisor soon. You will be notified when it happens.',
            link: '/profile',
            daysAgo: 3,
            read: true,
          }),
      note(s, {
        title: 'Submit your scheduling preferences',
        message: 'Tell your advisor your preferred days, times and groups before the advising deadline.',
        link: '/preferences',
        hoursAgo: 20,
      })
    );
  }

  // Normal students (including the real-email accounts)
  for (const s of normalStudents) {
    rows.push(
      welcome(s),
      note(s, {
        title: 'Your schedule is available',
        message: `Your weekly schedule for ${termName} is ready to view.`,
        type: 'schedule_ready',
        link: '/my-schedule',
        daysAgo: 2,
      }),
      note(s, {
        title: 'Group swap window is open',
        message: 'You can request a whole-schedule swap to another group with the same courses before the swap deadline.',
        link: '/swap-groups',
        hoursAgo: 8,
      })
    );
  }

  await Notification.insertMany(rows);

  console.log(
    `    ${rows.length} notifications (${rows.filter((r) => !r.isRead).length} unread) for every seeded account\n` +
      `    Real-email accounts for the password-reset demo (password: ${env.SEED_PASSWORD}): ${realStudents.map((s) => s.email).join(', ')}`
  );
}
