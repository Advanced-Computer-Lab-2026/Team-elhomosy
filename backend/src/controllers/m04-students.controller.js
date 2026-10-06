import mongoose from "mongoose";
import { User } from "../models/User.js";

/**
 * Req 6, 7, 8: GET /api/students
 * List, search, filter, and paginate students
 */
export const getStudentsDirectory = async (req, res) => {
  try {
    const {
      search,
      studentType,
      advisor,
      major,
      semester,
      standing,
      status,
      blockingStep,
      isActive,
      page = 1,
      limit = 20,
    } = req.query;

    // Filter only student accounts
    const query = { role: "student" };

    // Req 7: Case-insensitive search on student ID, full name, or GUC email
    if (search && search.trim()) {
      const searchRegex = new RegExp(search.trim(), "i");
      query.$or = [
        { studentId: searchRegex },
        { "student.studentId": searchRegex },
        { fullName: searchRegex },
        { name: searchRegex },
        { gucEmail: searchRegex },
        { email: searchRegex },
      ];
    }

    // Req 8: Multi-choice filters using $in
    if (studentType) {
      const types = studentType.split(",");
      query.$or = [
        { studentType: { $in: types } },
        { "student.studentType": { $in: types } },
      ];
    }
    if (advisor) {
      const advisors = advisor.split(",");
      query.$or = [
        { assignedAdvisor: { $in: advisors } },
        { "student.assignedAdvisor": { $in: advisors } },
      ];
    }
    if (major) {
      const majors = major.split(",");
      query.$or = [
        { major: { $in: majors } },
        { "student.major": { $in: majors } },
      ];
    }
    if (semester) {
      const sems = semester.split(",").map(Number);
      query.$or = [
        { currentSemester: { $in: sems } },
        { "student.currentSemester": { $in: sems } },
      ];
    }
    if (standing) {
      const standings = standing.split(",");
      query.$or = [
        { academicStanding: { $in: standings } },
        { "student.academicStanding": { $in: standings } },
      ];
    }
    if (status) {
      const statuses = status.split(",");
      query.$or = [
        { workflowStatus: { $in: statuses } },
        { "student.workflowStatus": { $in: statuses } },
      ];
    }
    if (blockingStep) {
      const steps = blockingStep.split(",");
      query.$or = [
        { blockingStep: { $in: steps } },
        { "student.blockingStep": { $in: steps } },
      ];
    }
    if (isActive !== undefined && isActive !== "") {
      query.isActive = isActive === "true" || isActive === true;
    }

    const pageNum = Math.max(1, parseInt(page, 10));
    const limitNum = Math.max(1, parseInt(limit, 10));
    const skip = (pageNum - 1) * limitNum;

    const [items, total] = await Promise.all([
      User.find(query)
        .sort({ updatedAt: -1, fullName: 1 })
        .skip(skip)
        .limit(limitNum)
        .lean(),
      User.countDocuments(query),
    ]);

    // Format output to guarantee all Req 6 required fields are present
    const formattedItems = items.map((doc) => {
      const s = doc.student || {};
      const studentTypeVal = doc.studentType || s.studentType || "Normal";

      return {
        _id: doc._id,
        studentId: doc.studentId || s.studentId || "—",
        fullName: doc.fullName || doc.name || "—",
        gucEmail: doc.gucEmail || doc.email || "—",
        studentType: studentTypeVal,
        major: doc.major || s.major || "—",
        currentSemester: doc.currentSemester || s.currentSemester || "—",
        academicStanding:
          doc.academicStanding || s.academicStanding || "Regular",
        assignedAdvisor: doc.assignedAdvisor || s.assignedAdvisor || "—",
        workflowStatus:
          doc.workflowStatus ||
          s.workflowStatus ||
          (studentTypeVal === "Normal" ? "Schedule Assigned" : "Not Started"),
        blockingStep: doc.blockingStep || s.blockingStep || "—",
        lastUpdate: doc.updatedAt
          ? new Date(doc.updatedAt).toLocaleDateString()
          : "Just now",
        isActive: doc.isActive !== false,
      };
    });

    return res.status(200).json({
      items: formattedItems,
      total,
      page: pageNum,
      limit: limitNum,
    });
  } catch (error) {
    console.error("Error in getStudentsDirectory:", error);
    return res.status(500).json({
      message: "Internal server error while fetching student directory",
    });
  }
};

/**
 * Req 9: GET /api/students/:id
 * Retrieve details of a single student
 */
export const getStudentById = async (req, res) => {
  try {
    const { id } = req.params;

    const query = {
      role: "student",
      $or: [{ studentId: id }, { "student.studentId": id }],
    };

    if (mongoose.isValidObjectId(id)) {
      query.$or.unshift({ _id: new mongoose.Types.ObjectId(id) });
    }

    const student = await User.findOne(query).lean();

    if (!student) {
      return res.status(404).json({ message: "Student not found" });
    }

    return res.status(200).json(student);
  } catch (error) {
    console.error("Error in getStudentById:", error);
    return res.status(500).json({
      message: "Internal server error while fetching student details",
    });
  }
};
