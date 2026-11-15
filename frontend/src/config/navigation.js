import api from "../api/client";

// Sidebar items per role, exactly as in the wireframes. This is the ONLY place the sidebar is defined.
// `to` must match a `path` in some module's routes.jsx (that file decides the page and who may open it).
//
// ROLES here are DISPLAY LABELS for the sidebar, not the database values.
// Database roles live in constants/enums.js ('student' | 'advisor', 'coordinator', 'admin').
// Use navRoleOf(user) to turn a logged-in user into one of these labels.
export const ROLES = {
  ADMIN: "Administrator",
  COORDINATOR: "Coordinator",
  ADVISOR: "Advisor",
  NORMAL_STUDENT: "Normal Student",
  ADVISING_STUDENT: "Advising Student",
};

/** Logged-in user (from useAuth) -> sidebar role label, e.g. { role: 'student', student: { studentType: 'advising' } } -> "Advising Student". */
export function navRoleOf(user) {
  if (!user) return undefined;
  if (user.role === "student") {
    return user.student?.studentType === "advising" ? ROLES.ADVISING_STUDENT : ROLES.NORMAL_STUDENT;
  }
  return { admin: ROLES.ADMIN, coordinator: ROLES.COORDINATOR, advisor: ROLES.ADVISOR }[user.role];
}

// The sidebar lists every page under a section heading (OVERVIEW, PEOPLE, DECISIONS...), one item per page.
// An item may have:
//   match  other paths that belong to it (e.g. a student's own pages under Students)
//   count  async () => number, shown as a bubble (the requests waiting for a decision)
// A { section: "..." } entry starts a group. Notifications and My profile are not items: the bell is in every page
// header and the profile opens from your name at the bottom of the sidebar.

const total = (url, params) => () => api.get(url, { params: { ...params, limit: 1 } }).then((r) => r.data.total ?? 0);
const home = { id: "dashboard", label: "Home", icon: "home", to: "/", end: true };
const section = (label) => ({ section: label });
const STUDENT_PAGES = ["/students", "/advising-students"]; // a student's details, draft, preferences, history

// The decision queues (the counts are what still waits for a decision)
const slotChanges = { id: "slot-changes", label: "Slot changes", icon: "swap", to: "/slot-change-requests", count: total("/advisors/slot-change-requests", { status: "pending" }) }; // reqs 43-48
const removals = { id: "removals", label: "Removals", icon: "outArrow", to: "/removal-requests", count: total("/schedules/removal-requests", { status: "Pending" }) }; // reqs 64-69
const extraHours = { id: "extra-hours", label: "Extra hours", icon: "clock", to: "/extra-hours-requests", count: total("/templates/extra-hours", { decision: "pending" }) }; // reqs 83-87, 95, 96
const deadlines = { id: "deadlines", label: "Deadline reminders", icon: "calendar", to: "/deadline-reminders" }; // req 121
const probation = { id: "probation", label: "Probation warnings", icon: "alert", to: "/probation-warnings" }; // req 118
const records = [
  section("Records"),
  { id: "financial-records", label: "Financial records", icon: "file", to: "/financial-records" }, // reqs 98-102
  { id: "export", label: "Export records", icon: "download", to: "/exports/financial-records" }, // req 127
  { id: "activity-history", label: "Activity history", icon: "clock", to: "/activity-history" }, // reqs 123-126
];

export const NAV_BY_ROLE = {
  [ROLES.ADMIN]: [
    section("Overview"),
    home, // term readiness checklist
    section("Term setup"), // in the order the work is done
    { id: "terms", label: "Academic terms", icon: "calendar", to: "/terms" }, // reqs 16-17
    { id: "catalogue", label: "Course catalogue", icon: "book", to: "/courses" }, // reqs 18-21, 128
    { id: "offerings", label: "Course offerings", icon: "layers", to: "/offerings" }, // reqs 22-27
    section("People"),
    { id: "students", label: "Students", icon: "users", to: "/students", match: STUDENT_PAGES }, // reqs 6-9, 31, 59
    { id: "user-accounts", label: "User accounts", icon: "shield", to: "/user-accounts" }, // req 10
    probation,
    ...records,
  ],
  [ROLES.COORDINATOR]: [
    section("Overview"),
    home, // pending work (req 122)
    section("People"),
    { id: "students", label: "Students", icon: "users", to: "/students", match: STUDENT_PAGES }, // reqs 6-9, 14
    { id: "advisors", label: "Advisors", icon: "userPlus", to: "/advisors" }, // reqs 11-13
    section("Decisions"),
    slotChanges,
    removals,
    extraHours,
    { id: "graduation-plans", label: "Graduation plans", icon: "grad", to: "/graduation-plans", count: total("/academic/graduation-plans", { status: "Submitted" }) }, // reqs 110-113
    { id: "exit-exams", label: "Exit exams", icon: "file", to: "/exit-exams", count: total("/academic/exit-exams", { status: "Pending" }) }, // reqs 108-109
    section("Scheduling"),
    { id: "advising-schedules", label: "Advising schedules", icon: "checkCircle", to: "/advising-schedules" }, // reqs 79-82
    { id: "assign-groups", label: "Assign groups", icon: "layers", to: "/assign-groups" }, // reqs 75-78
    { id: "templates", label: "Templates", icon: "grid", to: "/templates" }, // reqs 28-29
    { id: "student-groups", label: "Study groups", icon: "users", to: "/student-groups" }, // req 30
    section("Reminders"),
    deadlines,
    probation,
    ...records,
  ],
  [ROLES.ADVISOR]: [
    section("Overview"),
    home, // my students, sorted by what needs my action
    section("Students"),
    { id: "my-students", label: "My students", icon: "users", to: "/advising-students", match: STUDENT_PAGES }, // reqs 50-53
    { id: "advising-schedules", label: "Advising schedules", icon: "checkCircle", to: "/advising-schedules" }, // reqs 79-82
    { id: "assign-groups", label: "Assign groups", icon: "layers", to: "/assign-groups" }, // reqs 75-78
    section("Requests"),
    slotChanges,
    removals,
    extraHours,
    section("Reminders"),
    deadlines,
    probation,
  ],
  [ROLES.NORMAL_STUDENT]: [
    section("Overview"),
    home, // today's classes, swap deadline, my swap request
    section("My schedule"),
    { id: "week", label: "Weekly schedule", icon: "calendar", to: "/my-schedule" }, // reqs 31, 49
    { id: "courses", label: "Registered courses", icon: "book", to: "/my-courses" }, // reqs 32-33
    { id: "swap", label: "Swap group", icon: "swap", to: "/swap-groups" }, // reqs 34-39
    { id: "calendar-sync", label: "Calendar sync", icon: "upDown", to: "/calendar-sync" }, // req 116
  ],
  [ROLES.ADVISING_STUDENT]: [
    section("Overview"),
    home,
    section("My schedule"),
    { id: "preferences", label: "Preferences", icon: "sliders", to: "/preferences" }, // req 57
    { id: "week", label: "Weekly schedule", icon: "calendar", to: "/my-schedule" }, // reqs 31, 49
    { id: "courses", label: "Registered courses", icon: "book", to: "/my-courses" }, // reqs 32-33
    { id: "changes", label: "Change requests", icon: "swap", to: "/schedule-changes" }, // reqs 40-42
    { id: "calendar-sync", label: "Calendar sync", icon: "upDown", to: "/calendar-sync" }, // req 116
    section("Academics"),
    { id: "history", label: "Academic history", icon: "grad", to: "/academic-history" }, // req 54
    { id: "transcript", label: "Transcript", icon: "file", to: "/transcript" }, // reqs 55-56
    { id: "graduation-plan", label: "Graduation plan", icon: "grad", to: "/my-graduation-plan" }, // reqs 114-115
    section("Payments"),
    { id: "extra-hours", label: "Extra hours", icon: "clock", to: "/my-extra-hours" }, // reqs 88, 90-97
    { id: "wallet", label: "Wallet", icon: "wallet", to: "/wallet" }, // req 89
  ],
};
