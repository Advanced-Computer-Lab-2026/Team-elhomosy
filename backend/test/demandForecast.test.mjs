/**
 * MODULE 7, Demand Forecast: unit tests of the pure functions (no database, no server).
 *   cd backend && node --test test/demandForecast.test.mjs
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { forecastDemand, outlookFor, semesterShift, seatStatus, passRates, normCode, measureTakeUp, defaultTakeUp, FORECAST_CONFIG } from '../src/services/demandForecast.js';

const WINTER = { season: 'Winter', academicYear: '2026/2027' };
const SPRING = { season: 'Spring', academicYear: '2026/2027' };
const SUMMER = { season: 'Summer', academicYear: '2026/2027' };
const NEXT_WINTER = { season: 'Winter', academicYear: '2027/2028' };

const course = (code, extra = {}) => ({
  code,
  name: code,
  courseType: 'core',
  lectureHours: 2,
  tutorialHours: 2,
  labHours: 0,
  prerequisites: [],
  offeringSeasons: ['Winter', 'Spring'],
  recommendedFor: [{ major: 'CS', semester: 9 }],
  ...extra,
});
const student = (id, over = {}) => ({ id, type: 'advising', major: 'CS', semester: 8, ...over });

test('semesters move up by one in Winter and Spring, but not in Summer', () => {
  assert.equal(semesterShift(WINTER, WINTER), 0);
  assert.equal(semesterShift(WINTER, SPRING), 1);
  assert.equal(semesterShift(WINTER, SUMMER), 1);
  assert.equal(semesterShift(WINTER, NEXT_WINTER), 2);
  assert.equal(semesterShift(SPRING, WINTER), 0, 'a past term needs no guessing');
});

test('course codes are matched however they are spelled', () => {
  assert.equal(normCode('CSEN 701'), normCode('csen701'));
  assert.equal(normCode('CSEN-701'), 'CSEN701');
});

test('a pass rate is pulled towards the default when there are few results', () => {
  const rate = passRates([{ courseCode: 'A 1', status: 'failed' }]);
  assert.ok(rate('A 1') > 0.5 && rate('A 1') < 0.85, 'one failure is not 0%');
  assert.equal(rate('UNKNOWN 9'), 0.85);
});

test('normal students of the right semester are locked demand; advising students are likely demand', () => {
  const demand = forecastDemand({
    term: SPRING,
    currentTerm: WINTER,
    students: [student('n1', { type: 'normal' }), student('n2', { type: 'normal' }), student('a1'), student('a2')],
    courses: [course('CSEN 1001')],
  });
  const d = demand.get('CSEN 1001');
  assert.equal(d.locked, 2);
  assert.equal(d.likelyCount, 2);
  assert.equal(d.expected, 4); // 2 + 2 x 0.9 = 3.8
  assert.equal(d.low, 2);
  assert.ok(d.high >= d.expected);
  assert.equal(d.confidence, 'medium');
});

test('a failed course must be retaken (locked) unless a removal was approved', () => {
  const base = {
    term: SPRING,
    currentTerm: WINTER,
    students: [student('s1', { semester: 3 })], // the course is NOT recommended for semester 4
    courses: [course('CSEN 301', { recommendedFor: [{ major: 'CS', semester: 3 }] })],
    records: [{ student: 's1', courseCode: 'CSEN 301', status: 'failed', academicYear: '2025/2026', season: 'Winter' }],
  };
  assert.equal(forecastDemand(base).get('CSEN 301').locked, 1);
  assert.equal(forecastDemand({ ...base, removals: [{ student: 's1', courseCode: 'CSEN 301' }] }).get('CSEN 301'), undefined);
});

test('a passed course is never counted, and a missing prerequisite blocks the cohort', () => {
  const demand = forecastDemand({
    term: SPRING,
    currentTerm: WINTER,
    students: [student('done'), student('blocked'), student('ok')],
    courses: [course('CSEN 1001', { prerequisites: ['CSEN 901'] })],
    records: [
      { student: 'done', courseCode: 'CSEN 1001', status: 'passed', academicYear: '2025/2026', season: 'Spring' },
      { student: 'ok', courseCode: 'CSEN 901', status: 'passed', academicYear: '2025/2026', season: 'Spring' },
    ],
  });
  assert.equal(demand.get('CSEN 1001').likelyCount, 1, 'only the student who passed the prerequisite');
});

test('a prerequisite still in progress counts by the chance it is passed', () => {
  const demand = forecastDemand({
    term: SPRING,
    currentTerm: WINTER,
    students: [student('p1', { type: 'normal' })],
    courses: [course('CSEN 1001', { prerequisites: ['CSEN 901'] })],
    records: [{ student: 'p1', courseCode: 'CSEN 901', status: 'in_progress', academicYear: '2026/2027', season: 'Winter' }],
  });
  const d = demand.get('CSEN 1001');
  assert.equal(d.locked, 0, 'not locked: the prerequisite may still be failed');
  assert.equal(d.likelyCount, 1);
  assert.ok(d.likelyWeight > 0.8 && d.likelyWeight < 1);
});

test('electives are a guess: counted by a take-up rate, never locked', () => {
  const students = Array.from({ length: 20 }, (_, i) => student(`e${i}`));
  const d = forecastDemand({ term: SPRING, currentTerm: WINTER, students, courses: [course('ELCT 900', { courseType: 'elective' })] }).get('ELCT 900');
  assert.equal(d.locked, 0);
  assert.equal(d.expected, 7); // 20 x 0.35
  assert.ok(d.high > d.expected);
  assert.equal(d.confidence, 'low');
});

test('a Submitted graduation plan counts for its term; a Draft plan does not', () => {
  const mk = (status) => ({ student: 'g1', status, terms: [{ season: 'Spring', year: '2026/2027', plannedCourses: ['CSEN1001'] }] });
  const input = { term: SPRING, currentTerm: WINTER, students: [student('g1', { semester: 2 })], courses: [course('CSEN 1001')] };
  assert.equal(forecastDemand({ ...input, plans: [mk('Submitted')] }).get('CSEN 1001').locked, 1);
  assert.equal(forecastDemand({ ...input, plans: [mk('Draft')] }).get('CSEN 1001'), undefined);
});

test('Summer has no regular cohort demand, only retakes', () => {
  const demand = forecastDemand({
    term: SUMMER,
    currentTerm: WINTER,
    students: [student('s1', { type: 'normal' })],
    courses: [course('CSEN 1001', { offeringSeasons: ['Summer'] })],
  });
  assert.equal(demand.size, 0);
});

test('the current term counts only the students already registered', () => {
  const demand = forecastDemand({
    term: WINTER,
    currentTerm: WINTER,
    students: [student('r1', { semester: 9, type: 'normal' }), student('r2', { semester: 9, type: 'normal' })],
    courses: [course('CSEN 1001')],
    records: [{ student: 'r1', courseCode: 'CSEN 1001', status: 'in_progress', academicYear: '2026/2027', season: 'Winter' }],
  });
  assert.equal(demand.get('CSEN 1001').locked, 1, 'r2 is not registered, so nobody is guessed');
});

test('seat status: enough, tight and short', () => {
  assert.equal(seatStatus({ expected: 20, high: 24, seats: 50 }), 'enough');
  assert.equal(seatStatus({ expected: 22, high: 24, seats: 25 }), 'tight'); // 88%
  assert.equal(seatStatus({ expected: 20, high: 30, seats: 25 }), 'tight'); // only the high estimate is over
  assert.equal(seatStatus({ expected: 41, high: 52, seats: 25 }), 'short');
  assert.equal(seatStatus({ expected: 3, high: 3, seats: 0 }), 'short');
});

test('an offering is compared only on the types it has groups for, and suggests extra groups when short', () => {
  const offering = { groups: [{ type: 'lecture', maxCapacity: 300 }, { type: 'tutorial', maxCapacity: 25 }] };
  const c = course('CSEN 703', { labHours: 2 }); // the course has lab hours but no lab group yet
  const demand = { expected: 41, low: 33, high: 52, locked: 33, confidence: 'high', rows: [] };
  const o = outlookFor({ offering, course: c, demand });
  assert.deepEqual(Object.keys(o.types).sort(), ['lecture', 'tutorial'], 'the missing lab is not a seat shortage');
  assert.equal(o.status, 'short');
  assert.equal(o.binding, 'tutorial');
  assert.equal(o.shortBy, 16);
  assert.deepEqual(o.suggestion, { type: 'tutorial', groups: 1, capacity: 25, seatsAdded: 25 });
});

test('an offering with no groups says so instead of showing a shortage', () => {
  const o = outlookFor({ offering: { groups: [] }, course: course('X 1'), demand: { expected: 10, low: 5, high: 12, locked: 5, confidence: 'medium', rows: [] } });
  assert.equal(o.status, 'nogroups');
  assert.equal(o.suggestion, null);
});

test('in the live term each type uses its own taken seats', () => {
  const offering = { groups: [{ type: 'lecture', maxCapacity: 300, assignedCount: 120 }, { type: 'tutorial', maxCapacity: 25, assignedCount: 15 }] };
  const o = outlookFor({ offering, course: course('X 3'), demand: { expected: 5, low: 5, high: 5, locked: 5, confidence: 'high', rows: [] }, live: true });
  assert.equal(o.types.lecture.expected, 120);
  assert.equal(o.types.tutorial.expected, 15, 'the lecture count must not leak into the tutorial');
  assert.equal(o.binding, 'tutorial'); // 15 of 25 seats is fuller than 120 of 300
});

test('in the live term the seats already taken are never ignored', () => {
  const offering = { groups: [{ type: 'tutorial', maxCapacity: 25, assignedCount: 25 }] };
  const o = outlookFor({ offering, course: course('X 2', { lectureHours: 0 }), demand: { expected: 3, low: 3, high: 3, locked: 3, confidence: 'high', rows: [] }, live: true });
  assert.equal(o.expected, 25);
  assert.equal(o.status, 'tight');
});

// ---------------------------------------------------------------- take-up rates measured from past terms

const PAST_SPRING = { academicYear: '2025/2026', season: 'Spring' };
const record = (studentId, code, term = PAST_SPRING, status = 'passed') => ({ student: studentId, courseCode: code, status, ...term });
const FILLER = course('FILL 100', { recommendedFor: [] }); // a course nobody is "eligible" for: it only shows a student was enrolled that term
/** 40 advising students, last Spring in semester 8: `took` of them took SEM 801 (recommended for semester 8). */
function pastCohort(took, type = 'advising') {
  const students = Array.from({ length: 40 }, (_, i) => student(`s${i}`, { type, semester: 9 }));
  const records = students.flatMap((s, i) => [record(s.id, 'FILL 100'), ...(i < took ? [record(s.id, 'SEM 801')] : [])]);
  return { students, records, courses: [course('SEM 801', { recommendedFor: [{ major: 'CS', semester: 8 }] }), FILLER] };
}

test('with no history the rates are the defaults, and they say so', () => {
  const t = measureTakeUp({ students: [], courses: [], records: [], currentTerm: WINTER });
  assert.deepEqual(t.advising, { rate: FORECAST_CONFIG.ADVISING_TAKE_UP, n: 0, source: 'default' });
  assert.equal(t.elective('X 1').rate, FORECAST_CONFIG.ELECTIVE_TAKE_UP);
  assert.equal(defaultTakeUp().advising.source, 'default');
});

test('the advising rate is measured from the students who could take the course last term', () => {
  const t = measureTakeUp({ ...pastCohort(34), currentTerm: WINTER });
  assert.equal(t.advising.source, 'history');
  assert.equal(t.advising.n, 40);
  // (34 took + 10 virtual students at 0.9) / (40 + 10)
  assert.ok(Math.abs(t.advising.rate - 0.86) < 1e-9, `got ${t.advising.rate}`);
});

test('normal students are not used for the advising rate, and too little history keeps the default', () => {
  const normal = measureTakeUp({ ...pastCohort(10, 'normal'), currentTerm: WINTER });
  assert.equal(normal.advising.source, 'default');
  const few = pastCohort(3);
  const tiny = measureTakeUp({ students: few.students.slice(0, 5), courses: few.courses, records: few.records, currentTerm: WINTER });
  assert.equal(tiny.advising.source, 'default', 'only 5 students: not enough to trust');
});

test('a student who already passed or failed the course is not counted as someone who could take it', () => {
  const c = pastCohort(0);
  const before = { academicYear: '2024/2025', season: 'Spring' };
  c.records.push(record('s0', 'SEM 801', before, 'passed'), record('s1', 'SEM 801', before, 'failed'));
  const t = measureTakeUp({ ...c, currentTerm: WINTER });
  assert.equal(t.advising.n, 38, 'two of the 40 are left out: they passed it or must retake it');
});

test('an elective gets its own measured rate, pulled towards the rate of all electives', () => {
  const E = course('ELEC 901', { courseType: 'elective', recommendedFor: [{ major: 'CS', semester: 8 }] });
  const students = Array.from({ length: 40 }, (_, i) => student(`e${i}`, { semester: 9 }));
  const records = students.flatMap((s, i) => [record(s.id, 'FILL 100'), ...(i < 10 ? [record(s.id, 'ELEC 901')] : [])]);
  const t = measureTakeUp({ students, courses: [E, FILLER], records, currentTerm: WINTER });
  const rate = t.elective('ELEC 901');
  assert.equal(rate.source, 'history');
  assert.equal(rate.n, 40, 'counted in students, not in course-and-student pairs');
  assert.ok(rate.rate > 0.2 && rate.rate < 0.3, `10 of 40 took it, so about 0.25, got ${rate.rate}`);
  assert.equal(t.elective('SOMETHING ELSE').source, 'pooled', 'an elective nobody could take yet uses the pooled rate');
});

test('the term being registered now is not counted as the past', () => {
  const c = pastCohort(0);
  const nowRows = c.students.flatMap((s) => [record(s.id, 'FILL 100', WINTER, 'in_progress')]);
  const t = measureTakeUp({ ...c, records: nowRows, currentTerm: WINTER });
  assert.equal(t.advising.source, 'default', 'only this term\'s rows: nothing finished to measure');
});

test('the forecast uses the measured rate and the row says where it came from', () => {
  const past = pastCohort(34);
  // next term these students are in semester 10, so SEM 1001 (recommended for 10) is what they need
  const target = course('SEM 1001', { recommendedFor: [{ major: 'CS', semester: 10 }] });
  const takeUp = measureTakeUp({ ...past, currentTerm: WINTER });
  const out = forecastDemand({ term: SPRING, currentTerm: WINTER, students: past.students, courses: [target], records: [], takeUp });
  const d = out.get('SEM 1001');
  assert.equal(d.expected, Math.round(40 * 0.86));
  assert.equal(d.rows[0].basis.source, 'history');
  assert.equal(d.rows[0].basis.n, 40);
  // and without it, the old default of 0.9
  assert.equal(forecastDemand({ term: SPRING, currentTerm: WINTER, students: past.students, courses: [target] }).get('SEM 1001').expected, 36);
});
