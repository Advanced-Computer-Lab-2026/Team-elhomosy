import { StudentSchedule } from '../models/StudentSchedule.js';
import { Term } from '../models/Term.js';
import { AcademicRecord } from '../models/AcademicRecord.js';
import { GUC_SLOTS } from '../constants/enums.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { ApiError } from '../utils/ApiError.js';
import { linkedRequests, staffEntryInfo, studentEntries } from '../services/extraHoursEntries.js'; // extra-hours courses (reqs 87, 91, 92)
import { BACHELOR_PROJECT } from './m10-academic.controller.js'; // the ONE bachelor-project credit-hours value (req 60)

/**
 * Helper to map a startTime (e.g., "08:15") to a GUC slot index (1-5).
 */
const mapTimeToSlot = (time) => {
  const slot = GUC_SLOTS.find(s => s.start === time);
  return slot ? slot.slot : null;
};

/**
 * Transform a StudentSchedule and its linked CourseOfferings into a
 * format ready for the frontend Weekly Grid.
 */
const transformSchedule = (schedule) => {
  const linked = schedule.$locals?.linked; // staff only: each course's extra-hours request
  const formattedCourses = schedule.entries.map(entry => {
    const offering = entry.offering;
    if (!offering) return null;

    // Identify which groups the student is actually in
    const assignedGroups = offering.groups.filter(g =>
      (entry.lectureGroup && g._id.equals(entry.lectureGroup)) ||
      (entry.tutorialGroup && g._id.equals(entry.tutorialGroup)) ||
      (entry.labGroup && g._id.equals(entry.labGroup))
    );

    const slots = [];
    assignedGroups.forEach(group => {
      group.sessions.forEach(session => {
        slots.push({
          day: session.day,
          slot: mapTimeToSlot(session.startTime),
          startTime: session.startTime, // My week shows the exact times (req 31)
          endTime: session.endTime,
          type: group.type,
          groupNumber: group.groupNumber, // "Lecture L1", "Tutorial T07"
          room: session.room,
          instructor: offering.instructors[0] || 'TBA'
        });
      });
    });

    return {
      courseId: entry.course,
      offeringId: offering._id,
      courseName: offering.course?.name || 'Unknown Course',
      courseCode: offering.course?.code || 'N/A',
      credits: offering.course?.creditHours || 0,
      instructors: offering.instructors ?? [], // course details panel (req 33)
      slots,
      // staff: { reference, status, settlementStatus, state } when the course was added with extra hours ("Pending extra hours · EH-0056")
      ...(linked && { extraHours: staffEntryInfo(entry, linked) }),
    };
  }).filter(Boolean);

  return {
    student: schedule.student, // Populating the student object for the PDF
    studentId: schedule.student?._id || schedule.student,
    term: schedule.term,
    status: schedule.status,
    processedAt: schedule.processedAt ?? null, // "processed 2 Oct 2026"
    bachelorProject: schedule.bachelorProject ? { season: schedule.bachelorProject.season, creditHours: BACHELOR_PROJECT.creditHours } : null, // req 60
    courses: formattedCourses,
    // student: extra-hours courses that are approved but not settled yet (hidden until then): "1 extra-hours course will
    // appear here after you settle it in Extra hours"
    unsettledExtraHours: schedule.$locals?.unsettledExtraHours ?? 0,
  };
};

/**
 * Logic to determine if a student can see their schedule based on their type and status.
 */
const getVisibleSchedule = async (studentId, user) => {
  const currentTerm = await Term.findOne({ isCurrent: true });
  if (!currentTerm) throw new ApiError(500, 'Current academic term not defined.');

  // Staff (Advisor/Coordinator/Admin) can see any schedule, including drafts.
  const isStaff = ['advisor', 'coordinator', 'admin'].includes(user.role);
  if (isStaff) {
    const staffSchedule = await StudentSchedule.findOne({ student: studentId, term: currentTerm._id })
      .populate('term')
      .populate('student')
      .populate({
        path: 'entries.offering',
        populate: { path: 'course' }
      });
    // staff see every course, an extra-hours one marked with its request (req 8 of the extra-hours flow)
    if (staffSchedule) staffSchedule.$locals.linked = await linkedRequests(staffSchedule.entries);
    return staffSchedule;
  }

  // Student visibility rules
  const schedule = await StudentSchedule.findOne({ student: studentId, term: currentTerm._id })
    .populate('term')
    .populate('student')
    .populate({
      path: 'entries.offering',
      populate: { path: 'course' }
    });

  if (!schedule) return null;

  const studentType = user.student?.studentType;
  let visible = null;
  if (studentType === 'normal') {
    // Normal students see only processed standard schedules
    if (schedule.kind === 'standard' && schedule.status === 'processed') visible = schedule;
  } else if (studentType === 'advising') {
    // Advising students see only ready_for_review or processed advising schedules
    if (schedule.kind === 'advising' && ['ready_for_review', 'processed'].includes(schedule.status)) visible = schedule;
  }
  if (!visible) return null;

  // Reqs 87, 91, 92: a course added with extra hours reaches the student only once its request is settled (paid or
  // deferred). Hidden here, on the server, so the grid, Registered courses, the totals, course details, Print / PDF and the
  // Home page never see it. (Calendar sync and the slot-change list use the same rule.) This copy is never saved.
  const { entries, unsettledCourses } = await studentEntries(visible);
  // a plain copy (ObjectIds and the populated offerings stay as they are), so the hidden courses are simply not in it
  const copy = visible.toObject();
  const keep = new Set(entries.map((e) => String(e.course?._id ?? e.course)));
  copy.entries = copy.entries.filter((e) => keep.has(String(e.course?._id ?? e.course)));
  copy.$locals = { unsettledExtraHours: unsettledCourses };
  return copy;
};

/**
 * Req 82: an advising student whose current-term schedule was REOPENED (a draft again, version > 1) sees
 * "Your advisor is updating your schedule" instead of their academic-record courses. A first draft that was never
 * ready (version 1) keeps the usual "not uploaded yet" view. Only for the student themselves; staff see every schedule.
 */
const isBeingUpdated = async (studentId, user) => {
  if (user.role !== 'student' || user.student?.studentType !== 'advising') return false;
  const currentTerm = await Term.findOne({ isCurrent: true });
  if (!currentTerm) return false;
  return Boolean(
    await StudentSchedule.exists({ student: studentId, term: currentTerm._id, kind: 'advising', status: 'draft', version: { $gt: 1 } })
  );
};

/**
 * Helper to find "which courses is this student registered in".
 * If a visible schedule exists, we use its entries.
 * Otherwise, we fetch 'in_progress' records from AcademicRecord for the current term.
 */
const getRegisteredCoursesData = async (studentId, user) => {
  const schedule = await getVisibleSchedule(studentId, user);

  if (schedule) {
    return {
      courses: schedule.entries.map(entry => ({
        courseId: entry.course,
        name: entry.offering?.course?.name || 'Unknown Course',
        code: entry.offering?.course?.code || 'N/A',
        credits: entry.offering?.course?.creditHours || 0,
      })),
      hasSchedule: true,
      updating: false,
    };
  }

  // Req 82: the advisor is working on the schedule, so no course list until it is ready again.
  if (await isBeingUpdated(studentId, user)) return { courses: [], hasSchedule: false, updating: true };

  // Fallback to Module 10: AcademicRecord 'in_progress' for current term
  const currentTerm = await Term.findOne({ isCurrent: true });
  if (!currentTerm) throw new ApiError(500, 'Current academic term not defined.');

  // Note: AcademicRecord stores academicYear (e.g. "2024/2025") and season (e.g. "Winter").
  // We match against the current term's properties.
  const records = await AcademicRecord.find({
    student: studentId,
    academicYear: currentTerm.academicYear,
    season: currentTerm.season,
    status: 'in_progress'
  }).populate('course');

  return {
    courses: records.map(r => ({
      courseId: r.course?._id || r.course,
      name: r.course?.name || 'Unknown Course',
      code: r.courseCode,
      credits: r.creditHours,
    })),
    hasSchedule: false,
    updating: false,
  };
};

export const getMySchedule = asyncHandler(async (req, res) => {
  const schedule = await getVisibleSchedule(req.user._id, req.user);

  if (!schedule) {
    return res.json({
      success: true,
      data: null,
      updating: await isBeingUpdated(req.user._id, req.user), // req 82: true -> "Your advisor is updating your schedule"
    });
  }

  res.json({
    success: true,
    data: transformSchedule(schedule)
  });
});

export const getStudentSchedule = asyncHandler(async (req, res) => {
  const { studentId } = req.params;
  const schedule = await getVisibleSchedule(studentId, req.user);

  if (!schedule) {
    return res.json({
      success: true,
      data: null
    });
  }

  res.json({
    success: true,
    data: transformSchedule(schedule)
  });
});

export const getScheduleCourses = asyncHandler(async (req, res) => {
  const studentId = req.user.role === 'student' ? req.user._id : req.params.studentId;
  const { courses, hasSchedule, updating } = await getRegisteredCoursesData(studentId, req.user);
  const currentTerm = await Term.findOne({ isCurrent: true });

  res.json({
    success: true,
    items: courses,
    total: courses.length,
    hasSchedule, // false = no visible schedule yet (e.g. an advising student before their advisor uploads it)
    updating, // req 82: true = the advisor is updating the schedule (no course list until it is ready again)
    term: currentTerm ? `${currentTerm.season} ${currentTerm.academicYear}` : null
  });
});

export const getCourseDetail = asyncHandler(async (req, res) => {
  const { courseId } = req.params;
  const studentId = req.user.role === 'student' ? req.user._id : req.params.studentId;
  const schedule = await getVisibleSchedule(studentId, req.user);

  if (!schedule) {
    // If no visible schedule, the course might still be registered via AcademicRecord
    // but it will have no assigned groups yet.
    const { courses, updating } = await getRegisteredCoursesData(studentId, req.user);
    if (updating) throw new ApiError(404, 'Your advisor is updating your schedule. Course details are back once it is ready.');
    const course = courses.find(c => c.courseId.toString() === courseId);
    if (!course) throw new ApiError(404, 'Course not found in this student\'s records.');

    return res.json({
      success: true,
      data: {
        course: { code: course.code, name: course.name, creditHours: course.credits },
        offering: null,
        assignedGroups: [] // Frontend handles this as "Groups not assigned yet"
      }
    });
  }

  const entry = schedule.entries.find(e => e.course.equals(courseId));
  if (!entry) {
    throw new ApiError(404, 'Course not found in this schedule.');
  }

  const offering = entry.offering;
  const assignedGroups = offering.groups.filter(g =>
    (entry.lectureGroup && g._id.equals(entry.lectureGroup)) ||
    (entry.tutorialGroup && g._id.equals(entry.tutorialGroup)) ||
    (entry.labGroup && g._id.equals(entry.labGroup))
  );

  res.json({
    success: true,
    data: {
      course: offering.course,
      offering: offering,
      assignedGroups: assignedGroups
    }
  });
});

export const downloadSchedule = asyncHandler(async (req, res) => {
  const studentId = req.user.role === 'student' ? req.user._id : req.params.studentId;
  const schedule = await getVisibleSchedule(studentId, req.user);

  if (!schedule) {
    throw new ApiError(404, 'No visible schedule found for this student.');
  }

  if (schedule.status !== 'processed') {
    throw new ApiError(403, 'Schedules can only be downloaded once they are processed.');
  }

  res.json({
    success: true,
    data: transformSchedule(schedule)
  });
});
