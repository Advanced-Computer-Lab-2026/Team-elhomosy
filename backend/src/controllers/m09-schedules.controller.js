<<<<<<< HEAD
import { StudentSchedule } from '../models/StudentSchedule.js';
import { CourseOffering } from '../models/CourseOffering.js';
import { GUC_SLOTS } from '../constants/enums.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { ApiError } from '../utils/ApiError.js';
=======
import { StudentSchedule } from "../models/StudentSchedule.js";
import { CourseOffering } from "../models/CourseOffering.js";
import { GUC_SLOTS } from "../constants/enums.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import { ApiError } from "../utils/ApiError.js";
>>>>>>> 92e795982811c102425ba421ff4e66e50c10e400

/**
 * Helper to map a startTime (e.g., "08:15") to a GUC slot index (1-5).
 */
const mapTimeToSlot = (time) => {
  const slot = GUC_SLOTS.find((s) => s.start === time);
  return slot ? slot.slot : null;
};

/**
 * Transform a StudentSchedule and its linked CourseOfferings into a
 * format ready for the frontend Weekly Grid.
 */
const transformSchedule = (schedule) => {
  const formattedCourses = schedule.entries
    .map((entry) => {
      const offering = entry.offering;
      if (!offering) return null;

      // Identify which groups the student is actually in
      const assignedGroups = offering.groups.filter(
        (g) =>
          (entry.lectureGroup && g._id.equals(entry.lectureGroup)) ||
          (entry.tutorialGroup && g._id.equals(entry.tutorialGroup)) ||
          (entry.labGroup && g._id.equals(entry.labGroup)),
      );

      const slots = [];
      assignedGroups.forEach((group) => {
        group.sessions.forEach((session) => {
          slots.push({
            day: session.day,
            slot: mapTimeToSlot(session.startTime),
            type: group.type,
            room: session.room,
            instructor: offering.instructors[0] || "TBA",
          });
        });
      });

      return {
        courseId: entry.course,
        offeringId: offering._id,
        courseName: offering.course?.name || "Unknown Course",
        courseCode: offering.course?.code || "N/A",
        credits: offering.course?.credits || 0,
        slots,
      };
    })
    .filter(Boolean);

  return {
    studentId: schedule.student,
    term: schedule.term,
    status: schedule.status,
    courses: formattedCourses,
  };
};

export const getMySchedule = asyncHandler(async (req, res) => {
  const schedule = await StudentSchedule.findOne({ student: req.user._id })
    .populate("term")
    .populate({
      path: "entries.offering",
      populate: { path: "course" },
    });

  if (!schedule) {
    throw new ApiError(404, "No schedule found for the current user.");
  }

  res.json({
    success: true,
    data: transformSchedule(schedule),
  });
});

export const getStudentSchedule = asyncHandler(async (req, res) => {
  const { studentId } = req.params;

  const schedule = await StudentSchedule.findOne({ student: studentId })
    .populate("term")
    .populate({
      path: "entries.offering",
      populate: { path: "course" },
    });

  if (!schedule) {
    throw new ApiError(404, "No schedule found for the specified student.");
  }

  res.json({
    success: true,
    data: transformSchedule(schedule),
  });
});

export const getScheduleCourses = asyncHandler(async (req, res) => {
  const studentId =
    req.user.role === "student" ? req.user._id : req.params.studentId;

  const schedule = await StudentSchedule.findOne({
    student: studentId,
  }).populate({
    path: "entries.offering",
    populate: { path: "course" },
  });

  if (!schedule) {
    throw new ApiError(404, "No schedule found.");
  }

  const courses = schedule.entries.map((entry) => ({
    courseId: entry.course,
    name: entry.offering?.course?.name,
    code: entry.offering?.course?.code,
    credits: entry.offering?.course?.credits,
  }));

  res.json({
    success: true,
    items: courses,
    total: courses.length,
  });
});

export const getCourseDetail = asyncHandler(async (req, res) => {
  const { courseId } = req.params;
  const studentId =
    req.user.role === "student" ? req.user._id : req.params.studentId;

  const schedule = await StudentSchedule.findOne({
    student: studentId,
  }).populate({
    path: "entries.offering",
    populate: { path: "course" },
  });

  if (!schedule) {
    throw new ApiError(404, "No schedule found.");
  }

  const entry = schedule.entries.find((e) => e.course.equals(courseId));
  if (!entry) {
    throw new ApiError(404, "Course not found in this schedule.");
  }

  const offering = entry.offering;
  const assignedGroups = offering.groups.filter(
    (g) =>
      (entry.lectureGroup && g._id.equals(entry.lectureGroup)) ||
      (entry.tutorialGroup && g._id.equals(entry.tutorialGroup)) ||
      (entry.labGroup && g._id.equals(entry.labGroup)),
  );

  res.json({
    success: true,
    data: {
      course: offering.course,
      offering: offering,
      assignedGroups: assignedGroups,
    },
  });
});
