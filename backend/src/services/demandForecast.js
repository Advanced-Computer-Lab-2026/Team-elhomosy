/**
 * MODULE 7: the DEMAND FORECAST ("how many students will need each course next term, and are there enough seats?").
 *
 * It is an ESTIMATE, not a count. For every course it separates three kinds of demand and says how sure each one is:
 *   locked    almost certain  already registered this term, a failed course that must be retaken, a course a Submitted or
 *             Accepted graduation plan places in this term, normal students of the right major and semester
 *   likely    weighted        a prerequisite still in progress (counted by the chance it is passed), advising students
 *                             of the right semester (the Advisor still chooses), a current course that may be failed
 *   possible  a guess         electives, where students choose (counted by a take-up rate)
 *   expected = locked + weighted likely + weighted possible        low = locked only        high = everything counted in full
 * The seats come from the term's groups. Only the types an offering actually HAS groups for are compared: a course with
 * no tutorial group yet is already flagged by "Before you publish", it is not a seat shortage.
 *
 * Pure functions (no database) so they can be tested with plain objects; loadDemand/outlookFor at the bottom do the I/O.
 * Nothing here writes to the database.
 */

import { Course, CourseOffering, Term, User, AcademicRecord, GraduationPlan, MandatoryRemovalRequest } from '../models/index.js';

/** The assumptions in one place. Shown to the admin under "Why this number?", so every number can be explained. */
export const FORECAST_CONFIG = Object.freeze({
  DEFAULT_PASS_RATE: 0.85, // used when a course has no past results
  PASS_PRIOR: 3, // how many "virtual" results the default pass rate counts for, so a course with 2 results is not 0% or 100%
  ADVISING_TAKE_UP: 0.9, // an advising student of the right semester takes a course recommended for it (the Advisor decides)
  ELECTIVE_TAKE_UP: 0.35, // share of the eligible students who pick one particular elective
  ELECTIVE_HIGH_FACTOR: 2, // the "high" estimate counts twice that share
  TIGHT_RATIO: 0.85, // expected demand of 85% of the seats or more is "tight"
  TAKE_UP_PRIOR: 10, // how many "virtual" students the default take-up counts for when the rate is measured from history
  ELECTIVE_COURSE_PRIOR: 6, // an elective's own measured rate is pulled towards the rate of all electives by this many virtual students
  MIN_HISTORY: 15, // fewer measured students than this: the default is used and said so
  HIGH_CONFIDENCE: 0.7, // share of the demand that is locked
  MEDIUM_CONFIDENCE: 0.4,
});

export const SLOT_TYPES = ['lecture', 'tutorial', 'lab'];
const DEFAULT_GROUP_SIZE = { lecture: 300, tutorial: 25, lab: 20 };
const LOCKED_KINDS = new Set(['enrolled', 'failed', 'plan']);

/** "CSEN 701", "csen701" and "CSEN-701" all become "CSEN701" (plans and records do not always spell codes the same way). */
export const normCode = (code) => String(code ?? '').replace(/[\s-]+/g, '').toUpperCase();

// ---------------------------------------------------------------- terms and semesters

const SEASON_INDEX = { Winter: 0, Spring: 1, Summer: 2 };
const startYear = (academicYear) => Number(String(academicYear ?? '').slice(0, 4)) || 0;
/** One number per term, in time order: Winter 2026/2027 -> 6078, Spring -> 6079, Summer -> 6080, Winter 2027/2028 -> 6081. */
export const termOrdinal = (term) => startYear(term.academicYear) * 3 + (SEASON_INDEX[term.season] ?? 0);

/**
 * How many semesters students move up between the current term and the target term. A Winter or Spring term is a new
 * semester (semester 8 in Winter becomes semester 9 in Spring); a Summer term is not. 0 when the target is the current
 * term (or earlier): then the registered students are known, so nothing has to be guessed.
 */
export function semesterShift(currentTerm, targetTerm) {
  if (!currentTerm || !targetTerm) return 0;
  let shift = 0;
  for (let o = termOrdinal(currentTerm) + 1; o <= termOrdinal(targetTerm); o++) if (o % 3 !== 2) shift += 1;
  return shift;
}

// ---------------------------------------------------------------- take-up rates measured from past terms (pure)

/** Season order inside an academic year; makeups sit between Spring and Summer. */
const SEASON_ORDER = { Winter: 0, Spring: 1, 'First Makeup': 1.5, 'Second Makeup': 1.6, Summer: 2 };
const recordOrdinal = (r) => startYear(r.academicYear) * 3 + (SEASON_ORDER[r.season] ?? 0);
const REGULAR = new Set(['Winter', 'Spring']);

/** The rates used when nothing can be measured: the configured defaults, labelled as such. */
export function defaultTakeUp(config = FORECAST_CONFIG) {
  return { advising: { rate: config.ADVISING_TAKE_UP, n: 0, source: 'default' }, elective: () => ({ rate: config.ELECTIVE_TAKE_UP, n: 0, source: 'default' }) };
}

/**
 * Replaces the two guessed numbers (advising students take 90% of what is recommended, 35% of the eligible students pick one
 * elective) with rates MEASURED from past terms:
 *   for every past Winter or Spring term a student has records in, work out the student's semester THEN (from the semester now),
 *   find the courses recommended for it that the student could take (prerequisites passed, not passed or failed before), and
 *   count how many of them the student actually took in that term.
 *   advising  one overall rate (per course is too sparse). A student's CURRENT type stands in for the type at the time.
 *   elective  one rate per elective, pulled towards the rate of all electives when the elective has few students.
 * Every rate is pulled towards the default by a few virtual students (like the pass rate), and with fewer than MIN_HISTORY
 * measured students the default is used. input: { students, courses, records, currentTerm, config }
 */
export function measureTakeUp({ students = [], courses = [], records = [], currentTerm = null, config = FORECAST_CONFIG }) {
  const fallback = defaultTakeUp(config);
  if (!currentTerm || records.length === 0) return fallback;
  const byStudent = new Map();
  for (const r of records) {
    const id = String(r.student);
    if (!byStudent.has(id)) byStudent.set(id, []);
    byStudent.get(id).push(r);
  }
  const advising = { took: 0, eligible: 0, people: new Set() };
  const pooled = { took: 0, eligible: 0 }; // all electives together
  const perElective = new Map();
  const nowOrdinal = termOrdinal(currentTerm); // this term is still being registered: only finished terms are measured

  for (const s of students) {
    const rows = byStudent.get(String(s.id));
    if (!rows || !s.semester) continue;
    const terms = new Map(); // ordinal -> { year, season, took: Set(code) } for the student's regular terms
    for (const r of rows) {
      if (!REGULAR.has(r.season)) continue;
      const o = recordOrdinal(r);
      if (o >= nowOrdinal) continue;
      const t = terms.get(o) ?? { academicYear: r.academicYear, season: r.season, took: new Set() };
      t.took.add(normCode(r.courseCode));
      terms.set(o, t);
    }
    for (const [ord, t] of terms) {
      const semester = s.semester - semesterShift(t, currentTerm);
      if (semester < 1) continue;
      const before = (status) => new Set(rows.filter((r) => recordOrdinal(r) < ord && status(r.status)).map((r) => normCode(r.courseCode)));
      const passed = before((x) => x === 'passed');
      const failed = before((x) => x === 'failed' || x === 'unattended');
      for (const course of courses) {
        const code = normCode(course.code);
        if (passed.has(code) || failed.has(code)) continue; // done already, or a retake (counted on its own)
        if (!(course.recommendedFor ?? []).some((r) => r.major === s.major && r.semester === semester)) continue;
        if ((course.prerequisites ?? []).some((p) => !passed.has(normCode(p)))) continue;
        const took = t.took.has(code) ? 1 : 0;
        if (course.courseType === 'elective') {
          pooled.took += took;
          pooled.eligible += 1;
          const e = perElective.get(code) ?? { took: 0, eligible: 0, people: new Set() };
          e.took += took;
          e.eligible += 1;
          e.people.add(String(s.id));
          perElective.set(code, e);
        } else if (s.type === 'advising') {
          advising.took += took;
          advising.eligible += 1;
          advising.people.add(String(s.id));
        }
      }
    }
  }

  const pull = (tally, base, prior) => (tally.took + prior * base) / (tally.eligible + prior);
  const measured = (tally, base, prior) => (tally.eligible >= config.MIN_HISTORY ? { rate: pull(tally, base, prior), n: tally.people.size, source: 'history' } : null);
  const advisingRate = measured(advising, config.ADVISING_TAKE_UP, config.TAKE_UP_PRIOR) ?? fallback.advising;
  const electiveBase = pooled.eligible >= config.MIN_HISTORY ? pull(pooled, config.ELECTIVE_TAKE_UP, config.TAKE_UP_PRIOR) : null;
  return {
    advising: advisingRate,
    elective: (code) => {
      if (electiveBase === null) return fallback.elective(code);
      const e = perElective.get(normCode(code)) ?? { took: 0, eligible: 0, people: new Set() };
      return { rate: pull(e, electiveBase, config.ELECTIVE_COURSE_PRIOR), n: e.people?.size ?? 0, source: e.eligible >= config.MIN_HISTORY ? 'history' : 'pooled' };
    },
  };
}

// ---------------------------------------------------------------- the demand (pure)

/** passed / (passed + failed) per course code, pulled towards the default for courses with few results. */
export function passRates(records = [], config = FORECAST_CONFIG) {
  const tally = new Map();
  for (const r of records) {
    if (r.status !== 'passed' && r.status !== 'failed') continue;
    const key = normCode(r.courseCode);
    const t = tally.get(key) ?? { passed: 0, failed: 0 };
    t[r.status] += 1;
    tally.set(key, t);
  }
  const rate = new Map();
  for (const [key, t] of tally) {
    rate.set(key, (t.passed + config.PASS_PRIOR * config.DEFAULT_PASS_RATE) / (t.passed + t.failed + config.PASS_PRIOR));
  }
  return (code) => rate.get(normCode(code)) ?? config.DEFAULT_PASS_RATE;
}

/** What one student has done, by course code: { passed, failed, inProgress(Map code -> term key), enrolled(Set, this term) }. */
function historyOf(records, term) {
  const byStudent = new Map();
  for (const r of records) {
    const id = String(r.student);
    const h = byStudent.get(id) ?? { passed: new Set(), failed: new Set(), taking: new Set(), enrolled: new Set() };
    const code = normCode(r.courseCode);
    if (r.status === 'passed') h.passed.add(code);
    else if (r.status === 'failed' || r.status === 'unattended') h.failed.add(code);
    else if (r.status === 'in_progress') {
      if (r.academicYear === term.academicYear && r.season === term.season) h.enrolled.add(code);
      else h.taking.add(code);
    }
    byStudent.set(id, h);
  }
  return byStudent;
}

/** Courses a Submitted or Accepted graduation plan places in the target term: Map(student id -> Set of codes). */
function plannedCourses(plans, term) {
  const out = new Map();
  for (const p of plans) {
    if (p.status !== 'Submitted' && p.status !== 'Accepted') continue; // a Draft or Rejected plan is private or void
    for (const t of p.terms ?? []) {
      if (t.season !== term.season || startYear(t.year) !== startYear(term.academicYear)) continue;
      const set = out.get(String(p.student)) ?? new Set();
      for (const c of t.plannedCourses ?? []) set.add(normCode(c));
      out.set(String(p.student), set);
    }
  }
  return out;
}

/**
 * The demand of every course in the target term.
 *   input: { term, currentTerm, students: [{ id, type, major, semester }], courses, records, plans, removals, config }
 *   returns Map(course code -> { locked, likelyWeight, likelyCount, possibleWeight, possibleHigh, rows, expected, low, high, confidence, lockedShare })
 */
export function forecastDemand({ term, currentTerm = null, students = [], courses = [], records = [], plans = [], removals = [], config = FORECAST_CONFIG, takeUp = defaultTakeUp(config) }) {
  const shift = semesterShift(currentTerm, term);
  const live = shift === 0; // the target term is the current one: registrations are real, nobody is guessed
  const history = historyOf(records, term);
  const rate = passRates(records, config);
  const planned = plannedCourses(plans, term);
  const removed = new Set(removals.map((r) => `${r.student}|${normCode(r.courseCode)}`));
  const out = new Map();
  const slot = (code) => {
    if (!out.has(code)) out.set(code, { locked: 0, likelyWeight: 0, likelyCount: 0, possibleWeight: 0, possibleHigh: 0, rows: new Map() });
    return out.get(code);
  };
  const addRow = (entry, kind, label, weight, basis = null) => {
    const key = `${kind}|${label}`;
    const row = entry.rows.get(key) ?? { kind, label, students: 0, expected: 0, ...(basis ? { basis } : {}) };
    row.students += 1;
    row.expected += weight;
    entry.rows.set(key, row);
  };

  for (const s of students) {
    const h = history.get(String(s.id)) ?? { passed: new Set(), failed: new Set(), taking: new Set(), enrolled: new Set() };
    const semester = (s.semester ?? 0) + shift;
    const best = new Map(); // course code -> the strongest reason this student needs it

    for (const course of courses) {
      const code = normCode(course.code);
      if (h.passed.has(code)) continue;
      const offered = !course.offeringSeasons?.length || course.offeringSeasons.includes(term.season);
      const offer = (weight, kind, label, basis = null) => {
        const cur = best.get(code);
        if (!cur || weight > cur.weight) best.set(code, { weight, kind, label, course, basis });
      };

      if (h.enrolled.has(code)) offer(1, 'enrolled', 'Already registered this term');
      if (!offered) continue;
      if (planned.get(String(s.id))?.has(code)) offer(1, 'plan', 'In a graduation plan for this term');
      if (live) continue; // the current term: only the registered and planned students count

      if (h.failed.has(code) && !removed.has(`${s.id}|${code}`)) offer(1, 'failed', 'Failed or unattended: must be retaken');
      if (h.taking.has(code)) offer(1 - rate(code), 'retake', 'Taking it now: needed again only if failed');
      if (term.season === 'Summer' || h.taking.has(code)) continue; // Summer is not a regular semester

      const recommended = (course.recommendedFor ?? []).some((r) => r.major === s.major && r.semester === semester);
      if (!recommended) continue;
      // every prerequisite passed (1), still in progress (the chance it is passed), or missing (cannot take it)
      let ready = 1;
      for (const p of course.prerequisites ?? []) {
        const pc = normCode(p);
        ready *= h.passed.has(pc) ? 1 : h.taking.has(pc) ? rate(pc) : 0;
      }
      if (ready <= 0) continue;
      const label = `${s.major} · semester ${semester}`;
      if (course.courseType === 'elective') {
        const t = takeUp.elective(code);
        offer(t.rate * ready, 'elective', `${label}: may choose it`, t);
      } else if (s.type === 'normal') offer(ready, 'cohort_normal', `${label} (normal students, fixed schedule)`);
      else offer(takeUp.advising.rate * ready, 'cohort_advising', `${label} (advising students)`, takeUp.advising);
    }

    for (const { weight, kind, label, course, basis } of best.values()) {
      const entry = slot(String(course.code));
      if (LOCKED_KINDS.has(kind) || (kind === 'cohort_normal' && weight >= 0.999)) entry.locked += 1;
      else if (kind === 'elective') {
        entry.possibleWeight += weight;
        entry.possibleHigh += Math.min(1, weight * config.ELECTIVE_HIGH_FACTOR);
      } else {
        entry.likelyWeight += weight;
        entry.likelyCount += 1;
      }
      addRow(entry, kind, label, weight, basis);
    }
  }

  for (const entry of out.values()) {
    const raw = entry.locked + entry.likelyWeight + entry.possibleWeight;
    entry.expected = Math.round(raw);
    entry.low = entry.locked;
    entry.high = Math.max(entry.expected, Math.ceil(entry.locked + entry.likelyCount + entry.possibleHigh));
    entry.lockedShare = raw > 0 ? entry.locked / raw : 0;
    entry.confidence = raw <= 0 ? 'none' : entry.lockedShare >= config.HIGH_CONFIDENCE ? 'high' : entry.lockedShare >= config.MEDIUM_CONFIDENCE ? 'medium' : 'low';
    entry.rows = [...entry.rows.values()].map((r) => ({ ...r, expected: Math.round(r.expected * 100) / 100 })).sort((a, b) => b.expected - a.expected);
  }
  return out;
}

// ---------------------------------------------------------------- demand against seats (pure)

/** 'short' (expected is over the seats), 'tight' (85% or more, or the high estimate is over), else 'enough'. */
export function seatStatus({ expected, high, seats }, config = FORECAST_CONFIG) {
  if (seats <= 0) return expected > 0 ? 'short' : 'enough';
  if (expected > seats) return 'short';
  if (expected >= config.TIGHT_RATIO * seats || high > seats) return 'tight';
  return 'enough';
}

const median = (list) => {
  const sorted = [...list].sort((a, b) => a - b);
  return sorted.length ? sorted[Math.floor(sorted.length / 2)] : null;
};

/** The types a course is taught in, by its hours (a course without hours recorded falls back to the groups it has). */
export function neededTypes(course, groups = []) {
  const byHours = SLOT_TYPES.filter((t) => (course?.[`${t}Hours`] ?? 0) > 0);
  return byHours.length ? byHours : SLOT_TYPES.filter((t) => groups.some((g) => g.type === t));
}

/**
 * One offering against its course's demand. `demand` may be undefined (nobody needs the course: everything is 0).
 * Returns the full "outlook" the screens use: status, the numbers, seats per type, the tightest type and a suggestion.
 */
export function outlookFor({ offering, course, demand, live = false, previous = null, config = FORECAST_CONFIG }) {
  const groups = offering?.groups ?? [];
  const d = demand ?? { expected: 0, low: 0, high: 0, locked: 0, confidence: 'none', rows: [] };
  const types = {};
  for (const type of neededTypes(course, groups)) {
    const list = groups.filter((g) => g.type === type);
    if (list.length === 0) continue; // a missing type is "Before you publish"'s job, not a seat shortage
    const seats = list.reduce((n, g) => n + (g.maxCapacity ?? 0), 0);
    const taken = list.reduce((n, g) => n + (g.assignedCount ?? 0), 0);
    types[type] = { seats, taken, groups: list.length, size: median(list.map((g) => g.maxCapacity ?? 0)) };
  }
  const present = Object.keys(types);

  let binding = null;
  for (const type of present) {
    const t = types[type];
    // In the live term the students already in THIS type's groups are real: never show less than the seats already taken.
    t.expected = live ? Math.max(d.expected, t.taken) : d.expected;
    t.high = Math.max(d.high, t.expected);
    t.status = seatStatus({ expected: t.expected, high: t.high, seats: t.seats }, config);
    t.shortBy = Math.max(0, t.expected - t.seats);
    t.ratio = t.seats > 0 ? t.expected / t.seats : t.expected > 0 ? Infinity : 0;
    if (!binding || t.ratio > types[binding].ratio) binding = type;
  }
  const expected = binding ? types[binding].expected : d.expected;
  const high = binding ? types[binding].high : Math.max(d.high, d.expected);
  const status = binding ? types[binding].status : groups.length === 0 ? 'nogroups' : 'enough';

  let suggestion = null;
  if (binding && (status === 'short' || status === 'tight')) {
    const t = types[binding];
    const size = t.size ?? DEFAULT_GROUP_SIZE[binding];
    const groupsToAdd = status === 'short' ? Math.max(1, Math.ceil(t.shortBy / size)) : 1;
    suggestion = { type: binding, groups: groupsToAdd, capacity: size, seatsAdded: groupsToAdd * size };
  }

  return {
    status,
    expected,
    low: Math.min(d.low, expected),
    high,
    confidence: d.confidence,
    locked: d.locked,
    live,
    types,
    binding,
    shortBy: binding ? types[binding].shortBy : 0,
    suggestion,
    breakdown: d.rows,
    lastYear: previous,
    tightRatio: config.TIGHT_RATIO,
  };
}

/** The small version the offerings LIST needs for its tag and its "Seat outlook" filter. */
export const compactOutlook = (o) => ({ status: o.status, expected: o.expected, low: o.low, high: o.high, shortBy: o.shortBy, type: o.binding });

// ---------------------------------------------------------------- loading (the only part that reads the database)

const CACHE_MS = 30 * 1000;
// term id -> { at, promise }. The PROMISE is cached, so many requests at once (the Admin Home opens every offering in parallel)
// share one computation instead of each reloading every student and record. Only the DEMAND is cached: seats are always read fresh.
const demandCache = new Map();
const previousCache = new Map();

/** Runs `work` once per key per 30 seconds; concurrent callers share the same promise, and a failure is not kept. */
function cached(cache, key, work) {
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < CACHE_MS) return hit.promise;
  const promise = work().catch((err) => {
    if (cache.get(key)?.promise === promise) cache.delete(key);
    throw err;
  });
  cache.set(key, { at: Date.now(), promise });
  return promise;
}

/** The term being prepared: the first term after the current one that already has offerings, else the current term. */
export async function planningTerm() {
  const current = await Term.findOne({ isCurrent: true });
  if (!current) return Term.findOne().sort({ termStart: -1 });
  const later = await Term.find({ termStart: { $gt: current.termStart } }).sort({ termStart: 1 });
  for (const t of later) if (await CourseOffering.exists({ term: t._id })) return t;
  return current;
}

/** Demand for every catalogue course in one term (cached for 30 seconds). Returns { term, currentTerm, shift, live, demand, courses }. */
export function loadDemand(term) {
  return cached(demandCache, String(term._id), () => computeDemand(term));
}

async function computeDemand(term) {
  const [currentTerm, users, courses, records, plans, removals] = await Promise.all([
    Term.findOne({ isCurrent: true }),
    User.find({ role: 'student', isActive: { $ne: false } }).select('student').lean(),
    Course.find().select('code name courseType lectureHours tutorialHours labHours prerequisites offeringSeasons recommendedFor').lean(),
    AcademicRecord.find().select('student courseCode status academicYear season').lean(),
    GraduationPlan.find({ status: { $in: ['Submitted', 'Accepted'] } }).select('student status terms').lean(),
    MandatoryRemovalRequest.find({ status: 'Approved' }).select('student courseCode').lean(),
  ]);
  const students = users
    .filter((u) => u.student?.currentSemester)
    .map((u) => ({ id: String(u._id), type: u.student.studentType, major: u.student.major, semester: u.student.currentSemester }));

  const takeUp = measureTakeUp({ students, courses, records, currentTerm });
  const demand = forecastDemand({ term, currentTerm, students, courses, records, plans, removals, takeUp });
  return { term, currentTerm, shift: semesterShift(currentTerm, term), live: semesterShift(currentTerm, term) === 0, demand, courses, takeUp };
}

/** Last year's seats used by the same season of the year before: { termName, used, seats } per course code, or nothing. */
function lastYearOf(term) {
  return cached(previousCache, String(term._id), () => loadLastYear(term));
}

async function loadLastYear(term) {
  const wanted = `${startYear(term.academicYear) - 1}/${startYear(term.academicYear)}`;
  const previous = await Term.findOne({ season: term.season, academicYear: wanted });
  if (!previous) return new Map();
  const offerings = await CourseOffering.find({ term: previous._id }).populate('course', 'code lectureHours tutorialHours labHours').lean();
  const out = new Map();
  for (const o of offerings) {
    if (!o.course) continue;
    const used = Math.max(0, ...SLOT_TYPES.map((t) => o.groups.filter((g) => g.type === t).reduce((n, g) => n + (g.assignedCount ?? 0), 0)));
    const seats = Math.max(0, ...SLOT_TYPES.map((t) => o.groups.filter((g) => g.type === t).reduce((n, g) => n + (g.maxCapacity ?? 0), 0)));
    out.set(normCode(o.course.code), { termName: `${previous.season} ${previous.academicYear}`, used, seats });
  }
  return out;
}

/**
 * The outlook of the given offerings of one term (course must be populated with its hours).
 * Returns Map(offering id -> outlook). Never throws for a missing course: such an offering is just left out.
 */
export async function outlooksForOffering(term, offerings) {
  const [{ demand, live }, previous] = await Promise.all([loadDemand(term), lastYearOf(term)]);
  const out = new Map();
  for (const o of offerings) {
    if (!o.course?.code) continue;
    const code = String(o.course.code);
    out.set(String(o._id), outlookFor({ offering: o, course: o.course, demand: demand.get(code), live, previous: previous.get(normCode(code)) ?? null }));
  }
  return out;
}

/** Everything the "Demand" API returns for one term: every course with demand, with its offering's seats when it has one. */
export async function forecastForTerm(term) {
  const { demand, live, shift, courses } = await loadDemand(term);
  const offerings = await CourseOffering.find({ term: term._id }).populate('course', 'code name courseType lectureHours tutorialHours labHours').lean();
  const previous = await lastYearOf(term);
  const byCode = new Map(offerings.filter((o) => o.course).map((o) => [String(o.course.code), o]));
  const rows = [];
  const notOffered = [];

  for (const course of courses) {
    const code = String(course.code);
    const d = demand.get(code);
    const offering = byCode.get(code) ?? null;
    if (!d && !offering) continue;
    const outlook = offering ? outlookFor({ offering, course: offering.course, demand: d, live, previous: previous.get(normCode(code)) ?? null }) : null;
    rows.push({
      code,
      name: course.name,
      courseType: course.courseType,
      expected: d?.expected ?? 0,
      low: d?.low ?? 0,
      high: d?.high ?? 0,
      confidence: d?.confidence ?? 'none',
      breakdown: d?.rows ?? [], // who is counted: the "Why this number?" pop-up also works for a course with no offering yet
      offeringId: offering ? String(offering._id) : null,
      isPublished: offering ? Boolean(offering.isPublished) : null,
      outlook: outlook ? compactOutlook(outlook) : null,
    });
    // electives are choices, so an elective with no offering is not "needed but missing"
    if (!offering && d && d.expected >= 1 && course.courseType !== 'elective') notOffered.push({ code, name: course.name, expected: d.expected, low: d.low, high: d.high });
  }
  notOffered.sort((a, b) => b.expected - a.expected);
  const count = (s) => rows.filter((r) => r.outlook?.status === s).length;
  return {
    term: { _id: term._id, name: term.name, season: term.season, academicYear: term.academicYear },
    live,
    semesterShift: shift,
    totals: { short: count('short'), tight: count('tight'), enough: count('enough') },
    courses: rows,
    notOffered,
    assumptions: FORECAST_CONFIG,
  };
}
