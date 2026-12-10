/**
 * The pages "Hey Slotify" may open (open_page), per role / student type. Built from the frontend's routes
 * (frontend/src/modules/*\/routes.jsx: path + roles) and labelled with the sidebar's exact names
 * (frontend/src/config/navigation.js). Only list-level pages a user can really open; no :id pages and no routes
 * that only redirect (/my-courses, /schedule-changes, /transcript). The load check compares this map with the route files.
 *
 *   key -> { to, label, targets }   targets = the data-assist ids that page marks (frontend/src/assistant/targets.md);
 *                                   open_page keeps a highlight only when it is in this list.
 */

const page = (to, label, targets = []) => Object.freeze({ to, label, targets: Object.freeze(targets) });

const COMMON = {
  home: page('/', 'Home'),
  notifications: page('/notifications', 'Notifications'),
  my_profile: page('/profile', 'My Profile'),
};

const SHARED = {
  advising_scheduling: page('/advising-scheduling', 'Advising Scheduling'),
  appointments: page('/appointments', 'Appointments'),
  slot_changes: page('/slot-change-requests', 'Slot Changes'),
  removals: page('/removal-requests', 'Removals'),
  extra_hours_requests: page('/extra-hours-requests', 'Extra Hours'),
  probation_warnings: page('/probation-warnings', 'Probation Warnings'),
  graduation_plans: page('/graduation-plans', 'Graduation Plans'),
  exit_exams: page('/exit-exams', 'Exit Exams'),
  financial_records: page('/financial-records', 'Financial Records'),
  activity_history: page('/activity-history', 'Activity History'),
  weekly_schedule: page('/my-schedule', 'Weekly Schedule'),
  calendar_sync: page('/calendar-sync', 'Calendar Sync'),
};

export const PAGES_BY_KIND = Object.freeze({
  normal: Object.freeze({
    ...COMMON,
    weekly_schedule: SHARED.weekly_schedule,
    swap_groups: page('/swap-groups', 'Swap Groups'),
    calendar_sync: SHARED.calendar_sync,
  }),
  advising: Object.freeze({
    ...COMMON,
    appointments: SHARED.appointments,
    preferences: page('/preferences', 'Scheduling Preferences'),
    weekly_schedule: SHARED.weekly_schedule,
    academic_history: page('/academic-history', 'Academic History'),
    graduation_plan: page('/my-graduation-plan', 'Graduation Plan'),
    extra_hours: page('/my-extra-hours', 'Extra Hours'),
    wallet: page('/wallet', 'Wallet'),
    calendar_sync: SHARED.calendar_sync,
  }),
  advisor: Object.freeze({
    ...COMMON,
    advising_students: page('/advising-students', 'Advising Students'),
    advising_scheduling: SHARED.advising_scheduling,
    appointments: SHARED.appointments,
    slot_changes: SHARED.slot_changes,
    removals: SHARED.removals,
    extra_hours_requests: SHARED.extra_hours_requests,
    probation_warnings: SHARED.probation_warnings,
    graduation_plans: SHARED.graduation_plans,
    exit_exams: SHARED.exit_exams,
  }),
  coordinator: Object.freeze({
    ...COMMON,
    all_students: page('/students', 'All Students'),
    advisors: page('/advisors', 'Advisors'),
    slot_changes: SHARED.slot_changes,
    removals: SHARED.removals,
    extra_hours_requests: SHARED.extra_hours_requests,
    graduation_plans: SHARED.graduation_plans,
    exit_exams: SHARED.exit_exams,
    templates: page('/templates', 'Templates'),
    study_groups: page('/student-groups', 'Study Groups'),
    swap_chains: page('/swap-chains', 'Swap Chains'),
    advising_scheduling: SHARED.advising_scheduling,
    appointments: SHARED.appointments,
    probation_warnings: SHARED.probation_warnings,
    financial_records: SHARED.financial_records,
    activity_history: SHARED.activity_history,
  }),
  admin: Object.freeze({
    ...COMMON,
    academic_terms: page('/terms', 'Academic Terms'),
    course_catalogue: page('/courses', 'Course Catalogue'),
    course_offerings: page('/offerings', 'Course Offerings'),
    students: page('/students', 'Students'),
    user_accounts: page('/user-accounts', 'User Accounts'),
    probation_warnings: SHARED.probation_warnings,
    financial_records: SHARED.financial_records,
    activity_history: SHARED.activity_history,
  }),
});

/** 'normal' | 'advising' | 'advisor' | 'coordinator' | 'admin' | null */
export function pageKindOf(user) {
  if (!user) return null;
  if (user.role === 'student') return user.student?.studentType === 'advising' ? 'advising' : 'normal';
  return ['advisor', 'coordinator', 'admin'].includes(user.role) ? user.role : null;
}

/** This user's pages: { key: { to, label, targets } } (empty for an unknown role). */
export const pagesFor = (user) => PAGES_BY_KIND[pageKindOf(user)] ?? {};

const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * Safety net for the final reply text: a raw path of ONE OF THIS USER'S PAGES written as "(/preferences)" or
 * "`/preferences`" becomes the page's name. Nothing else is touched: other slashes (14/12, and/or, CSEN 704/DMET 706),
 * paths that are not in the user's page map, longer paths (/preferences/x) and markdown links [label](/path).
 *   "set them (/preferences)."                     -> "set them on Scheduling Preferences."
 *   "Scheduling Preferences (/preferences)"         -> "Scheduling Preferences"
 *   "go to `/preferences`"                          -> "go to Scheduling Preferences"
 */
export function replaceKnownPaths(text, user) {
  if (typeof text !== 'string' || !text) return text;
  const byPath = new Map(Object.values(pagesFor(user)).map((p) => [p.to, p.label]));
  if (byPath.size === 0) return text;
  const alt = [...byPath.keys()].sort((a, b) => b.length - a.length).map(escapeRe).join('|');
  // (path) not right after "]" (a markdown link), with the path exactly one of the user's pages
  const paren = new RegExp(`(^|[^\\]])(\\s*)\\(\\s*(${alt})\\s*\\)`, 'g');
  const tick = new RegExp(`\`(${alt})\``, 'g');
  return text
    .replace(paren, (whole, before, space, path, offset, all) => {
      const label = byPath.get(path);
      const upto = all.slice(0, offset + before.length);
      if (upto.trimEnd().toLowerCase().endsWith(label.toLowerCase())) return before; // the name is already there
      return `${before}${space || (before ? ' ' : '')}on ${label}`;
    })
    .replace(tick, (whole, path) => byPath.get(path));
}
