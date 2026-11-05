import { env } from '../config/env.js';
import { User, Term, ProbationWarning, PROBATION_WARNING_STATUSES } from '../models/index.js';
import { ROLES, STUDENT_TYPES, ACADEMIC_STANDING, NOTIFICATION_TYPES } from '../constants/enums.js';
import { sendEmail, probationWarningEmail } from '../utils/email.js';
import { createNotification } from '../utils/notify.js';

/**
 * Module 2 (req 118): warning email after an advising student's second consecutive probation semester.
 *
 * A student is DUE when they are an active advising student, their academic standing is probation and
 * student.consecutiveProbationSemesters >= 2. Each due student gets the email (plus an in-app notification)
 * once per term. The check runs when the server starts and every PROBATION_CHECK_HOURS, and any module that
 * updates standing at the end of a semester can call sendDueProbationWarnings({ studentIds }) right away.
 */

const { SENDING, SENT, FAILED } = PROBATION_WARNING_STATUSES;
const MIN_SEMESTERS = 2;
const STUCK_AFTER_MS = 10 * 60_000; // a 'sending' row older than this means the server died mid-send: retry it

/** Mongo filter for advising students who are due a warning. */
export const dueStudentFilter = () => ({
  role: ROLES.STUDENT,
  isActive: true,
  'student.studentType': STUDENT_TYPES.ADVISING,
  'student.enrollmentStatus': 'active',
  'student.academicStanding': ACADEMIC_STANDING.PROBATION,
  'student.consecutiveProbationSemesters': { $gte: MIN_SEMESTERS },
});

export const isDue = (user) =>
  user?.role === ROLES.STUDENT &&
  user.isActive !== false &&
  user.student?.studentType === STUDENT_TYPES.ADVISING &&
  user.student?.enrollmentStatus !== 'inactive' &&
  user.student?.academicStanding === ACADEMIC_STANDING.PROBATION &&
  (user.student?.consecutiveProbationSemesters ?? 0) >= MIN_SEMESTERS;

/**
 * Atomically takes the right to send this student's warning for this term.
 * Only one server wins the insert; a failed or stuck earlier attempt can be taken over.
 */
async function claim(student, term, force) {
  const snapshot = { consecutiveSemesters: student.student.consecutiveProbationSemesters, gpa: student.student.gpa };
  try {
    await ProbationWarning.create({ student: student._id, term: term._id, status: SENDING, ...snapshot });
    return true;
  } catch (err) {
    if (err.code !== 11000) throw err;
  }
  const retryable = force
    ? { status: { $ne: SENDING } }
    : { $or: [{ status: FAILED }, { status: SENDING, updatedAt: { $lt: new Date(Date.now() - STUCK_AFTER_MS) } }] };
  const { modifiedCount } = await ProbationWarning.updateOne(
    { student: student._id, term: term._id, ...retryable },
    { $set: { status: SENDING, error: null, ...snapshot } }
  );
  return modifiedCount === 1;
}

async function deliver(student, term, sentBy) {
  const semesters = student.student.consecutiveProbationSemesters;
  const gpa = student.student.gpa;
  try {
    await sendEmail({ to: student.email, ...probationWarningEmail(student, { semesters, gpa }) });
  } catch (err) {
    await ProbationWarning.updateOne({ student: student._id, term: term._id }, { $set: { status: FAILED, error: err.message } });
    console.error(`Probation warning email to ${student.email} failed:`, err.message);
    return { ok: false, error: err.message };
  }

  const warning = await ProbationWarning.findOneAndUpdate(
    { student: student._id, term: term._id },
    { $set: { status: SENT, sentAt: new Date(), emailedTo: student.email, lastSentBy: sentBy ?? null, error: null }, $inc: { sendCount: 1 } },
    { new: true }
  );

  try {
    await createNotification({
      userId: student._id,
      title: 'Academic probation warning',
      message: `You have been on probation for ${semesters} consecutive semesters. Leave probation next semester to avoid termination.`,
      details:
        `You have remained on academic probation for ${semesters} consecutive semesters` +
        (typeof gpa === 'number' ? ` (current GPA ${gpa.toFixed(2)}).` : '.') +
        '\n\nIf you do not leave probation in the following semester, you may be exposed to termination from the university.' +
        `\n\nThis warning was also sent to your GUC email (${student.email}). Please meet your academic advisor as soon as possible.`,
      sender: 'GUC Scheduling (automatic)',
      type: NOTIFICATION_TYPES.PROBATION_WARNING,
      link: '/academic-history',
    });
  } catch (err) {
    console.error('Probation warning notification failed:', err.message); // the email already went out
  }
  return { ok: true, warning };
}

/**
 * Sends the warning to every due student who has not had it this term.
 * Options: studentIds (only these students), force + sentBy (a coordinator sending it again).
 * Returns { term, sent, failed, alreadySent } (counts) or { skipped } when there is no current term.
 */
export async function sendDueProbationWarnings({ studentIds, force = false, sentBy = null } = {}) {
  const term = await Term.findOne({ isCurrent: true });
  if (!term) return { skipped: 'No current term' };

  const filter = dueStudentFilter();
  if (studentIds) filter._id = { $in: studentIds };
  const students = await User.find(filter);

  const result = { term: term.name, sent: 0, failed: 0, alreadySent: 0 };
  for (const student of students) {
    if (!(await claim(student, term, force))) {
      result.alreadySent += 1;
      continue;
    }
    const { ok } = await deliver(student, term, sentBy);
    result[ok ? 'sent' : 'failed'] += 1;
  }
  return result;
}

/** Sends (or re-sends) one student's warning now. Returns { ok, warning?, error? }. */
export async function sendProbationWarningTo(student, sentBy) {
  const term = await Term.findOne({ isCurrent: true });
  if (!term) return { ok: false, error: 'There is no current term' };
  if (!(await claim(student, term, true))) return { ok: false, error: 'This warning is being sent right now. Try again in a moment.' };
  return deliver(student, term, sentBy);
}

let timer = null;

/** Called once by server.js after the database connects. */
export function startProbationWarningJob() {
  if (timer || env.NODE_ENV === 'test') return;
  const run = async () => {
    try {
      const r = await sendDueProbationWarnings();
      if (r.sent || r.failed) console.log(`Probation warnings (${r.term}): ${r.sent} sent, ${r.failed} failed`);
    } catch (err) {
      console.error('Probation warning check failed:', err.message);
    }
  };
  setTimeout(run, 5_000).unref(); // shortly after start-up, so the server is ready first
  if (env.PROBATION_CHECK_HOURS > 0) {
    timer = setInterval(run, env.PROBATION_CHECK_HOURS * 60 * 60_000);
    timer.unref();
  } else {
    timer = true;
  }
}
