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

// First item for every role. end: true so it is highlighted only on the dashboard itself, not on every page.
const dashboard = { id: "dashboard", label: "Dashboard", icon: "home", to: "/", end: true };
const notifications = { id: "notifications", label: "Notifications", icon: "bell", to: "/notifications" };
const profile = { id: "profile", label: "My Profile", icon: "user", to: "/profile" };

export const NAV_BY_ROLE = {
  [ROLES.ADMIN]: [
    dashboard,
    { id: "students", label: "Students", icon: "users", to: "/students" },
    { id: "terms", label: "Academic Terms", icon: "calendar", to: "/terms" },
    { id: "catalogue", label: "Course Catalogue", icon: "book", to: "/courses" },
    { id: "offerings", label: "Course Offerings", icon: "layers", to: "/offerings" },
    { id: "user-accounts", label: "User Accounts", icon: "shield", to: "/user-accounts" },
    { id: "probation-warnings", label: "Probation Warnings", icon: "alert", to: "/probation-warnings" }, // Module 2, req 118
    { id: "financial-records", label: "Financial Records", icon: "file", to: "/financial-records" },
    { id: "export-financial-records", label: "Export Records", icon: "download", to: "/exports/financial-records" }, // Module 1, req 127
    { id: "activity-history", label: "Activity History", icon: "clock", to: "/activity-history" }, // Module 1, reqs 123-126
    notifications,
    profile,
  ],
  [ROLES.COORDINATOR]: [
    dashboard,
    { id: "pending-work", label: "Pending Work", icon: "alert", to: "/pending-work" }, // Module 1, req 122
    { id: "students", label: "Students", icon: "users", to: "/students" },
    { id: "advisors", label: "Advisors", icon: "userPlus", to: "/advisors" },
    { id: "slot-change-requests", label: "Slot-change Requests", icon: "swap", to: "/slot-change-requests" },
    { id: "removal-requests", label: "Removal Requests", icon: "outArrow", to: "/removal-requests" },
    { id: "advising-schedules", label: "Advising Schedules", icon: "checkCircle", to: "/advising-schedules" },
    { id: "templates", label: "Schedule Templates", icon: "grid", to: "/templates" },
    { id: "assign-groups", label: "Assign Groups", icon: "calendar", to: "/assign-groups" }, // NEW (Module 7)
    { id: "student-groups", label: "Student Groups", icon: "layers", to: "/student-groups" },
    { id: "probation-warnings", label: "Probation Warnings", icon: "alert", to: "/probation-warnings" }, // Module 2, req 118
    { id: "deadline-reminders", label: "Deadline Reminders", icon: "clock", to: "/deadline-reminders" }, // Module 2, req 121
    { id: "extra-hours-requests", label: "Extra-Hours Requests", icon: "clock", to: "/extra-hours-requests" }, // Module 8, reqs 84-87
    { id: "financial-records", label: "Financial Records", icon: "file", to: "/financial-records" },
    { id: "export-financial-records", label: "Export Records", icon: "download", to: "/exports/financial-records" }, // Module 1, req 127
    { id: "activity-history", label: "Activity History", icon: "clock", to: "/activity-history" }, // Module 1, reqs 123-126
    notifications,
    profile,
  ],
  [ROLES.ADVISOR]: [
    dashboard,
    { id: "advising-students", label: "Advising Students", icon: "users", to: "/advising-students" },
    { id: "probation-warnings", label: "Probation Warnings", icon: "alert", to: "/probation-warnings" }, // Module 2, req 118
    { id: "deadline-reminders", label: "Deadline Reminders", icon: "clock", to: "/deadline-reminders" }, // Module 2, req 121
    { id: "slot-change-requests", label: "Slot-change Requests", icon: "swap", to: "/slot-change-requests" },
    { id: "advising-schedules", label: "Advising Schedules", icon: "checkCircle", to: "/advising-schedules" },
    { id: "extra-hours-requests", label: "Extra-Hours Requests", icon: "clock", to: "/extra-hours-requests" }, // Module 8, reqs 83, 96
    { id: "assign-groups", label: "Assign Groups", icon: "calendar", to: "/assign-groups" }, // NEW (Module 7)
    notifications,
    profile,
  ],
  [ROLES.NORMAL_STUDENT]: [
    dashboard,
    { id: "schedule", label: "My Schedule", icon: "calendar", to: "/my-schedule" },
    { id: "courses", label: "Registered Courses", icon: "book", to: "/my-courses" },
    { id: "calendar-sync", label: "Calendar Sync", icon: "upDown", to: "/calendar-sync" }, // Module 2, req 116
    { id: "swap", label: "Swap Groups", icon: "swap", to: "/swap-groups" },
    notifications,
    profile,
  ],
  [ROLES.ADVISING_STUDENT]: [
    dashboard,
    { id: "schedule", label: "My Schedule", icon: "calendar", to: "/my-schedule" },
    { id: "schedule-changes", label: "Schedule Changes", icon: "swap", to: "/schedule-changes" }, // Module 7, reqs 40-42
    { id: "courses", label: "Registered Courses", icon: "book", to: "/my-courses" },
    { id: "calendar-sync", label: "Calendar Sync", icon: "upDown", to: "/calendar-sync" }, // Module 2, req 116
    { id: "preferences", label: "Preferences", icon: "sliders", to: "/preferences" },
    { id: "history", label: "Academic History", icon: "grad", to: "/academic-history" },
    { id: "graduation-plan", label: "Graduation Plan", icon: "grad", to: "/my-graduation-plan" }, // Module 2, reqs 114, 115
    { id: "wallet", label: "Wallet", icon: "wallet", to: "/wallet" },
    { id: "my-extra-hours", label: "Extra Hours", icon: "file", to: "/my-extra-hours" },
    notifications,
    profile,
  ],
};
