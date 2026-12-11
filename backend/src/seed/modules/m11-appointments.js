import { User, Term, OfficeHourSlot, Appointment } from '../../models/index.js';
import { cairoDay, cairoInstant, addDays, weekdayOf, MEETING_MINUTES, FRIDAY } from '../../services/appointmentRules.js';

/**
 * MODULE 11 SEED: Dr. Ahmed Mansour's office hours and meetings, dated from the day the seed runs so the Meetings tab
 * always has something in every group:
 *   today     one earlier meeting with no note ("Note missing") and two coming up (the first in about 15 minutes)
 *   upcoming  two on the next working days
 *   past      one met (with a note and ticked points) and one missed
 *   plus a few free future times, so a student can book live
 */
const MINUTE = 60000;
const PLACE = 'Office C3.205';

/** n working days from today (Friday is skipped); negative n goes back. */
function workingDay(n) {
  let day = cairoDay(new Date());
  for (let left = Math.abs(n); left > 0; ) {
    day = addDays(day, Math.sign(n));
    if (weekdayOf(day) !== FRIDAY) left -= 1;
  }
  return day;
}

/** An instant `minutes` from now, on a 5-minute mark. */
const fromNow = (minutes) => new Date(Math.ceil((Date.now() + minutes * MINUTE) / (5 * MINUTE)) * 5 * MINUTE);

/** Like fromNow, but when that moment falls on a Friday (the day off, not on the advisor's calendar) the meeting goes to the last working day at `fallback`. */
function todayOrThursday(minutes, fallback) {
  const at = fromNow(minutes);
  return weekdayOf(cairoDay(at)) === FRIDAY ? cairoInstant(workingDay(-1), fallback) : at;
}

export default async function seedAppointments() {
  const advisor = await User.findOne({ email: 'ahmed.mansour@guc.edu.eg' }).lean();
  const term = await Term.findOne({ isCurrent: true }).lean();
  if (!advisor || !term) throw new Error('Module 11 seed: needs Dr. Ahmed Mansour and a current term');

  const slot = (start) =>
    OfficeHourSlot.create({ advisor: advisor._id, term: term._id, start, end: new Date(start.getTime() + MEETING_MINUTES * MINUTE), place: PLACE });

  const meetings = [
    ['Yara Mohsen', todayOrThursday(-90, '09:00'), 'my_schedule', 'booked', 'I have no draft yet. What should I take?'],
    ['Mostafa Gamal', todayOrThursday(15, '09:40'), 'extra_hours', 'booked', 'Can I add CSEN 605? I think I need extra hours for it.'],
    ['Laila Hosny', todayOrThursday(40, '10:00'), 'graduation_plan', 'booked', ''],
    ['Dina Wahdan', cairoInstant(workingDay(1), '10:20'), 'my_schedule', 'booked', ''],
    ['Malek Fawzy', cairoInstant(workingDay(2), '11:00'), 'extra_hours', 'booked', 'I want to ask about paying with my installment.'],
    ['Malak Hany', cairoInstant(workingDay(-3), '10:00'), 'my_schedule', 'met', '', 'She will drop the tutorial clash by asking for a slot change.'],
    ['Youssef Ibrahim', cairoInstant(workingDay(-4), '12:20'), 'other', 'missed', ''],
  ];

  for (const [name, start, topic, status, studentNote, advisorNote = ''] of meetings) {
    const student = await User.findOne({ fullName: name, role: 'student', 'student.assignedAdvisor': advisor._id }).lean();
    if (!student) throw new Error(`Module 11 seed: ${name} is not Dr. Ahmed Mansour's student`);
    const time = await slot(start);
    await Appointment.create({
      slot: time._id,
      student: student._id,
      advisor: advisor._id,
      term: term._id,
      topic,
      status,
      studentNote,
      advisorNote,
      tickedPoints: status === 'met' ? ['Went through the open slot changes.'] : [],
    });
  }

  for (const [days, time] of [[1, '10:40'], [1, '11:00'], [2, '11:20'], [3, '10:00'], [3, '10:20']]) {
    await slot(cairoInstant(workingDay(days), time));
  }
}
