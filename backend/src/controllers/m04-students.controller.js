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
    const andConditions = []; // Use $and so multiple filters don't overwrite each other

    // 1. Search (Req 7)
    if (search && search.trim()) {
      const searchRegex = new RegExp(search.trim(), "i");
      andConditions.push({
        $or: [
          { studentId: searchRegex },
          { "student.studentId": searchRegex },
          { fullName: searchRegex },
          { name: searchRegex },
          { gucEmail: searchRegex },
          { email: searchRegex },
        ],
      });
    }

    // 2. Student Type
    if (studentType) {
      const types = studentType
        .split(",")
        .map((t) => new RegExp(`^${t.trim()}$`, "i"));
      const typeOr = [
        { studentType: { $in: types } },
        { "student.studentType": { $in: types } },
      ];
      // Include users with no type defined if looking for "Normal"
      if (studentType.toLowerCase().includes("normal")) {
        typeOr.push(
          { studentType: { $exists: false } },
          { "student.studentType": { $exists: false } },
        );
      }
      andConditions.push({ $or: typeOr });
    }

    // 3. Major
    if (major) {
      const majors = major
        .split(",")
        .map((m) => new RegExp(`^${m.trim()}$`, "i"));
      andConditions.push({
        $or: [{ major: { $in: majors } }, { "student.major": { $in: majors } }],
      });
    }

    // 4. Semester
    if (semester) {
      const sems = semester.split(",").map(Number);
      andConditions.push({
        $or: [
          { currentSemester: { $in: sems } },
          { "student.currentSemester": { $in: sems } },
        ],
      });
    }

    // 5. Academic Standing
    if (standing) {
      const standings = standing
        .split(",")
        .map((s) => new RegExp(`^${s.trim()}$`, "i"));
      const standOr = [
        { academicStanding: { $in: standings } },
        { "student.academicStanding": { $in: standings } },
      ];
      if (standing.toLowerCase().includes("regular")) {
        standOr.push(
          { academicStanding: { $exists: false } },
          { "student.academicStanding": { $exists: false } },
        );
      }
      andConditions.push({ $or: standOr });
    }

    // 6. Workflow Status
    if (status) {
      const statuses = status
        .split(",")
        .map((s) => new RegExp(`^${s.trim()}$`, "i"));
      const statusOr = [
        { workflowStatus: { $in: statuses } },
        { "student.workflowStatus": { $in: statuses } },
      ];
      if (
        status.toLowerCase().includes("not started") ||
        status.toLowerCase().includes("schedule assigned")
      ) {
        statusOr.push(
          { workflowStatus: { $exists: false } },
          { "student.workflowStatus": { $exists: false } },
        );
      }
      andConditions.push({ $or: statusOr });
    }

    // 7. Blocking Step
    if (blockingStep) {
      const steps = blockingStep
        .split(",")
        .map((s) => new RegExp(`^${s.trim()}$`, "i"));
      const stepOr = [
        { blockingStep: { $in: steps } },
        { "student.blockingStep": { $in: steps } },
      ];
      if (
        blockingStep.toLowerCase().includes("none") ||
        blockingStep.includes("—")
      ) {
        stepOr.push(
          { blockingStep: { $exists: false } },
          { "student.blockingStep": { $exists: false } },
        );
      }
      andConditions.push({ $or: stepOr });
    }

    // 8. Assigned Advisor (Lookup exact IDs for names)
    if (advisor) {
      const advisors = advisor.split(",");
      const advisorOr = [];

      if (advisors.includes("—") || advisors.includes("Unassigned")) {
        advisorOr.push(
          { assignedAdvisor: { $exists: false } },
          { assignedAdvisor: null },
          { "student.assignedAdvisor": { $exists: false } },
        );
      }

      const advisorNames = advisors
        .filter((a) => a !== "—" && a !== "Unassigned")
        .map((a) => new RegExp(a.trim(), "i"));
      if (advisorNames.length > 0) {
        const advisorUsers = await User.find({
          $or: [
            { fullName: { $in: advisorNames } },
            { name: { $in: advisorNames } },
          ],
        })
          .select("_id")
          .lean();
        const advisorIds = advisorUsers.map((u) => u._id);
        if (advisorIds.length > 0) {
          advisorOr.push(
            { assignedAdvisor: { $in: advisorIds } },
            { "student.assignedAdvisor": { $in: advisorIds } },
          );
        } else {
          advisorOr.push({ _id: null }); // Force no matches if name doesn't exist
        }
      }

      if (advisorOr.length > 0) {
        andConditions.push({ $or: advisorOr });
      }
    }

    // 9. Account Status
    if (isActive !== undefined && isActive !== "") {
      andConditions.push({
        isActive: isActive === "true" || isActive === true,
      });
    }

    // Apply all stacked AND conditions
    if (andConditions.length > 0) {
      query.$and = andConditions;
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

    // Map the resolved advisor IDs back to names for the UI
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

    // Format the final response payload identically to before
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
