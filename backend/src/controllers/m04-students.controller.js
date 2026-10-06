import mongoose from "mongoose";
import { User } from "../models/User.js";

/**
 * Calculates workflow status and blocking step based on completed workflow actions (Req 6)
 */
function calculateWorkflowStatusAndBlockingStep(doc) {
  const s = doc.student || {};
  const studentType = (
    doc.studentType ||
    s.studentType ||
    "Normal"
  ).toLowerCase();

  const storedStatus = doc.workflowStatus || s.workflowStatus;
  const storedBlocking = doc.blockingStep || s.blockingStep;

  if (studentType === "normal") {
    const swap = doc.swapRequest || s.swapRequest;
    if (swap) {
      const st = (swap.status || "").toLowerCase();
      if (st === "open")
        return { status: "Swap Request Open", blockingStep: "None" };
      if (st === "completed")
        return { status: "Swap Completed", blockingStep: "None" };
      if (st === "withdrawn")
        return { status: "Swap Withdrawn", blockingStep: "None" };
      if (st === "expired")
        return { status: "Swap Expired", blockingStep: "None" };
    }
    if (storedStatus) {
      return { status: storedStatus, blockingStep: storedBlocking || "None" };
    }
    return { status: "Schedule Assigned", blockingStep: "None" };
  }

  // Advising Students
  const advisorId = doc.assignedAdvisor || s.assignedAdvisor;
  if (!advisorId) {
    return { status: "Not Started", blockingStep: "Advisor" };
  }

  if (storedStatus) {
    let blocking = storedBlocking;
    if (!blocking) {
      if (storedStatus === "Draft" || storedStatus === "Change Request Pending")
        blocking = "Advisor";
      else if (storedStatus === "Ready for Student Review")
        blocking = "Student Review";
      else if (storedStatus === "Pending Approval")
        blocking = "Coordinator Approval";
      else if (storedStatus === "Awaiting Payment Choice")
        blocking = "Payment Choice";
      else blocking = "None";
    }
    return { status: storedStatus, blockingStep: blocking };
  }

  const schedule = doc.schedule || s.schedule;
  const extraHours = doc.extraHoursRequest || s.extraHoursRequest;
  const changeReq = doc.slotChangeRequest || s.slotChangeRequest;

  if (
    changeReq &&
    (changeReq.status === "Pending" || changeReq.status === "Open")
  ) {
    return { status: "Change Request Pending", blockingStep: "Advisor" };
  }

  if (extraHours) {
    if (extraHours.approvalStatus === "Pending") {
      return {
        status: "Pending Approval",
        blockingStep: "Coordinator Approval",
      };
    }
    if (extraHours.approvalStatus === "Approved") {
      if (extraHours.settlementOption === "Deferred") {
        return { status: "Deferred to Next Installment", blockingStep: "None" };
      }
      if (extraHours.settlementStatus === "Pending") {
        return {
          status: "Awaiting Payment Choice",
          blockingStep: "Payment Choice",
        };
      }
    }
  }

  if (schedule) {
    const scStatus = (schedule.status || "").toLowerCase();
    if (scStatus === "ready for review")
      return {
        status: "Ready for Student Review",
        blockingStep: "Student Review",
      };
    if (scStatus === "ready to process")
      return { status: "Ready to Process", blockingStep: "None" };
    if (scStatus === "processed")
      return { status: "Processed", blockingStep: "None" };
    if (scStatus === "reopened")
      return { status: "Reopened", blockingStep: "Advisor" };
    return { status: "Draft", blockingStep: "Advisor" };
  }

  return { status: "Draft", blockingStep: "Advisor" };
}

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
    const andConditions = [];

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

    // 8. Assigned Advisor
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
          advisorOr.push({ _id: null });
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

    // Advisor ID resolution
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

      // Calculate workflow status and blocking step dynamically
      const computed = calculateWorkflowStatusAndBlockingStep(doc);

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
        workflowStatus: computed.status,
        blockingStep: computed.blockingStep,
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
