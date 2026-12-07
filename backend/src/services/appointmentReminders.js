import { NOTIFICATION_TYPES } from '../constants/enums.js';
import { createNotification } from '../utils/notify.js';
import { senderOf } from './notificationEvents.js';

/**
 * Module 11 (Advising appointments): the coordinator's "Remind" notifications, in the same style as notificationEvents.js.
 *
 *   import { remindStudentToBook, remindAdvisorToAddOfficeHours } from '../services/appointmentReminders.js';
 *
 * Unlike notificationEvents.js these DO throw: the reminder is the whole action, so the coordinator must see a failure
 * (and the "reminded today" mark is only saved after the notification was created).
 * Type: GENERAL for now (dedicated types need a small shared PR to constants/enums.js).
 */

/** The advising student: book your advising meeting before the deadline. deadlineText: "15 Dec 2026". */
export function remindStudentToBook({ student, advisor, deadlineText, coordinator }) {
  const withWhom = advisor?.fullName ? ` with ${advisor.fullName}` : '';
  return createNotification({
    userId: student._id,
    type: NOTIFICATION_TYPES.GENERAL,
    title: 'Book your advising meeting',
    message: `Book your advising meeting${withWhom} before ${deadlineText}.`,
    details:
      `Please book a 20-minute meeting${withWhom} before advising closes on ${deadlineText}.\n\n` +
      'Open Appointments, click "Book a meeting" and pick one of the free times.',
    sender: senderOf(coordinator),
    link: '/appointments',
  });
}

/** The advisor: one of their students can't book because the advisor has no free office hours. */
export function remindAdvisorToAddOfficeHours({ student, advisor, deadlineText, coordinator }) {
  const id = student.student?.studentId ? ` (${student.student.studentId})` : '';
  return createNotification({
    userId: advisor._id,
    type: NOTIFICATION_TYPES.GENERAL,
    title: 'Add office hours',
    message: `${student.fullName} can't book a meeting: you have no free office hours.`,
    details:
      `${student.fullName}${id} needs an advising meeting with you, but you have no free office hours before advising closes on ${deadlineText}.\n\n` +
      'Open Appointments, then "Add office hours" to add times your students can book.',
    sender: senderOf(coordinator),
    link: '/appointments?tab=office-hours',
  });
}
