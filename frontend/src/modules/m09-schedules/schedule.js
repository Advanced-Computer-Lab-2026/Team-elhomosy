import { GUC_SLOTS } from '../../constants/enums';

/**
 * The API's schedule ({ courses: [{ courseCode, slots: [{ day, slot, type, room }] }] }) -> the sessions WeekGrid
 * draws ({ day, startTime, endTime, room, code, name, type, color }), with the real GUC slot times (slot 1 = 08:15-09:45).
 */
export const toWeekSessions = (schedule) =>
  (schedule?.courses ?? []).flatMap((course, courseIdx) =>
    course.slots
      .filter((s) => GUC_SLOTS[s.slot - 1])
      .map((s) => ({
        day: s.day,
        startTime: GUC_SLOTS[s.slot - 1].start,
        endTime: GUC_SLOTS[s.slot - 1].end,
        room: s.room,
        code: course.courseCode,
        name: course.courseName,
        type: s.type,
        color: courseIdx % 5,
        // staff responses only: a course added with extra hours and not settled yet (or revoked) says so under its name
        ...(course.extraHours && course.extraHours.state !== 'active' && {
          note: course.extraHours.state === 'gone' ? `Extra hours revoked · ${course.extraHours.reference ?? ''}`.trim() : `Pending extra hours · ${course.extraHours.reference ?? ''}`.trim(),
        }),
      }))
  );
