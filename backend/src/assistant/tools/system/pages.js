/**
 * The pages "Hey Slotify" may open (open_page), per role / student type. Built from the frontend's routes
 * (frontend/src/modules/*\/routes.jsx: path + roles) and labelled with the sidebar's exact names
 * (frontend/src/config/navigation.js). Only list-level pages a user can really open; no :id pages and no routes
 * that only redirect (/my-courses, /schedule-changes, /transcript). The load check compares this map with the route files.
 *
 *   key -> { to, label, targets, tabOf? }
 *     targets  the data-assist ids that page marks (frontend/src/assistant/targets.md): exact strings, or RegExps for the
 *              ids with a variable part (a day and slot, a course code, a group, a request reference). open_page and the
 *              student tools keep a highlight only when it matches (after targetId's normalising).
 *     tabOf    (id, facts) -> the ?tab= the page must open on for that id to be visible, or null (D3: the pages already
 *              read ?tab=; no Tabs component change). A "<page>.tab.<name>" id only picks the tab (it marks no element).
 */

const page = (to, label, targets = [], tabOf = null) => Object.freeze({ to, label, targets: Object.freeze(targets), ...(tabOf && { tabOf }) });

/**
 * The ONE id format, identical to the frontend's assistId (frontend/src/assistant/driver/assistId.js; a load check
 * compares them): parts joined with "." -> lowercased, spaces removed, "/" -> "-", anything outside a-z 0-9 . - dropped.
 *   targetId('swap.group', '7CS2') -> 'swap.group.7cs2'   targetId('gradplan.term', 'Winter-2027/2028') -> 'gradplan.term.winter-2027-2028'
 */
export function targetId(...parts) {
  return parts
    .map((p) => String(p ?? '').toLowerCase().replace(/\s+/g, '').replace(/\//g, '-').replace(/[^a-z0-9.-]/g, ''))
    .filter(Boolean)
    .join('.')
    .slice(0, 80);
}

const DAY = '(saturday|sunday|monday|tuesday|wednesday|thursday)';
const CODE = '[a-z]{2,6}[0-9]{1,4}[a-z]?'; // csen701, dmet502, ae101, eng101a
const PREF_KINDS = ['desireddaysoff', 'avoideddays', 'preferreddays', 'avoidedtimeranges', 'preferredtimeranges', 'preferredgroups'];

/** The student pages' targets (phase 3c). The patterns are anchored: the whole id must match. */
export const TARGETS = Object.freeze({
  weekly_schedule: [new RegExp(`^week\\.slot\\.${DAY}\\.[1-5]$`), new RegExp(`^week\\.course\\.${CODE}$`), 'week.pending', 'week.past', 'week.calendar'],
  preferences: [new RegExp(`^pref\\.(${PREF_KINDS.join('|')})$`), 'pref.note', 'pref.save', 'pref.deadline'],
  swap_groups: [/^swap\.tab\.(find|requests|mine)$/, /^swap\.group\.[a-z0-9-]{1,20}$/, 'swap.myrequest', 'swap.send', 'swap.withdraw', /^swap\.(offer|accept)\.[a-z0-9-]{1,20}$/],
  extra_hours: [/^eh\.tab\.(topay|past)$/, /^eh\.request\.eh-[0-9]{4}$/],
  wallet: ['wallet.balance', 'wallet.history'],
  academic_history: ['history.gpa', new RegExp(`^history\\.course\\.${CODE}$`)],
  graduation_plan: [/^gradplan\.term\.(winter|spring|summer)-[0-9]{4}-[0-9]{4}$/],
  home: ['home.deadlines', 'home.attention'],
});

/**
 * Fill targets (phase 4, "watch it fill it in"): what a proposal's `fill` steps may write into, per page. A page registers
 * a filler for each with useAssistFill (frontend driver/fill.js) that only changes its OWN unsaved draft.
 *   pref.<kind> = that kind's full new item list, pref.note = the note; swap.desired = the desired groups' labels
 * (fill-only: no element of its own; the group cards and swap.send are ringed around it).
 */
export const FILLS = Object.freeze({
  preferences: [new RegExp(`^pref\\.(${PREF_KINDS.join('|')}|note)$`)],
  swap_groups: ['swap.desired'],
});

/**
 * Pages with a record id in their path (phase 4g): never in open_page's enum, only for a proposal's steps. Per user kind:
 *   key -> { match (the whole path, no ?query), label, targets, fills }
 */
export const STEP_PAGES = Object.freeze({
  advisor: Object.freeze({
    // the schedule builder's Choose courses step of one advising student (Module 6 ChooseCoursesStep + RemovalRequestModal)
    advising_builder: Object.freeze({
      match: /^\/advising-scheduling\/[0-9a-f]{24}\/courses$/,
      label: 'Choose courses',
      targets: Object.freeze([new RegExp(`^builder\\.course\\.${CODE}$`), 'removal.send']),
      fills: Object.freeze(['removal.form']),
    }),
  }),
});

/**
 * Do a proposal's steps only use targets of the pages they open, for this user? -> problems ([] = fine).
 * The page is the one the latest `open` step goes to (its path without ?tab=); highlight targets must be that page's
 * TARGETS, fill targets its FILLS.
 */
export function stepTargetProblems(user, steps) {
  const pages = Object.entries(pagesFor(user));
  const stepPages = Object.entries(STEP_PAGES[pageKindOf(user)] ?? {});
  const out = [];
  let key = null;
  let pg = null; // { targets, fills }
  const fits = (list, id) => (list ?? []).some((t) => (typeof t === 'string' ? t === id : t.test(id)));
  (steps ?? []).forEach((s, i) => {
    if (s.op === 'open') {
      const path = String(s.to).split(/[?#]/)[0];
      const plain = pages.find(([, p]) => p.to === path);
      const pattern = plain ? null : stepPages.find(([, p]) => p.match.test(path));
      [key, pg] = plain ? [plain[0], { targets: plain[1].targets, fills: FILLS[plain[0]] }] : pattern ? [pattern[0], pattern[1]] : [null, null];
      if (!key) out.push(`steps[${i}] opens a page this user can't open`);
      else if (s.highlight !== undefined && !fits(pg.targets, s.highlight)) out.push(`steps[${i}].highlight is not a target of ${key}`);
      return;
    }
    if (!key) return;
    const ok = s.op === 'fill' ? fits(pg.fills, s.target) : fits(pg.targets, s.target);
    if (!ok) out.push(`steps[${i}].target ${s.target} is not a ${s.op === 'fill' ? 'fill' : 'ring'} target of ${key}`);
  });
  return out;
}

/**
 * Swap Groups: a group is on Find a Group, my open request and its Withdraw button on My Requests, a request I could
 * accept and its accept button on Requests for my group; a tab id names its tab.
 */
const swapTab = (id) =>
  id.startsWith('swap.tab.')
    ? id.slice('swap.tab.'.length)
    : id.startsWith('swap.group.') || id === 'swap.send'
      ? 'find'
      : id === 'swap.myrequest' || id === 'swap.withdraw'
        ? 'mine'
        : /^swap\.(offer|accept)\./.test(id)
          ? 'requests'
          : null;
/** My Extra Hours: a request awaiting a payment choice is under To Pay, every other one under Past Requests (the page's isAwaiting). */
const extraHoursTab = (id, facts = {}) =>
  id.startsWith('eh.tab.') ? id.slice('eh.tab.'.length) : id.startsWith('eh.request.') && typeof facts.awaiting === 'boolean' ? (facts.awaiting ? 'topay' : 'past') : null;

const COMMON = {
  home: page('/', 'Home'), // the student homes mark targets; staff homes don't (pagesFor adds them for students)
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
  calendar_sync: page('/calendar-sync', 'Calendar Sync'),
};

const STUDENT_WEEK = page('/my-schedule', 'Weekly Schedule', TARGETS.weekly_schedule);
const STUDENT_HOME = page('/', 'Home', TARGETS.home);

export const PAGES_BY_KIND = Object.freeze({
  normal: Object.freeze({
    ...COMMON,
    home: STUDENT_HOME,
    weekly_schedule: STUDENT_WEEK,
    swap_groups: page('/swap-groups', 'Swap Groups', TARGETS.swap_groups, swapTab),
    calendar_sync: SHARED.calendar_sync,
  }),
  advising: Object.freeze({
    ...COMMON,
    home: STUDENT_HOME,
    appointments: SHARED.appointments,
    preferences: page('/preferences', 'Scheduling Preferences', TARGETS.preferences),
    weekly_schedule: STUDENT_WEEK,
    academic_history: page('/academic-history', 'Academic History', TARGETS.academic_history),
    graduation_plan: page('/my-graduation-plan', 'Graduation Plan', TARGETS.graduation_plan),
    extra_hours: page('/my-extra-hours', 'Extra Hours', TARGETS.extra_hours, extraHoursTab),
    wallet: page('/wallet', 'Wallet', TARGETS.wallet),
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

/** Does a (normalised) id match one of a page's targets? */
export const matchesTarget = (pg, id) => Boolean(pg && typeof id === 'string' && pg.targets.some((t) => (typeof t === 'string' ? t === id : t.test(id))));

/**
 * Where to send the user for a page + target: { to, label, highlight? }, or null for a page this user can't open.
 *   locate(user, 'extra_hours', targetId('eh.request', 'EH-0056'), { awaiting: false }) -> { to: '/my-extra-hours?tab=past', highlight: 'eh.request.eh-0056' }
 *   An id the page doesn't mark is dropped (the page still opens). A "<page>.tab.<name>" id picks the tab, no highlight.
 */
export function locate(user, pageKey, highlight, facts = {}) {
  const pages = pagesFor(user);
  const pg = Object.hasOwn(pages, pageKey) ? pages[pageKey] : null;
  if (!pg) return null;
  const id = typeof highlight === 'string' ? targetId(highlight) : '';
  if (!id || !matchesTarget(pg, id)) return { to: pg.to, label: pg.label };
  const tab = pg.tabOf?.(id, facts) ?? null;
  const to = tab ? `${pg.to}?tab=${tab}` : pg.to;
  return /\.tab\./.test(id) ? { to, label: pg.label } : { to, label: pg.label, highlight: id };
}

/**
 * A tool's open action for a page + target (an action button, never auto): { type: 'open', label, to, highlight? }.
 * `fallback` is used when the page isn't this user's (e.g. a normal student): the action stays as it was.
 */
export function openAction(user, pageKey, label, highlight, facts = {}, fallback = null) {
  const place = locate(user, pageKey, highlight, facts);
  if (!place) return fallback;
  return { type: 'open', label, to: place.to, ...(place.highlight && { highlight: place.highlight }) };
}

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
