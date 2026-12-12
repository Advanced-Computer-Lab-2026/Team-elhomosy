import { Term, Course, CourseOffering, User } from '../../../models/index.js';
import { priorityOf, sortItems } from './priority.js';
import { findConflicts, assertCanPublish } from '../../../services/offeringRules.js';
import { advisingState } from '../../../services/termDeadlines.js';

/**
 * Hey Slotify work queues (Person B): is a term ready for advising? The Administrator's checklist (reqs 16-27).
 * READ-ONLY. Every check reuses the app's own rules or data:
 *   term_dates         the term and its dates (Module 6, reqs 16-17)
 *   deadlines          advising / swap deadlines not passed for an upcoming term; shown only for the running one
 *                      (services/termDeadlines.js, the app's deadline rule)
 *   unpublished        every offering published (Module 7, req 27)
 *   empty_offerings    no offering without groups (assertCanPublish: the Publish button's own rule)
 *   conflicts          no room or instructor clash (findConflicts: the offering form's own check, req 24)
 *   missing_offerings  every core / humanities course of this season has an offering (catalogue vs offerings)
 *   catalogue_gaps     no course without a season, a recommended semester, credit hours or with unknown prerequisites
 */

const MAX_LISTED = 10; // names shown per check; the counts are always complete
const normCode = (c) => String(c ?? '').replace(/\s+/g, '').toUpperCase(); // "CSEN 701" = "CSEN701"
const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const list = (names) => names.slice(0, MAX_LISTED).join(', ') + (names.length > MAX_LISTED ? ` (+${names.length - MAX_LISTED} more)` : '');
const LINKS = {
  terms: { label: 'Open academic terms', to: '/terms' },
  offerings: { label: 'Open course offerings', to: '/offerings' },
  courses: { label: 'Open course catalogue', to: '/courses' },
};

/** 'current' = the term marked current; 'next' = the first term starting after it (or after today if none is current). */
async function pickTerm(which) {
  const current = await Term.findOne({ isCurrent: true }).lean();
  if (which === 'current') return current;
  const after = current?.termStart ?? new Date();
  return Term.findOne({ termStart: { $gt: after } }).sort({ termStart: 1 }).lean();
}

const check = (id, label, ok, detail, link, items = []) => ({ id, label, ok, detail, link, items });

/** For the NEXT term a passed deadline is a setup mistake; for the running term it is normal, so it is shown but not failed. */
function deadlineCheck(term, now, running) {
  const states = [
    ['advising', advisingState(term, now)],
    ['swap', advisingState({ advisingDeadline: term.swapDeadline }, now)], // the same rule, for the swap deadline
  ];
  const passed = states.filter(([, s]) => s.level === 'passed').map(([name]) => name);
  const soon = states.filter(([, s]) => s.level === 'closing').map(([name, s]) => `${name} in ${plural(s.daysLeft, 'day')}`);
  const left = states.map(([name, s]) => (s.level === 'passed' ? `${name} passed` : `${name}: ${plural(s.daysLeft, 'day')} left`)).join(', ');
  return check(
    'deadlines',
    running ? 'Deadlines' : 'Deadlines still open',
    running || passed.length === 0,
    passed.length ? `The ${passed.join(' and ')} deadline${passed.length > 1 ? 's have' : ' has'} passed (${left})` : soon.length ? `Closing soon: ${soon.join(', ')}` : left,
    LINKS.terms
  );
}

/** Every group with a room or instructor clash in this term, using the offering form's own check. */
export function conflictsOf(offerings) {
  const out = [];
  for (const o of offerings) {
    for (const g of o.groups ?? []) {
      for (const c of findConflicts(g, o, offerings)) out.push({ group: `${o.course?.code ?? '?'} ${g.type} ${g.groupNumber}`, kind: c.kind, message: c.message });
    }
  }
  return out;
}

/**
 * Courses missing what reqs 18-20 require (name, credit hours, course type, faculty, recommended semester, offering season)
 * or naming a prerequisite that is not in the catalogue. [{ code, name, why: [text] }]
 */
export function catalogueGaps(courses) {
  const known = new Set(courses.map((c) => normCode(c.code)));
  const gaps = [];
  for (const c of courses) {
    const why = [];
    if (!c.name) why.push('no name');
    if (!c.courseType) why.push('no course type');
    if (!c.faculty) why.push('no faculty');
    if (!(c.offeringSeasons ?? []).length) why.push('no season');
    if (!(c.recommendedFor ?? []).length) why.push('no recommended semester');
    if (!c.creditHours) why.push('no credit hours');
    const unknown = (c.prerequisites ?? []).filter((p) => !known.has(normCode(p)));
    if (unknown.length) why.push(`unknown prerequisite ${unknown.join(', ')}`);
    if (why.length) gaps.push({ code: c.code, name: c.name ?? '', why });
  }
  return gaps;
}

/**
 * Problems of a term's offerings (reqs 22-27): unpublished, without groups (cannot be published), with a room or instructor
 * clash (findConflicts, the offering form's own check), groups with 0 capacity, no instructor.
 */
export function offeringIssuesOf(offerings) {
  const code = (o) => o.course?.code ?? '?';
  return {
    unpublished: offerings.filter((o) => !o.isPublished).map(code),
    noGroups: offerings.filter((o) => !(o.groups ?? []).length).map(code),
    conflicts: conflictsOf(offerings),
    zeroCapacity: offerings.flatMap((o) => (o.groups ?? []).filter((g) => !(g.maxCapacity > 0)).map((g) => `${code(o)} ${g.type} ${g.groupNumber}`)),
    noInstructor: offerings.filter((o) => !(o.instructors ?? []).filter(Boolean).length).map(code),
  };
}

const canPublish = (o) => {
  try {
    assertCanPublish(o);
    return true;
  } catch {
    return false;
  }
};

/**
 * The readiness checklist of one term.
 * Returns { term: { _id, name, isCurrent } | null, which, checks: [{ id, label, ok, detail, link, items }], passed, total, score }
 * score = the percentage of checks that pass (0-100). No term: one failing check that says so.
 */
export async function termReadiness({ which = 'next', now = new Date() } = {}) {
  let term = await pickTerm(which);
  if (!term && which === 'next') {
    which = 'current'; // no later term created yet: check the current one
    term = await pickTerm('current');
  }
  if (!term) {
    const checks = [check('term_dates', 'Term created', false, 'No term exists yet: create it on the Academic Terms page', LINKS.terms)];
    return { term: null, which, checks, passed: 0, total: 1, score: 0 };
  }

  const [offerings, courses] = await Promise.all([
    CourseOffering.find({ term: term._id }, 'course isPublished instructors groups').populate('course', 'code').lean(),
    Course.find({}, 'code name faculty courseType creditHours offeringSeasons recommendedFor prerequisites').lean(),
  ]);
  const code = (o) => o.course?.code ?? '?';

  // 1) the term's dates (the Term model requires all six, so this mainly confirms the term exists)
  const dates = ['termStart', 'termEnd', 'teachingStart', 'teachingEnd', 'advisingDeadline', 'swapDeadline'];
  const missingDates = dates.filter((d) => !term[d]);
  const checks = [
    check('term_dates', 'Term and its dates', missingDates.length === 0, missingDates.length ? `Missing: ${missingDates.join(', ')}` : 'All six dates are set', LINKS.terms, missingDates),
    deadlineCheck(term, now, Boolean(term.isCurrent)),
  ];

  // 2) offerings: published, not empty, no clashes
  const unpublished = offerings.filter((o) => !o.isPublished).map(code);
  checks.push(check('unpublished', 'All offerings published', unpublished.length === 0, unpublished.length ? `${plural(unpublished.length, 'offering')} not published: ${list(unpublished)}` : `All ${plural(offerings.length, 'offering')} are published`, LINKS.offerings, unpublished));

  const empty = offerings.filter((o) => !canPublish(o)).map(code);
  checks.push(check('empty_offerings', 'Every offering has groups', empty.length === 0, empty.length ? `${plural(empty.length, 'offering')} without groups (they cannot be published): ${list(empty)}` : 'Every offering has at least one group', LINKS.offerings, empty));

  const clashes = conflictsOf(offerings);
  const clashGroups = [...new Set(clashes.map((c) => c.group))];
  checks.push(check('conflicts', 'No room or instructor clashes', clashes.length === 0, clashes.length ? `${plural(clashGroups.length, 'group')} with a clash, e.g. ${clashes[0].group}: ${clashes[0].message}` : 'No room or instructor clashes', LINKS.offerings, clashes.slice(0, MAX_LISTED).map((c) => `${c.group}: ${c.message}`)));

  // 3) the catalogue against this term
  const offered = new Set(offerings.map((o) => normCode(o.course?.code)));
  const needed = courses.filter((c) => c.courseType !== 'elective' && (c.offeringSeasons ?? []).includes(term.season) && (c.recommendedFor ?? []).length);
  const notOffered = needed.filter((c) => !offered.has(normCode(c.code))).map((c) => c.code);
  checks.push(check('missing_offerings', `Every ${term.season} course offered`, notOffered.length === 0, notOffered.length ? `${plural(notOffered.length, 'course')} usually taught in ${term.season} ${notOffered.length === 1 ? 'has' : 'have'} no offering: ${list(notOffered)}` : `All ${plural(needed.length, 'core and humanities course')} of ${term.season} have an offering`, LINKS.offerings, notOffered));

  const gaps = catalogueGaps(courses).map((g) => `${g.code} (${g.why.join(', ')})`);
  checks.push(check('catalogue_gaps', 'Catalogue complete', gaps.length === 0, gaps.length ? `${plural(gaps.length, 'course')} with missing information: ${list(gaps)}` : `All ${plural(courses.length, 'course')} are complete`, LINKS.courses, gaps));

  const passed = checks.filter((c) => c.ok).length;
  return {
    term: { _id: String(term._id), name: `${term.season} ${term.academicYear}`, isCurrent: Boolean(term.isCurrent) },
    which,
    checks,
    passed,
    total: checks.length,
    score: Math.round((passed / checks.length) * 100),
  };
}

// ---------------------------------------------------------------- the Administrator's work queue (brief 7.4)

/** The item types of the Administrator's queue (for the ?type= filter of GET /api/work-queue). */
export const ADMIN_TYPES = ['term_setup', 'unpublished_offering', 'offering_conflict', 'catalogue_gap', 'no_offering', 'deadline', 'accounts'];

const CHECK_TYPE = {
  term_dates: 'term_setup',
  deadlines: 'deadline',
  unpublished: 'unpublished_offering',
  empty_offerings: 'unpublished_offering',
  conflicts: 'offering_conflict',
  missing_offerings: 'no_offering',
  catalogue_gaps: 'catalogue_gap',
};

/**
 * The Administrator's work queue, most urgent first: one item per failing readiness check of the next term (or the current
 * one when no later term exists), the current term's deadlines in the next 7 days, and the deactivated accounts (info).
 * Setup items are due when the checked term starts. Returns { role, generatedAt, counts, total, items }. READ-ONLY.
 */
export async function adminQueue({ limit = 50, now = new Date() } = {}) {
  const readiness = await termReadiness({ which: 'next', now });
  const due = readiness.term ? (await Term.findById(readiness.term._id, 'termStart').lean())?.termStart ?? null : null;
  const items = [];
  for (const c of readiness.checks.filter((x) => !x.ok)) {
    const type = CHECK_TYPE[c.id] ?? 'term_setup';
    const { priority, reason } = priorityOf({ dueDate: due }, now);
    items.push({
      id: `${type}:${readiness.term?._id ?? 'none'}:${c.id}`,
      type,
      title: `${readiness.term ? `${readiness.term.name}: ` : ''}${c.label}`,
      detail: c.detail,
      student: null,
      reference: readiness.term?.name ?? null,
      waitingSince: null,
      waitingDays: null,
      dueDate: due,
      priority,
      reason: due ? reason : 'Set up the term',
      link: c.link,
    });
  }

  const current = await Term.findOne({ isCurrent: true }).lean();
  for (const [name, field] of [['advising', 'advisingDeadline'], ['swap', 'swapDeadline']]) {
    const s = advisingState({ advisingDeadline: current?.[field] }, now); // the app's deadline rule (whole day, UTC)
    if (!current?.[field] || s.level === 'passed' || s.daysLeft > 7) continue;
    const { priority, reason } = priorityOf({ dueDate: current[field] }, now);
    items.push({
      id: `deadline:${current._id}:${name}`,
      type: 'deadline',
      title: `${current.season} ${current.academicYear}: ${name} deadline in ${plural(s.daysLeft, 'day')}`,
      detail: `Extend it on Academic terms if needed (${s.daysLeft === 1 ? 'the deadline is today' : `${s.daysLeft} days left, counting that day`})`,
      student: null,
      reference: `${current.season} ${current.academicYear}`,
      waitingSince: null,
      waitingDays: null,
      dueDate: current[field],
      priority,
      reason,
      link: LINKS.terms,
    });
  }

  const deactivated = await User.countDocuments({ isActive: false });
  if (deactivated) {
    items.push({
      id: 'accounts:deactivated',
      type: 'accounts',
      title: `${plural(deactivated, 'deactivated account')}`,
      detail: 'Deactivated accounts cannot log in; their history is kept (req 10). Information only.',
      student: null,
      reference: null,
      waitingSince: null,
      waitingDays: null,
      dueDate: null,
      priority: 'low',
      reason: 'Information',
      link: { label: 'Open user accounts', to: '/user-accounts' },
    });
  }

  const all = sortItems(items);
  const counts = { high: 0, normal: 0, low: 0, total: all.length };
  for (const item of all) counts[item.priority] += 1;
  return { role: 'admin', generatedAt: now.toISOString(), counts, total: all.length, items: all.slice(0, limit) };
}
