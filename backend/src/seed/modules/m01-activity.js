import { fileURLToPath } from 'node:url';
import { ScheduleActivity, SCHEDULE_ACTIONS } from '../../models/ScheduleActivity.js';
import { User } from '../../models/User.js';

/**
 * MODULE 1 seed (Sprint 2): schedule activity history (reqs 123-125).
 * ctx = { users, advisors, advisingStudents, normalStudents, admin, coordinator, courses, courseByCode, terms, currentTerm }
 *
 * Real entries come from Module 9 calling logActivity() when it processes or reopens a schedule. Until then (and for
 * the evaluation) these entries give the history page data that covers every filter and search:
 *  - both actions, processed and reopened (with a reason), across about four weeks (date-range filter)
 *  - several students, including a schedule processed, reopened and processed again (versions 1 -> 2)
 *  - staff of every kind: advisors, the Coordinator, and Dr. Laila Samir, who is no longer in the advising system:
 *    her old entries stay, with her name and email as they were (req 12)
 *
 * Run it on its own (adds entries to the CURRENT database, deletes nothing, skips if history already exists):
 *   cd backend && node src/seed/modules/m01-activity.js
 * Only the Module 1 owner edits this file.
 */

const P = SCHEDULE_ACTIONS.PROCESSED;
const R = SCHEDULE_ACTIONS.REOPENED;

// [student full name, action, schedule version, staff (advisor full name or 'coordinator'), days ago, hour, reason?]
const HISTORY = [
  ['Youssef Ibrahim', P, 1, 'Dr. Laila Samir', 27, 10],
  ['Youssef Ibrahim', R, 1, 'coordinator', 20, 12, 'Student failed CSEN 501 in the makeup exam, so the schedule needs that course again.'],
  ['Youssef Ibrahim', P, 2, 'Dr. Ahmed Mansour', 18, 9],
  ['Malak Hany', P, 1, 'Dr. Ahmed Mansour', 15, 11],
  ['Seif Abdelrahman', P, 1, 'Dr. Mariam Khaled', 12, 14],
  ['Hamza Wael', P, 1, 'Dr. Omar Sherif', 10, 13],
  ['Hamza Wael', R, 1, 'Dr. Omar Sherif', 6, 10, 'Approved extra credit hours for the bachelor project; adding the project to the schedule.'],
  ['Hamza Wael', P, 2, 'coordinator', 5, 15],
  ['Jana Tamer', P, 1, 'Dr. Omar Sherif', 4, 12],
  ['Rana Magdy', P, 1, 'Dr. Karim Adel', 3, 9],
  ['Rana Magdy', R, 1, 'coordinator', 1, 11, 'Lab group of DMET 901 was cancelled by the faculty; the student needs a new lab slot.'],
  ['Ali Ashraf', P, 1, 'Dr. Heba Youssef', 0, 10],
];

function atDaysAgo(days, hour) {
  const d = new Date();
  d.setDate(d.getDate() - days);
  d.setHours(hour, (days * 7) % 60, 0, 0);
  return d;
}

export default async function seedM01({ advisors, advisingStudents, coordinator }) {
  const studentByName = new Map(advisingStudents.map((s) => [s.fullName, s]));
  const advisorByName = new Map(advisors.map((a) => [a.fullName, a]));

  const docs = HISTORY.map(([studentName, action, scheduleVersion, staffName, daysAgo, hour, reason]) => {
    const student = studentByName.get(studentName);
    const staff = staffName === 'coordinator' ? coordinator : advisorByName.get(staffName);
    if (!student || !staff) throw new Error(`Module 1 seed: unknown student or staff in ${studentName} / ${staffName}`);
    const at = atDaysAgo(daysAgo, hour);
    const entry = new ScheduleActivity({
      student: student._id,
      studentId: student.student.studentId,
      action,
      scheduleVersion,
      performedBy: staff._id,
      staffSnapshot: { fullName: staff.fullName, email: staff.email, role: staff.role },
      ...(reason && { reason }),
    });
    const error = entry.validateSync();
    if (error) throw error;
    // Raw insert so the past dates are kept (Mongoose timestamps would set them to now).
    return { ...entry.toObject(), createdAt: at, updatedAt: at };
  });

  await ScheduleActivity.collection.insertMany(docs);
}

/** Standalone run: loads the seeded users by name from the current database and adds the entries once. */
async function runStandalone() {
  const { connectDB, disconnectDB } = await import('../../config/db.js');
  await connectDB();
  try {
    const existing = await ScheduleActivity.estimatedDocumentCount();
    if (existing > 0) {
      console.log(`Activity history already has ${existing} entries. Nothing added.`);
      return;
    }
    const [advisors, advisingStudents, coordinator] = await Promise.all([
      User.find({ role: 'advisor' }, 'fullName email role').lean(),
      User.find({ role: 'student', 'student.studentType': 'advising' }, 'fullName student.studentId').lean(),
      User.findOne({ role: 'coordinator' }, 'fullName email role').lean(),
    ]);
    await seedM01({ advisors, advisingStudents, coordinator });
    console.log(`Added ${HISTORY.length} activity history entries.`);
  } finally {
    await disconnectDB();
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  runStandalone().catch((err) => {
    console.error('Activity seed failed:', err.message);
    process.exitCode = 1;
  });
}
