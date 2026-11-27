import mongoose from "mongoose";
import {
  User,
  GraduationPlan,
  ExitExamRequest,
  MandatoryRemovalRequest,
  Term,
} from "../../models/index.js";

export async function seedModule10Requests(ctx) {
  console.log("Seeding Module 10 (Advising Eligibility & Plans)...");

  // Fetch students with different needs
  const gradStudent = await User.findOne({ "student.studentId": "55-31940" });
  const probationStudent = await User.findOne({
    "student.studentId": "64-10045",
  });

  const coordinator = await User.findOne({ role: "coordinator" });
  const advisor = await User.findOne({ role: "advisor" });
  const currentTerm = (await Term.findOne()) || new mongoose.Types.ObjectId();

  // ---------------------------------------------------------
  // Req 64: Mandatory Removal Requests
  // ---------------------------------------------------------
  await MandatoryRemovalRequest.deleteMany({});
  await MandatoryRemovalRequest.insertMany([
    {
      student: probationStudent._id,
      advisor: advisor._id,
      courseCode: "CSEN301",
      reasonType: "deferral_restricted_pair",
      reason: "Student struggling with prerequisites, needs deferral.",
      term: currentTerm,
      status: "Pending",
    },
    {
      student: gradStudent._id,
      advisor: advisor._id,
      courseCode: "COMM401",
      reasonType: "wrong_designation_makeup",
      reason: "Course incorrectly designated as mandatory.",
      term: currentTerm,
      status: "Approved",
      reviewedBy: coordinator._id,
      reviewedAt: new Date(),
      coordinatorNotes: "Approved per department guidelines.",
    },
  ]);

  // ---------------------------------------------------------
  // Req 104, 105: Exit Exam Requests
  // ---------------------------------------------------------
  await ExitExamRequest.deleteMany({});
  await ExitExamRequest.insertMany([
    {
      student: gradStudent._id,
      courseCode: "CSEN602",
      status: "Approved",
      coordinatorNotes:
        "Verified: Only one failed course remaining before graduation.",
    },
    {
      student: probationStudent._id,
      courseCode: "MATH201",
      status: "Pending",
      coordinatorNotes: "",
    },
  ]);

  // ---------------------------------------------------------
  // Req 60, 107, 108, 109: Graduation Plans
  // ---------------------------------------------------------
  await GraduationPlan.deleteMany({});
  await GraduationPlan.insertMany([
    {
      student: gradStudent._id,
      advisor: advisor._id,
      status: "Accepted",
      decidedBy: coordinator._id, // req 113: who accepted it and when
      decidedAt: new Date(),
      terms: [
        {
          season: "Winter",
          year: "2026/27",
          plannedCourses: ["CSEN701", "CSEN702"],
        },
        {
          season: "Spring",
          year: "2026/27",
          plannedCourses: ["CSEN801"],
        },
      ],
      waivedCourse: "CSEN602",
      coordinatorNotes: "Looks good. Cleared for graduation.",
    },
    {
      student: probationStudent._id,
      advisor: advisor._id,
      status: "Submitted",
      terms: [
        {
          season: "Winter",
          year: "2026/27",
          plannedCourses: ["CSEN301", "CSEN302", "MATH301"],
        },
      ],
      coordinatorNotes: "",
    },
  ]);

  console.log("Module 10 requests seeded successfully!");
}
