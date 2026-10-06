import mongoose from "mongoose";
import { User } from "../models/User.js";

/**
 * Req 6, 7, 8: GET /api/students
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

    const query = { role: "student" };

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

    if (studentType) {
      const types = studentType.split(",");
      query.$or = [
        { studentType: { $in: types } },
        { "student.studentType": { $in: types } },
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
        .sort({ updatedAt: -1, name: 1, fullName: 1 })
        .skip(skip)
        .limit(limitNum)
        .lean(),
      User.countDocuments(query),
    ]);

    // Lookup advisor names for assigned advising students
    const advisorIds = items
      .map((doc) => doc.assignedAdvisor || doc.student?.assignedAdvisor)
      .filter((id) => id && mongoose.isValidObjectId(id));

    let advisorMap = {};
    if (advisorIds.length > 0) {
      const advisors = await User.find({ _id: { $in: advisorIds } })
        .select("_id fullName name")
        .lean();
      advisors.forEach((a) => {
        advisorMap[a._id.toString()] = a.fullName || a.name || "Dr. Sherif";
      });
    }

    const formattedItems = items.map((doc) => {
      const s = doc.student || {};
      const studentTypeVal = doc.studentType || s.studentType || "Normal";

      const rawAdv = doc.assignedAdvisor || s.assignedAdvisor;
      let advisorName = "—";
      if (rawAdv) {
        const idStr = rawAdv._id ? rawAdv._id.toString() : rawAdv.toString();
        advisorName = advisorMap[idStr] || "Dr. Sherif";
      }

      const displayName =
        doc.fullName || doc.name || s.fullName || s.name || "Student";
      const displayEmail =
        doc.gucEmail ||
        doc.email ||
        s.gucEmail ||
        s.email ||
        `${doc.studentId || "student"}@student.guc.edu.eg`;

      return {
        _id: doc._id,
        id: doc._id,
        studentId: doc.studentId || s.studentId || "—",
        fullName: displayName,
        gucEmail: displayEmail,
        studentType:
          studentTypeVal.charAt(0).toUpperCase() +
          studentTypeVal.slice(1).toLowerCase(),
        major: doc.major || s.major || "CS",
        currentSemester: doc.currentSemester || s.currentSemester || 5,
        academicStanding:
          doc.academicStanding || s.academicStanding || "Regular",
        assignedAdvisor: advisorName,
        workflowStatus:
          doc.workflowStatus ||
          s.workflowStatus ||
          (studentTypeVal.toLowerCase() === "normal"
            ? "Schedule Assigned"
            : "Not Started"),
        blockingStep: doc.blockingStep || s.blockingStep || "—",
        lastUpdate: doc.updatedAt
          ? new Date(doc.updatedAt).toLocaleDateString()
          : "9/30/2026",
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
