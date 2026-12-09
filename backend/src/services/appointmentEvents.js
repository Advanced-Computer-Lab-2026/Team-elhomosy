import { NOTIFICATION_TYPES } from '../constants/enums.js';
import { createNotification } from '../utils/notify.js';
import { senderOf } from './notificationEvents.js';
import { slotText } from './appointmentRules.js';

/**
 * Module 11 (Advising appointments): one function per appointment event, in the same style as notificationEvents.js:
 *
 *   import { notifyMeetingBooked } from '../services/appointmentEvents.js';
 *   await notifyMeetingBooked({ appointment, slot, student });
 *
 * NOTHING here ever throws: a failed notification never undoes or fails the booking or the cancellation.
 * Type: GENERAL for now. Dedicated types (e.g. 'appointment_booked') need a small shared PR to constants/enums.js.
 */

export const TOPIC_LABELS = Object.freeze({
  my_schedule: 'My schedule',
  extra_hours: 'Extra hours',
  graduation_plan: 'Graduation plan',
  other: 'Other',
});

const ADVISOR_LINK = '/appointments';

async function safely(what, fn) {
  try {
    return await fn();
  } catch (err) {
    console.error(`Notification (${what}) failed:`, err.message);
    return null;
  }
}

const noteLine = (note) => (note ? `\n\nTheir note: "${note}"` : '');
const studentLabel = (student) => (student.student?.studentId ? `${student.fullName} (${student.student.studentId})` : student.fullName);

/** The advisor: one of their students booked a meeting. */
export function notifyMeetingBooked({ appointment, slot, student }) {
  return safely('appointment_booked', () => {
    const when = slotText(slot.start, slot.end);
    const topic = TOPIC_LABELS[appointment.topic] ?? appointment.topic;
    return createNotification({
      userId: appointment.advisor,
      type: NOTIFICATION_TYPES.GENERAL,
      title: 'New advising meeting booked',
      message: `${student.fullName} booked ${when}. Topic: ${topic}.`,
      details:
        `${studentLabel(student)} booked a 20-minute meeting with you on ${when}${slot.place ? ` (${slot.place})` : ''}.\n` +
        `Topic: ${topic}.${noteLine(appointment.studentNote)}`,
      sender: senderOf(student),
      link: ADVISOR_LINK,
    });
  });
}

/** The advisor: a student cancelled their meeting; the time is free again. */
export function notifyMeetingCancelledByStudent({ appointment, slot, student }) {
  return safely('appointment_cancelled', () => {
    const when = slotText(slot.start, slot.end);
    const topic = TOPIC_LABELS[appointment.topic] ?? appointment.topic;
    return createNotification({
      userId: appointment.advisor,
      type: NOTIFICATION_TYPES.GENERAL,
      title: 'Advising meeting cancelled',
      message: `${student.fullName} cancelled ${when}. Topic was: ${topic}.`,
      details: `${studentLabel(student)} cancelled their meeting on ${when} (topic: ${topic}). The time is free again for other students.`,
      sender: senderOf(student),
      link: ADVISOR_LINK,
    });
  });
}

/** The student: their advisor cancelled the meeting (the time is free again; they can book another one). */
export function notifyMeetingCancelledByAdvisor({ appointment, slot, advisor }) {
  return safely('appointment_cancelled_by_advisor', () => {
    const when = slotText(slot.start, slot.end);
    return createNotification({
      userId: appointment.student,
      type: NOTIFICATION_TYPES.GENERAL,
      title: 'Your advising meeting was cancelled',
      message: `${advisor.fullName} cancelled your meeting on ${when}.`,
      details: `${advisor.fullName} cancelled your advising meeting on ${when}. You can book another time on Appointments.`,
      sender: senderOf(advisor),
      link: '/appointments',
    });
  });
}
