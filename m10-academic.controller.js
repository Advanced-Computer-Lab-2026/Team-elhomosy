//import { GraduationPlan } from "../models/GraduationPlan.js";

/**
 * Req 103: Create a graduation plan and assign every remaining course
 */
import mongoose from "mongoose";
import { User, Course, AcademicRecord } from "../models/index.js";
import { ApiError } from "../utils/ApiError.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import { paging } from "../utils/query.js";
import {
  ROLES,
  STUDENT_TYPES,
  RESULT_SEASONS,
  SEASONS,
} from "../constants/enums.js";
import { getCreditAllowance } from "../utils/advising.js";

export async function createGraduationPlan(req, res) {
  try {
    const {
      studentId,
      advisorId,
      remainingCourses,
      courseCatalog,
      creditHourLimits,
      hasApprovedExitExam,
    } = req.body;

    let unassigned = [...remainingCourses];
    let completedSet = new Set(req.body.completedCourses || []);
    let terms = [];
    let currentTermIndex = 1;

    // 1. Handle single failed course replacement via approved exit exam (Req 103 exception)
    const failedCourses = unassigned.filter(
      (c) => c.status === "failed" || c.isFailed,
    );
    if (failedCourses.length > 0) {
      if (failedCourses.length === 1 && hasApprovedExitExam) {
        // Remove the single failed course covered by exit exam approval
        unassigned = unassigned.filter((c) => c.code !== failedCourses[0].code);
      } else if (failedCourses.length > 1 && hasApprovedExitExam) {
        return res.status(400).json({
          error: "Exit exam approval only covers a single failed course.",
        });
      } else {
        return res.status(400).json({
          error:
            "Failed courses must be resolved or covered by an exit exam approval.",
        });
      }
    }

    // 2. Schedule remaining courses term by term (Winter, Spring, Summer rotation)
    while (unassigned.length > 0) {
      const season = getSeasonForTermIndex(currentTermIndex);
      const year = getCurrentAcademicYear(currentTermIndex);

      let termCredits = 0;
      let termCourseCodes = [];
      let availableThisPass = [];

      for (let course of unassigned) {
        const catalogData = courseCatalog.find((c) => c.code === course.code);
        if (!catalogData) continue;

        // Check prerequisite order
        const prerequisitesMet = catalogData.prerequisites.every(
          (p) => completedSet.has(p) || termCourseCodes.includes(p),
        );

        // Check course offering seasons
        const seasonAllowed = catalogData.offeringSeasons.includes(season);

        if (prerequisitesMet && seasonAllowed) {
          // Check credit-hour limits per term
          if (termCredits + catalogData.credits <= creditHourLimits) {
            termCourseCodes.push(course.code);
            termCredits += catalogData.credits;
            completedSet.add(course.code);
          } else {
            availableThisPass.push(course);
          }
        }
      }

      if (termCourseCodes.length === 0) {
        return res.status(400).json({
          error: `Scheduling deadlock at term ${currentTermIndex} (${season} ${year}). Unmet prerequisites or offering seasons prevent further scheduling.`,
        });
      }

      // Push term to plan matching your termSchema
      terms.push({
        season,
        year,
        plannedCourses: termCourseCodes,
      });

      // Remove assigned courses from unassigned pool
      unassigned = unassigned.filter((c) => !termCourseCodes.includes(c.code));
      currentTermIndex++;
    }

    // 3. Save Graduation Plan as Draft using your GraduationPlan model
    const newPlan = await GraduationPlan.create({
      student: studentId,
      advisor: advisorId,
      status: "Draft",
      terms,
    });

    return res.status(201).json({ success: true, graduationPlan: newPlan });
  } catch (error) {
    console.error("Error creating graduation plan (Req 103):", error);
    return res.status(500).json({
      error: "Internal server error while generating graduation plan.",
    });
  }
}

function getSeasonForTermIndex(index) {
  const rotation = ["Winter", "Spring", "Summer"];
  return rotation[(index - 1) % rotation.length];
}

function getCurrentAcademicYear(index) {
  const baseYear = 2026 + Math.floor((index - 1) / 3);
  const nextYearSuffix = String(baseYear + 1).slice(-2);
  return `${baseYear}/${nextYearSuffix}`;
}
