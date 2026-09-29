import mongoose from "mongoose";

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

    const query = {};

    // Req 7: Case-insensitive search on student ID, full name, or GUC email
    if (search && search.trim()) {
      const searchRegex = new RegExp(search.trim(), "i");
      query.$or = [
        { studentId: searchRegex },
        { fullName: searchRegex },
        { gucEmail: searchRegex },
      ];
    }

    // Req 8: Multi-choice filters using $in
    if (studentType) {
      query.studentType = { $in: studentType.split(",") };
    }
    if (advisor) {
      query.assignedAdvisor = { $in: advisor.split(",") };
    }
    if (major) {
      query.major = { $in: major.split(",") };
    }
    if (semester) {
      query.currentSemester = { $in: semester.split(",").map(Number) };
    }
    if (standing) {
      query.academicStanding = { $in: standing.split(",") };
    }
    if (status) {
      query.workflowStatus = { $in: status.split(",") };
    }
    if (blockingStep) {
      query.blockingStep = { $in: blockingStep.split(",") };
    }
    if (isActive !== undefined && isActive !== "") {
      query.isActive = isActive === "true" || isActive === true;
    }

    const pageNum = Math.max(1, parseInt(page, 10));
    const limitNum = Math.max(1, parseInt(limit, 10));
    const skip = (pageNum - 1) * limitNum;

    const collection = mongoose.connection.db.collection("students");

    const [items, total] = await Promise.all([
      collection
        .find(query)
        .sort({ updatedAt: -1, fullName: 1 })
        .skip(skip)
        .limit(limitNum)
        .toArray(),
      collection.countDocuments(query),
    ]);

    // Format output to guarantee all Req 6 required fields
    const formattedItems = items.map((doc) => ({
      _id: doc._id,
      studentId: doc.studentId,
      fullName: doc.fullName,
      gucEmail: doc.gucEmail,
      studentType: doc.studentType,
      major: doc.major,
      currentSemester: doc.currentSemester,
      academicStanding: doc.academicStanding || "Regular",
      assignedAdvisor: doc.assignedAdvisor || "—",
      workflowStatus:
        doc.workflowStatus ||
        (doc.studentType === "Normal" ? "Schedule Assigned" : "Not Started"),
      blockingStep: doc.blockingStep || "—",
      lastUpdate: doc.lastUpdate || "Just now",
      isActive: doc.isActive !== false,
    }));

    return res.status(200).json({
      items: formattedItems,
      total,
      page: pageNum,
      limit: limitNum,
    });
  } catch (error) {
    console.error("Error in getStudentsDirectory:", error);
    return res
      .status(500)
      .json({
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
    const collection = mongoose.connection.db.collection("students");

    const student = await collection.findOne({
      $or: [
        mongoose.isValidObjectId(id)
          ? { _id: new mongoose.Types.ObjectId(id) }
          : null,
        { studentId: id },
      ].filter(Boolean),
    });

    if (!student) {
      return res.status(404).json({ message: "Student not found" });
    }

    return res.status(200).json(student);
  } catch (error) {
    console.error("Error in getStudentById:", error);
    return res
      .status(500)
      .json({
        message: "Internal server error while fetching student details",
      });
  }
};
