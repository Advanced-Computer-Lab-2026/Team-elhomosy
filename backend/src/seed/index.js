/**
 * npm run seed
 * WIPES the database in MONGO_URI and fills it with the evaluation data.
 * The whole team shares ONE database, so seeding deletes everyone's test data:
 * announce it in the group chat first. It asks you to type the database name to confirm.
 * Non-interactive (scripts / CI): npm run seed -- --yes
 */
import readline from "node:readline/promises";
import mongoose from "mongoose";
import { env, isProd } from "../config/env.js";
import { connectDB, disconnectDB } from "../config/db.js";
import { User, Course, Term } from "../models/index.js";
import { ADVISING_REASONS, PROBATION_GPA } from "../constants/enums.js";
import * as U from "./data/users.js";
import { courses as courseData } from "./data/courses.js";
import { terms as termData } from "./data/terms.js";

import seedM02 from "./modules/m02-notifications.js";
import seedM03 from "./modules/m03-profile.js";
import seedM05 from "./modules/m05-advisors.js";
import seedM07 from "./modules/m07-offerings.js";
import seedM08 from "./modules/m08-templates.js";
import seedM10 from "./modules/m10-academic.js";
import seedM09 from "./modules/m09-schedules.js";
import seedM07Requests from "./modules/m07-slot-change-requests.js";
import seedM06 from "./modules/m06-draft-builder.js";
import seedEvalRequests from "./modules/evaluation-requests.js";
import seedEvalOfferings from "./modules/evaluation-offerings.js";
import seedFinalize from "./modules/evaluation-finalize.js";
import seedM11 from "./modules/m11-appointments.js";
import seedAcademicRecords from "./modules/m10-academic.js";
import { seedModule10Requests } from "./modules/m10-requests.seed.js";

async function runSeeds(ctx) {
  console.log("Starting database seed...");

  // ... (other team modules) ...

  // 1. Run your original file first to establish past grades
  await seedAcademicRecords(ctx);

  // 2. Run your new file to generate the plans and requests
  await seedModule10Requests(ctx);

  console.log("Seeding complete!");
}
if (isProd) {
  console.error("Refusing to seed with NODE_ENV=production");
  process.exit(1);
}

const password = env.SEED_PASSWORD;

function advisingWorkflow(hasAdvisor) {
  return {
    status: "Not Started",
    blockingStep: hasAdvisor
      ? "Advisor must create the draft schedule"
      : "Coordinator must assign an advisor",
    pendingRequestTypes: [],
    updatedAt: new Date(),
  };
}

/** Seeding wipes the shared database, so make the person confirm by typing its name. */
async function confirmWipe(dbName) {
  // PowerShell's npm wrapper swallows "--", so npm reads --yes itself and sets npm_config_yes instead
  if (process.argv.includes("--yes") || process.env.npm_config_yes === "true")
    return true;
  if (!process.stdin.isTTY) {
    console.error(
      "Not an interactive terminal. Re-run with: npm run seed -- --yes",
    );
    return false;
  }
  const rl = readline.createInterface({
    input: process.stdin,
    output: process.stdout,
  });
  const answer = await rl.question(
    `\nWARNING: this DELETES everything in "${dbName}", the database the WHOLE TEAM shares.\n` +
      `Announce it in the group chat first. Type the database name to continue: `,
  );
  rl.close();
  return answer.trim() === dbName;
}

async function run() {
  await connectDB();
  if (!(await confirmWipe(mongoose.connection.name))) {
    console.log("Seed cancelled. Nothing was changed.");
    process.exitCode = 1;
    return;
  }
  console.log(`Wiping database "${mongoose.connection.name}"...`);
  // Drop each collection instead of dropDatabase(): Atlas's "readWriteAnyDatabase" role may drop
  // collections but not whole databases, and the team login must not need admin rights.
  const db = mongoose.connection.db;
  for (const { name } of await db
    .listCollections({}, { nameOnly: true })
    .toArray()) {
    if (!name.startsWith("system.")) await db.dropCollection(name);
  }
  await Promise.all(
    mongoose.modelNames().map((n) => mongoose.model(n).syncIndexes()),
  );

  // ---- Staff ----
  // User.create (not insertMany) so the password-hashing hook runs.
  const admin = await User.create({ ...U.admin, password });
  const coordinator = await User.create({ ...U.coordinator, password });
  const advisors = await User.create(
    U.advisors.map((a) => ({
      fullName: a.fullName,
      email: a.email,
      role: "advisor",
      password,
      advisor: {
        inAdvisingSystem: a.inSystem,
        addedAt: a.inSystem ? new Date() : null,
      },
    })),
  );

  // ---- Advising students ----
  const advisingStudents = await User.create(
    U.advisingStudents.map((s) => {
      const advisor =
        s.advisorIndex === null ? null : advisors[s.advisorIndex]._id;
      return {
        fullName: s.fullName,
        email: U.studentEmail(s.fullName),
        role: "student",
        password,
        student: {
          studentId: s.studentId,
          studentType: "advising",
          major: s.major,
          currentSemester: s.currentSemester,
          studyGroup: s.studyGroup,
          gpa: s.gpa,
          academicStanding: s.gpa >= PROBATION_GPA ? "probation" : "good",
          consecutiveProbationSemesters: s.reasons.includes(
            ADVISING_REASONS.PROBATION,
          )
            ? 1
            : 0,
          completedHours: (s.currentSemester - 1) * 30,
          enrollmentStatus: s.enrollmentStatus || "active",
          advisingReasons: s.reasons,
          assignedAdvisor: advisor,
          walletBalance: 0,
          workflow: advisingWorkflow(Boolean(advisor)),
        },
      };
    }),
  );

  // ---- Normal students ----
  const normalStudents = await User.create(
    U.normalStudents.map((s) => ({
      fullName: s.fullName,
      email: U.studentEmail(s.fullName),
      role: "student",
      password,
      student: {
        studentId: s.studentId,
        studentType: "normal",
        major: s.major,
        currentSemester: s.currentSemester,
        studyGroup: s.studyGroup,
        gpa: s.gpa,
        academicStanding: "good",
        completedHours: (s.currentSemester - 1) * 30,
        // Becomes 'Schedule Assigned' once Module 8 assigns a standard schedule group
        workflow: {
          status: null,
          blockingStep: "Coordinator must assign a schedule group",
          updatedAt: new Date(),
        },
      },
    })),
  );

  // ---- Catalogue & terms ----
  const courses = await Course.insertMany(courseData);
  const courseByCode = Object.fromEntries(courses.map((c) => [c.code, c]));
  const terms = await Term.insertMany(termData);
  const currentTerm = terms.find((t) => t.isCurrent);

  const ctx = {
    users: [
      admin,
      coordinator,
      ...advisors,
      ...advisingStudents,
      ...normalStudents,
    ],
    admin,
    coordinator,
    advisors,
    advisingStudents,
    normalStudents,
    courses,
    courseByCode,
    terms,
    currentTerm,
  };

  // ---- Module seeds (order matters: offerings before templates) ----
  for (const [name, fn] of [
    ["Module 3", seedM03],
    ["Module 5", seedM05],
    ["Module 7", seedM07],
    ["Module 8", seedM08],
    ["Module 10", seedM10],
    ["Module 9", seedM09],
    ["Module 2", seedM02],
    ["Module 7 (slot-change requests)", seedM07Requests], // after Module 9: requests belong to schedules // last: notifications for every account, incl. real-email test accounts
    ["Module 6 (draft builder demo student)", seedM06], // last: a separate student nobody else touches
    ["Evaluation data: requests of every type", seedEvalRequests], // before the offerings: an approved removal is known
    ["Evaluation data: mandatory-course offerings and templates with 4+ subjects", seedEvalOfferings],
    ["Evaluation data: swaps, seat counts, history, notifications", seedFinalize], // after every module: makes the data consistent and complete
    ["Module 11 (office hours and meetings)", seedM11],
  ]) {
    await fn(ctx);
    console.log(`  ✓ ${name} seed`);
  }

  console.log(`
Seeded:
  1 admin, 1 coordinator, ${advisors.length} advisors (${advisors.filter((a) => a.advisor.inAdvisingSystem).length} in the advising system)
  ${advisingStudents.length} advising students, ${normalStudents.length} normal students
  ${courses.length} courses, ${terms.length} terms (current: ${currentTerm.season} ${currentTerm.academicYear})

Log in with any of these (password: ${password}):
  admin@guc.edu.eg | coordinator@guc.edu.eg | ahmed.mansour@guc.edu.eg
  ${advisingStudents[0].email} (advising) | ${normalStudents[0].email} (normal)
`);
}

run()
  .catch((err) => {
    console.error("Seed failed:", err);
    process.exitCode = 1;
  })
  .finally(disconnectDB);
