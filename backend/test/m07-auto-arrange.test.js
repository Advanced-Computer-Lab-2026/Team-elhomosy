// MODULE 7, Sprint 2: unit tests for the auto-arrange service (no database). Run: node --test "backend/test/*.test.js"
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { findValidWeeks, rankWeeks } from '../src/services/m07-auto-arrange.js';
import { sessionsOverlap } from '../src/services/offeringRules.js';

// ---------------------------------------------------------------- small hand-made offerings

const at = (day, slot) => {
  const times = [['08:15', '09:45'], ['10:00', '11:30'], ['11:45', '13:15'], ['13:45', '15:15'], ['15:45', '17:15']][slot - 1];
  return { day, startTime: times[0], endTime: times[1], room: 'C7.301' };
};
const group = (code, type, groupNumber, sessions, { max = 30, assigned = 0 } = {}) => ({
  _id: `${code}-${type}-${groupNumber}`,
  type,
  groupNumber,
  sessions,
  maxCapacity: max,
  assignedCount: assigned,
});
const course = (code, groups, { isPublished = true } = {}) => ({ courseId: `c-${code}`, code, offering: { _id: `o-${code}`, isPublished, groups } });

const weekGroups = (week) => week.flatMap((row) => [row.lecture, row.tutorial, row.lab].filter(Boolean));
const ids = (week) => weekGroups(week).map((g) => g._id).sort().join(',');
const clashFree = (week) => {
  const sessions = weekGroups(week).flatMap((g) => g.sessions);
  return sessions.every((s, i) => sessions.every((t, j) => i === j || !sessionsOverlap(s, t)));
};

// A: 1 lecture, 2 tutorials, no lab.  B: 1 lecture, 2 tutorials, 1 lab.  Nothing clashes: 2 x 2 = 4 weeks.
const A = () =>
  course('CSEN 401', [
    group('A', 'lecture', 1, [at('Sunday', 1)]),
    group('A', 'tutorial', 1, [at('Monday', 1)]),
    group('A', 'tutorial', 2, [at('Monday', 2)]),
  ]);
const B = () =>
  course('MATH 203', [
    group('B', 'lecture', 1, [at('Tuesday', 1)]),
    group('B', 'tutorial', 1, [at('Wednesday', 1)]),
    group('B', 'tutorial', 2, [at('Wednesday', 2)]),
    group('B', 'lab', 1, [at('Thursday', 1)]),
  ]);

// ---------------------------------------------------------------- commit 1: the search

test('clash-free case: finds every valid week', () => {
  const { weeks, partial, reason } = findValidWeeks([A(), B()]);
  assert.equal(weeks.length, 4);
  assert.equal(partial, false);
  assert.equal(reason, null);
  assert.equal(new Set(weeks.map(ids)).size, 4, 'no week is repeated');
  for (const w of weeks) {
    assert.deepEqual(w.map((r) => r.code), ['CSEN 401', 'MATH 203'], 'one row per course, in input order');
    assert.ok(w[0].lecture && w[0].tutorial && w[1].lecture && w[1].tutorial && w[1].lab);
    assert.ok(clashFree(w));
  }
});

test('clashing groups are never combined', () => {
  const b = B();
  b.offering.groups.find((g) => g._id === 'B-tutorial-1').sessions = [at('Monday', 1)]; // = CSEN 401 tutorial 1
  const { weeks } = findValidWeeks([A(), b]);
  assert.equal(weeks.length, 3);
  for (const w of weeks) {
    assert.ok(clashFree(w));
    assert.ok(!(w[0].tutorial._id === 'A-tutorial-1' && w[1].tutorial._id === 'B-tutorial-1'));
  }
});

test("a course's own lecture and tutorial may not clash", () => {
  const a = course('CSEN 401', [
    group('A', 'lecture', 1, [at('Sunday', 1)]),
    group('A', 'tutorial', 1, [at('Sunday', 1)]),
    group('A', 'tutorial', 2, [at('Sunday', 2)]),
  ]);
  const { weeks } = findValidWeeks([a]);
  assert.equal(weeks.length, 1);
  assert.equal(weeks[0][0].tutorial.groupNumber, 2);
});

test('the limit is respected', () => {
  const { weeks, partial } = findValidWeeks([A(), B()], [], { limit: 2 });
  assert.equal(weeks.length, 2);
  assert.equal(partial, false);
});

test("full groups are skipped, but the student's own held group is kept", () => {
  const a = course('CSEN 401', [
    group('A', 'lecture', 1, [at('Sunday', 1)]),
    group('A', 'tutorial', 1, [at('Monday', 1)], { max: 30, assigned: 30 }), // full
    group('A', 'tutorial', 2, [at('Monday', 2)], { max: 30, assigned: 30 }), // full, but the student is in it
    group('A', 'tutorial', 3, [at('Monday', 3)], { max: 30, assigned: 10 }),
  ]);
  const { weeks } = findValidWeeks([a], ['A-tutorial-2']);
  assert.deepEqual(weeks.map((w) => w[0].tutorial.groupNumber).sort(), [2, 3]);
});

test('unpublished offering: no week, and the course is named as blocking', () => {
  const { weeks, reason } = findValidWeeks([B(), course('CSEN 401', A().offering.groups, { isPublished: false })]);
  assert.equal(weeks.length, 0);
  assert.equal(reason, 'CSEN 401 is not published yet');
});

test('every group of a type full: no week, and the reason says so', () => {
  const a = A();
  a.offering.groups.push(group('A', 'lab', 1, [at('Saturday', 1)], { max: 20, assigned: 20 }));
  const { weeks, reason } = findValidWeeks([a, B()]);
  assert.equal(weeks.length, 0);
  assert.equal(reason, 'CSEN 401: all lab groups are full');
});

test('impossible case (every lab clashes): no week, and the reason names the blocking course', () => {
  const math = course('MATH 203', [group('B', 'lecture', 1, [at('Sunday', 3)])]);
  const csen = course('CSEN 401', [
    group('A', 'lecture', 1, [at('Monday', 1)]),
    group('A', 'lab', 1, [at('Sunday', 3)]),
    group('A', 'lab', 2, [at('Sunday', 3)]),
    group('A', 'lab', 3, [at('Sunday', 3)]),
  ]);
  const { weeks, partial, reason } = findValidWeeks([csen, math]);
  assert.equal(weeks.length, 0);
  assert.equal(partial, false);
  assert.equal(reason, 'CSEN 401 lab: every free lab group clashes with MATH 203 lecture 1');
});

test('a course with no lab groups needs no lab', () => {
  const { weeks } = findValidWeeks([A()]);
  assert.equal(weeks.length, 2);
  for (const w of weeks) assert.equal(w[0].lab, null);
});

test('time limit: stops and marks the result partial', () => {
  const { weeks, partial, reason } = findValidWeeks([A(), B()], [], { timeLimitMs: 0 });
  assert.equal(partial, true);
  assert.equal(weeks.length, 0);
  assert.match(reason, /within 0 seconds/);
});

test('an empty draft has no week', () => {
  assert.deepEqual(findValidWeeks([]), { weeks: [], partial: false, reason: 'The draft has no courses yet' });
});

// ---------------------------------------------------------------- commit 2: ranking by preferences

// a week made by hand: one course per group given, e.g. weekOf(['lecture', 1, [at('Sunday', 1)]], ...)
const weekOf = (...specs) =>
  specs.map(([type, groupNumber, sessions], i) => ({
    courseId: `c${i}`,
    code: `C${i}`,
    offeringId: `o${i}`,
    lecture: null,
    tutorial: null,
    lab: null,
    [type]: group(`C${i}`, type, groupNumber, sessions),
  }));

test('days off: a week without Thursday classes wins, with a satisfied / missed list', () => {
  const busyThursday = weekOf(['lecture', 1, [at('Sunday', 1)]], ['tutorial', 1, [at('Thursday', 1)]]);
  const freeThursday = weekOf(['lecture', 1, [at('Sunday', 1)]], ['tutorial', 2, [at('Monday', 1)]]);
  const { options, rankedBy } = rankWeeks([busyThursday, freeThursday], { desiredDaysOff: ['Thursday'], priorityOrder: ['desiredDaysOff'] });
  assert.equal(rankedBy, 'preferences');
  assert.equal(options[0].courses, freeThursday);
  assert.deepEqual(options[0].satisfied, ['Thursday off']);
  assert.deepEqual(options[0].missed, []);
  assert.equal(options[0].metCount, 1);
  assert.equal(options[0].totalCount, 1);
  assert.equal(options[0].score, 7); // first in priorityOrder: 6 kinds + 1 - 0
  assert.deepEqual(options[1].missed, ['Thursday off']);
  assert.equal(options[1].score, 0);
});

test('priorityOrder decides which week wins', () => {
  const thursdayOff = weekOf(['lecture', 1, [at('Sunday', 1)]]); // Thursday off, but not group 2
  const group2 = weekOf(['lecture', 2, [at('Thursday', 1)]]); // group 2, but classes on Thursday
  const prefs = { desiredDaysOff: ['Thursday'], preferredGroups: [2] };
  const a = rankWeeks([thursdayOff, group2], { ...prefs, priorityOrder: ['desiredDaysOff', 'preferredGroups'] });
  const b = rankWeeks([thursdayOff, group2], { ...prefs, priorityOrder: ['preferredGroups', 'desiredDaysOff'] });
  assert.equal(a.options[0].courses, thursdayOff);
  assert.equal(b.options[0].courses, group2);
  assert.deepEqual(b.options[0].satisfied, ['Group 2']);
  assert.deepEqual(b.options[0].missed, ['Thursday off']);
});

test('a kind missing from priorityOrder weighs the least', () => {
  const thursdayOff = weekOf(['lecture', 1, [at('Sunday', 1)]]);
  const group2 = weekOf(['lecture', 2, [at('Thursday', 1)]]);
  const { options } = rankWeeks([thursdayOff, group2], { desiredDaysOff: ['Thursday'], preferredGroups: [2], priorityOrder: ['preferredGroups'] });
  assert.equal(options[0].courses, group2);
  assert.equal(options[0].score, 7);
  assert.equal(options[1].score, 1);
});

test('same score: fewer gaps wins', () => {
  const withGap = weekOf(['lecture', 1, [at('Sunday', 1)]], ['tutorial', 1, [at('Sunday', 3)]]); // slot 2 free between
  const noGap = weekOf(['lecture', 1, [at('Sunday', 1)]], ['tutorial', 1, [at('Sunday', 2)]]);
  const { options } = rankWeeks([withGap, noGap], { desiredDaysOff: ['Thursday'] });
  assert.equal(options[0].score, options[1].score);
  assert.equal(options[0].courses, noGap);
  assert.equal(options[0].gaps, 0);
  assert.equal(options[1].gaps, 1);
});

test('no preferences: ranked by fewest gaps only', () => {
  const twoGaps = weekOf(['lecture', 1, [at('Sunday', 1)]], ['tutorial', 1, [at('Sunday', 4)]]);
  const oneGap = weekOf(['lecture', 1, [at('Monday', 1)]], ['tutorial', 1, [at('Monday', 3)]]);
  const noGap = weekOf(['lecture', 1, [at('Tuesday', 1)]], ['tutorial', 1, [at('Wednesday', 5)]]);
  for (const pref of [null, { preferredDays: [], desiredDaysOff: [], priorityOrder: [] }]) {
    const { options, rankedBy } = rankWeeks([twoGaps, oneGap, noGap], pref);
    assert.equal(rankedBy, 'gaps');
    assert.deepEqual(options.map((o) => o.gaps), [0, 1, 2]);
    assert.ok(options.every((o) => o.score === 0 && o.totalCount === 0 && o.satisfied.length === 0));
  }
});

test('never more than 3 options', () => {
  const { weeks } = findValidWeeks([A(), B()]);
  assert.equal(weeks.length, 4);
  assert.equal(rankWeeks(weeks, null).options.length, 3);
});

test('fewer than 3 weeks: returns what exists', () => {
  const { weeks } = findValidWeeks([A()]);
  assert.equal(rankWeeks(weeks, { desiredDaysOff: ['Thursday'] }).options.length, 2);
  assert.deepEqual(rankWeeks([], { desiredDaysOff: ['Thursday'] }).options, []);
});

test('time ranges: avoided and preferred, with plain-English text', () => {
  const early = weekOf(['lecture', 1, [at('Sunday', 1)]]); // 08:15-09:45
  const late = weekOf(['lecture', 2, [at('Sunday', 2)]]); // 10:00-11:30
  const pref = {
    avoidedTimeRanges: [{ day: 'Any', start: '08:15', end: '10:00' }],
    preferredTimeRanges: [{ day: 'Sunday', start: '10:00', end: '15:15' }],
  };
  const { options } = rankWeeks([early, late], pref);
  assert.equal(options[0].courses, late);
  assert.deepEqual(options[0].satisfied, ['No classes before 10:00', 'Classes between 10:00 and 15:15 on Sunday']);
  assert.equal(options[0].metCount, 2);
  assert.deepEqual(options[1].missed, ['No classes before 10:00', 'Classes between 10:00 and 15:15 on Sunday']);
});

test('preferred and avoided days', () => {
  const sunday = weekOf(['lecture', 1, [at('Sunday', 1)]]);
  const saturday = weekOf(['lecture', 1, [at('Saturday', 1)]]);
  const { options } = rankWeeks([saturday, sunday], { preferredDays: ['Sunday'], avoidedDays: ['Saturday'] });
  assert.equal(options[0].courses, sunday);
  assert.deepEqual(options[0].satisfied, ['No classes on Saturday', 'Classes on Sunday']);
  assert.deepEqual(options[1].missed, ['No classes on Saturday', 'Classes on Sunday']);
});
