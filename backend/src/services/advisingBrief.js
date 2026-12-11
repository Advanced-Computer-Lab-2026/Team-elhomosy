import { Course, CourseOffering, ExtraHoursRequest, ExitExamRequest, GraduationPlan, MandatoryRemovalRequest, SlotChangeRequest, StudentSchedule } from '../models/index.js';
import { SETTLEMENT_STATUSES } from '../models/ExtraHoursRequest.js';
import { limitsFor } from '../controllers/m08-extra-hours.controller.js'; // req 83: the one place the limits are decided
// Module 10: the transcript's sections and grade points, the remaining curriculum and the removal-reason check (req 64)
import { SECTIONS, loadAttempts, loadRemaining, gradePoints, removalReasonProblem } from '../controllers/m10-academic.controller.js';
import { mandatoryCandidates } from './m09-schedule-rules.js'; // req 61: the one rule for mandatory courses
import { sessionsOverlap } from './offeringRules.js';
import { SLOT_TYPES, RESULT_SEASONS } from '../constants/enums.js';
import { loadLevel, REMOVAL_REASONS } from './meetingPlan.js';

/**
 * Module 11: the advising brief an advisor reads before a meeting. Written from the app's own rules (no AI, nothing
 * leaves the server). Computed live, so it is never out of date.
 *
 *   buildBrief(student, term, { topic }) -> { summary, academic, rows: [{ key, label, detail, tag, tone, why }], points,
 *                                            highlights: [{ key, tone, icon, title, detail }], facts }
 * facts: the raw numbers and courses behind it (the meeting's planning page builds its timeline from them).
 *
 * why: [{ text, to?, linkLabel? }] the records behind a line, each with the page that shows them.
 */

const FIELD = { lecture: 'lectureGroup', tutorial: 'tutorialGroup', lab: 'labGroup' };
const PAIR_SUBJECTS = /^(CSEN|CSIS|MATH|PHYS)/; // req 64: restricted pairs are among CS, Math and Physics courses
const TREND_STEP = 0.15; // a smaller change between two terms is "steady"
const WEAK_POINTS = 3.3; // C- or lower counts as a weak pass (GUC scale: higher is worse)
const [WINTER, SPRING, SUMMER] = RESULT_SEASONS;
const list = (items) => (items.length <= 1 ? items.join('') : `${items.slice(0, -1).join(', ')} and ${items.at(-1)}`);
const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
const round = (n) => Math.round(n * 100) / 100;

// ---------------------------------------------------------------- academic picture

/** The current GPA and its trend, and the degree hours. */
async function academicPicture(student, attempts) {
  const s = student.student;
  const finished = attempts.filter((a) => a.status !== 'in_progress');
  const sections = new Map();
  for (const a of finished) {
    const key = `${a.academicYear}|${a.sectionKey}`;
    if (!sections.has(key)) sections.set(key, []);
    sections.get(key).push(a);
  }
  const order = (key) => {
    const [year, section] = key.split('|');
    return Number(year.slice(0, 4)) * 10 + SECTIONS.findIndex((x) => x.key === section);
  };
  const terms = [...sections.entries()]
    .sort((a, b) => order(a[0]) - order(b[0]))
    .map(([key, rows]) => {
      const [year, section] = key.split('|');
      const hours = rows.reduce((n, a) => n + a.creditHours, 0);
      return {
        label: `${SECTIONS.find((x) => x.key === section)?.label ?? section} ${year}`,
        regular: [WINTER, SPRING, SUMMER].includes(rows[0].season),
        gpa: hours ? round(rows.reduce((n, a) => n + gradePoints(a) * a.creditHours, 0) / hours) : null,
      };
    });

  // the trend compares whole terms, not the small makeup sections; GUC's scale is reversed (lower is better)
  const regular = terms.filter((t) => t.regular && t.gpa != null);
  const [before, last] = regular.length > 1 ? regular.slice(-2) : [null, regular.at(-1) ?? null];
  const change = before && last ? round(last.gpa - before.gpa) : 0;
  const trend = !before ? null : change <= -TREND_STEP ? 'better' : change >= TREND_STEP ? 'worse' : 'steady';

  const remaining = await loadRemaining(student, attempts);
  const remainingHours = remaining.items.reduce((n, i) => n + (i.creditHours ?? 0), 0);
  const completedHours = s.completedHours ?? 0;
  const inProgressHours = attempts.filter((a) => a.status === 'in_progress').reduce((n, a) => n + a.creditHours, 0);

  return {
    gpa: s.gpa ?? null,
    trend,
    completedHours,
    inProgressHours,
    remainingHours: remaining.declared ? remainingHours : null,
    percent: remaining.declared && completedHours + remainingHours ? Math.round((completedHours / (completedHours + inProgressHours + remainingHours)) * 100) : null,
    lastTerm: last ? { label: last.label } : null,
  };
}

// ---------------------------------------------------------------- courses built on a weak pass

/**
 * The courses of this term that rest on a prerequisite the student passed weakly (C- or lower) or only after failing it.
 * Returns [{ course, prerequisite, why: "passed with D+" }]: a sign to keep the load light.
 */
function weakFoundations(courses, attempts) {
  const weak = new Map();
  for (const a of attempts.filter((x) => x.status === 'passed')) {
    const earlier = attempts.filter((x) => x.courseCode === a.courseCode && (x.status === 'failed' || x.status === 'unattended')).length;
    if (gradePoints(a) >= WEAK_POINTS || earlier > 0) weak.set(a.courseCode, earlier > 0 ? `passed with ${a.grade} after failing it` : `passed with ${a.grade}`);
  }
  return courses.flatMap(({ code, prerequisites }) => (prerequisites ?? []).filter((p) => weak.has(p)).map((p) => ({ course: code, prerequisite: p, why: weak.get(p) })));
}

// ---------------------------------------------------------------- course suggestions

/** True when every component the offering has can be placed in a group with a free seat that does not clash with `busy`. */
function placeable(offering, busy) {
  const taken = [...busy];
  return SLOT_TYPES.every((type) => {
    const groups = offering.groups.filter((g) => g.type === type);
    if (groups.length === 0) return true;
    const fit = groups.find((g) => g.assignedCount < g.maxCapacity && !(g.sessions ?? []).some((s) => taken.some((t) => sessionsOverlap(s, t))));
    if (!fit) return false;
    taken.push(...(fit.sessions ?? []));
    return true;
  });
}

/** The sessions of the groups already chosen in the draft. */
function draftSessions(schedule, offeringsByCourse) {
  return (schedule?.entries ?? []).flatMap((entry) => {
    const offering = offeringsByCourse.get(String(entry.course?._id));
    if (!offering) return [];
    return SLOT_TYPES.flatMap((type) => offering.groups.find((g) => String(g._id) === String(entry[FIELD[type]]))?.sessions ?? []);
  });
}

/** code -> every later course of the major that needs it, directly or through another course (not yet passed). */
function unlockMap(curriculum, passed) {
  const direct = new Map();
  for (const c of curriculum) {
    if (passed.has(c.code)) continue;
    for (const p of c.prerequisites ?? []) direct.set(p, [...(direct.get(p) ?? []), c.code]);
  }
  return (code) => {
    const found = new Set();
    const queue = [...(direct.get(code) ?? [])];
    while (queue.length) {
      const next = queue.shift();
      if (found.has(next)) continue;
      found.add(next);
      queue.push(...(direct.get(next) ?? []));
    }
    return [...found];
  };
}

/**
 * Courses worth adding, best first: published, not passed, prerequisites passed, on the major's plan at or below the
 * student's semester (electives open the same way, from their semester). Ranked: core before elective, then the ones
 * that unlock the most later courses, then the oldest still open. Kept only while they fit the hours and the week.
 */
function suggestCourses({ offerings, curriculum, passed, excluded, major, semester, room, busy }) {
  const unlocks = unlockMap(curriculum, passed);
  const planned = (course) => course.recommendedFor?.find((r) => r.major === major && r.semester <= semester)?.semester ?? null;
  const ranked = offerings
    .filter((o) => o.course && !passed.has(o.course.code) && !excluded.has(o.course.code))
    .filter((o) => planned(o.course) !== null && (o.course.prerequisites ?? []).every((p) => passed.has(p)))
    .map((o) => ({ offering: o, code: o.course.code, hours: o.course.creditHours ?? 0, from: planned(o.course), elective: o.course.courseType === 'elective', unlocks: unlocks(o.course.code) }))
    .sort((a, b) => Number(a.elective) - Number(b.elective) || b.unlocks.length - a.unlocks.length || a.from - b.from || a.code.localeCompare(b.code));

  const picked = [];
  const skipped = [];
  const week = [...busy];
  let left = room;
  for (const c of ranked) {
    if (picked.length === 4) break;
    if (c.hours > left) continue;
    if (!placeable(c.offering, week)) {
      skipped.push(c.code);
      continue;
    }
    const reasons = [
      c.elective ? 'elective' : c.from < semester ? `still open from semester ${c.from}` : `on the semester ${semester} plan`,
      c.unlocks.length ? `unlocks ${plural(c.unlocks.length, 'later course')} (${c.unlocks.slice(0, 3).join(', ')}${c.unlocks.length > 3 ? '…' : ''})` : null,
    ].filter(Boolean);
    picked.push({ courseId: c.offering.course._id, code: c.code, name: c.offering.course.name, hours: c.hours, unlocks: c.unlocks, reason: reasons.join('; ') });
    left -= c.hours;
  }
  return { picked, skipped: skipped.slice(0, 3) };
}

// ---------------------------------------------------------------- the brief

export async function buildBrief(student, term, { topic } = {}) {
  const s = student.student;
  const first = student.fullName.split(' ')[0];
  const forTerm = { student: student._id, $or: [{ term: term._id }, { term: null }] };
  const draftPage = `/advising-scheduling/${student._id}/courses`;
  const theirs = `?search=${encodeURIComponent(student.fullName)}`; // request pages open showing only this student

  const [limits, schedule, offerings, attempts, mandatory, removals, slotChanges, extraHours, exitExams, plan, curriculum] = await Promise.all([
    limitsFor(student, term),
    StudentSchedule.findOne({ student: student._id, term: term._id, kind: 'advising' }).populate('entries.course', 'code name creditHours prerequisites').lean(),
    CourseOffering.find({ term: term._id, isPublished: true }).populate('course', 'code name creditHours prerequisites recommendedFor courseType').lean(),
    loadAttempts(student._id),
    mandatoryCandidates(student._id),
    MandatoryRemovalRequest.find({ student: student._id, term: term._id }).select('courseCode status reviewedAt createdAt').sort({ createdAt: 1 }).lean(),
    SlotChangeRequest.countDocuments({ student: student._id, status: 'pending' }),
    ExtraHoursRequest.find(forTerm).select('reference status settlementStatus').lean(),
    ExitExamRequest.countDocuments({ student: student._id, status: 'Pending' }),
    GraduationPlan.findOne({ student: student._id }).sort({ updatedAt: -1 }).select('status').lean(),
    Course.find({ 'recommendedFor.major': s.major }).select('code prerequisites').lean(),
  ]);
  const academic = await academicPicture(student, attempts);

  const byCourse = new Map(offerings.filter((o) => o.course).map((o) => [String(o.course._id), o]));
  const byCode = new Map(offerings.filter((o) => o.course).map((o) => [o.course.code, o]));
  const entries = (schedule?.entries ?? []).filter((e) => e.course);
  const inDraft = new Set(entries.map((e) => e.course.code));
  const draftHours = entries.reduce((n, e) => n + (e.course.creditHours ?? 0), 0);
  const allowance = limits.standardAllowance;
  const free = Math.max(0, allowance - draftHours);
  const processed = schedule?.status === 'processed';

  // ---- mandatory courses (an approved removal takes one off the list)
  const removed = new Set(removals.filter((r) => r.status === 'Approved').map((r) => r.courseCode));
  const musts = mandatory.filter((m) => !removed.has(m.courseCode));
  const mustCodes = musts.map((m) => m.courseCode);
  const excused = mandatory.map((m) => m.courseCode).filter((code) => removed.has(code));
  const missing = mustCodes.filter((code) => !inDraft.has(code));
  const offeredMissing = missing.filter((code) => byCode.has(code));
  const notOffered = missing.filter((code) => !byCode.has(code));

  // ---- what else fits
  const passed = new Set(attempts.filter((a) => a.status === 'passed').map((a) => a.courseCode));
  const mustHours = offeredMissing.reduce((n, code) => n + (byCode.get(code).course.creditHours ?? 0), 0);
  const { picked, skipped } = suggestCourses({
    offerings,
    curriculum,
    passed,
    excluded: new Set([...inDraft, ...mustCodes, ...removed]),
    major: s.major,
    semester: s.currentSemester,
    room: Math.max(0, free - mustHours),
    busy: draftSessions(schedule, byCourse),
  });

  // ---- courses of this term that rest on a weak pass: the ones in the draft, the mandatory ones to add, the suggestions
  const planned = [
    ...entries.map((e) => e.course),
    ...[...offeredMissing, ...picked.map((c) => c.code)].map((code) => byCode.get(code)?.course).filter(Boolean),
  ];
  const risks = weakFoundations(planned, attempts);
  const riskCourses = [...new Set(risks.map((r) => r.course))];

  // ---- extra hours
  const pendingExtra = extraHours.find((r) => r.status === 'pending');
  const unpaid = extraHours.filter((r) => r.status === 'approved' && r.settlementStatus === SETTLEMENT_STATUSES.AWAITING_CHOICE);
  let extra;
  if (limits.onProbation) extra = { tag: 'Not allowed', tone: 'danger', detail: 'On probation, so no extra hours' };
  else if (pendingExtra) extra = { tag: 'Already requested', tone: 'warning', detail: `${pendingExtra.reference} is waiting for the Coordinator` };
  else if (free > 0) extra = { tag: 'Not needed', tone: 'neutral', detail: `${free} h still free in the allowance` };
  else if (limits.available > 0) extra = { tag: `Yes, up to ${limits.available} h`, tone: 'success', detail: limits.graduatingWithinYear ? 'Graduating within one year' : 'Allowance is full' };
  else extra = { tag: 'No room left', tone: 'warning', detail: 'The extra-hours limit is used up' };

  // ---- removal: the same check the request form uses (Module 10), course by course
  const pendingRemovals = removals.filter((r) => r.status === 'Pending').map((r) => r.courseCode);
  const removalWhy = [];
  const possible = [];
  const toCheck = [];
  const pairCourses = [...new Set([...inDraft, ...offeredMissing])].filter((c) => PAIR_SUBJECTS.test(c));
  for (const m of musts) {
    const code = m.courseCode;
    if (pendingRemovals.includes(code)) {
      removalWhy.push({ text: `${code}: a removal request is waiting for the Coordinator.`, to: `/removal-requests${theirs}`, linkLabel: 'Removals' });
      continue;
    }
    const entry = { attempts: attempts.filter((a) => a.courseCode === code) };
    const makeupOk = !removalReasonProblem(student, 'wrong_designation_makeup', entry, mandatory.length);
    const over157 = !removalReasonProblem(student, 'deferral_over_157_hours', entry, mandatory.length);
    const results = entry.attempts.map((a) => `${a.makeup ? `${a.makeup} makeup` : a.season} ${a.academicYear} ${a.status}`).join(', ');
    removalWhy.push({ text: `${code}: ${results}.` });
    if (makeupOk) {
      possible.push(code);
      const which = entry.attempts.some((a) => a.makeup === 'first') ? 'second' : 'first';
      removalWhy.push({ text: `${code}: no ${which} makeup taken yet, so "wrong designation (makeup)" would pass the form's check. Confirm the makeup is still open.` });
    } else {
      removalWhy.push({ text: `${code}: no makeup left, so it is not a wrong designation.` });
    }
    if (over157) {
      if (!possible.includes(code)) possible.push(code);
      removalWhy.push({ text: `${code}: ${s.completedHours} hours completed (more than 157), so it may be deferred.` });
    }
    const partners = pairCourses.filter((c) => c !== code);
    if (PAIR_SUBJECTS.test(code) && partners.length) {
      toCheck.push(code);
      removalWhy.push({ text: `Check by hand: is ${code} a restricted pair with ${list(partners)}? The system holds no list of pairs.` });
    }
  }
  if (musts.length) removalWhy.push({ text: `Completed hours: ${s.completedHours ?? 0}. Deferral by hours needs more than 157.` });

  // every mandatory course that could still be removed, with each reason of req 64 checked the way Module 10's form does
  const reasonWhy = {
    wrong_designation_makeup: () => 'Not possible: no makeup left',
    deferral_over_157_hours: () => `Not possible: needs more than 157 completed hours (has ${s.completedHours ?? 0})`,
  };
  const removable = musts
    .filter((m) => !pendingRemovals.includes(m.courseCode))
    .map((m) => {
      const entry = { attempts: attempts.filter((a) => a.courseCode === m.courseCode) };
      const offering = byCode.get(m.courseCode);
      return {
        code: m.courseCode,
        name: offering?.course?.name ?? null,
        hours: offering?.course?.creditHours ?? null,
        line: `${m.result} in ${m.whenLabel}${inDraft.has(m.courseCode) ? ' · in the draft' : ''}`,
        reasons: REMOVAL_REASONS.map(({ key, label }) => {
          const problem = removalReasonProblem(student, key, entry, mandatory.length);
          const note = key === 'deferral_restricted_pair' ? 'The Coordinator checks the pair' : key === 'other' ? 'Explain it in the note' : null;
          return { key, label, allowed: !problem, why: problem ? reasonWhy[key]?.() ?? problem : note };
        }),
      };
    });
  for (const code of excused) removalWhy.push({ text: `${code}: removal already approved.` });

  const removal = pendingRemovals.length
    ? { tag: 'Pending', tone: 'warning', detail: `${list(pendingRemovals)} is waiting for the Coordinator` }
    : possible.length
      ? { tag: 'Possible', tone: 'success', detail: `${list(possible)} may be removed` }
      : toCheck.length
        ? { tag: 'Check pairs', tone: 'warning', detail: `${list(toCheck)}: see whether it is a restricted pair` }
        : excused.length
          ? { tag: 'Approved', tone: 'success', detail: `${list(excused)} was removed from the mandatory courses` }
          : { tag: 'None found', tone: 'neutral', detail: musts.length ? 'No removal reason applies' : 'No mandatory course to remove' };

  // ---- waiting items
  const waitingItems = [
    slotChanges && { text: plural(slotChanges, 'slot change'), to: `/slot-change-requests${theirs}`, linkLabel: 'Slot changes' },
    pendingExtra && { text: `extra-hours request ${pendingExtra.reference}`, to: `/extra-hours-requests${theirs}`, linkLabel: 'Extra hours' },
    pendingRemovals.length && { text: plural(pendingRemovals.length, 'removal request'), to: `/removal-requests${theirs}`, linkLabel: 'Removals' },
    unpaid.length && { text: `${list(unpaid.map((r) => r.reference))} to be paid by the student`, to: `/extra-hours-requests${theirs}`, linkLabel: 'Extra hours' },
    exitExams && { text: 'an exit-exam request', to: `/advising-students/${student._id}/graduation-plan`, linkLabel: 'Graduation plan' },
    plan?.status === 'Submitted' && { text: 'a submitted graduation plan', to: `/advising-students/${student._id}/graduation-plan`, linkLabel: 'Graduation plan' },
  ].filter(Boolean);

  const rows = [
    {
      key: 'extra',
      label: 'Extra hours',
      detail: extra.detail,
      tag: extra.tag,
      tone: extra.tone,
      why: [
        { text: `Standard allowance: ${allowance} h for semester ${s.currentSemester}${limits.onProbation ? ' on probation' : ''}. In the draft: ${draftHours} h.`, to: draftPage, linkLabel: 'Draft' },
        { text: `${limits.reason}.` },
        limits.alreadyRequested > 0 && { text: `${limits.alreadyRequested} extra hours already requested this term.`, to: `/extra-hours-requests${theirs}`, linkLabel: 'Extra hours' },
      ].filter(Boolean),
    },
    {
      key: 'must',
      label: 'Must take',
      detail: mustCodes.length
        ? `${list(mustCodes)}${notOffered.length ? ` · ${list(notOffered)} not offered now` : ''}`
        : excused.length
          ? `${list(excused)}: removal approved, so nothing is required`
          : 'No failed or unattended course',
      tag: !mustCodes.length ? 'Nothing' : offeredMissing.length ? 'Add to draft' : notOffered.length ? 'Plan for later' : 'In draft',
      tone: !mustCodes.length || (!offeredMissing.length && !notOffered.length) ? 'success' : 'warning',
      why: musts.length
        ? musts.map((m) => ({
            text: `${m.courseCode}: ${m.result} in ${m.whenLabel}. ${inDraft.has(m.courseCode) ? 'In the draft.' : byCode.has(m.courseCode) ? 'Offered this term, not in the draft.' : 'No published offering this term.'}`,
          }))
        : [{ text: 'A course is mandatory when it was never passed and its latest attempt is failed or unattended.' }],
    },
    {
      key: 'free',
      label: 'Free hours',
      detail: picked.length ? `Room for ${list(picked.map((r) => r.code))}` : free ? 'No other course found that fits without a clash' : 'The allowance is full',
      tag: `${free} of ${allowance} h`,
      tone: free ? 'success' : 'neutral',
      why: [
        ...picked.map((c) => ({ text: `${c.code} (${c.hours} h): ${c.reason}.`, to: draftPage, linkLabel: 'Draft' })),
        skipped.length ? { text: `Left out because every open group clashes: ${list(skipped)}.` } : null,
        { text: 'Only published courses with passed prerequisites, on the plan at or below this semester.' },
      ].filter(Boolean),
    },
    ...(risks.length
      ? [
          {
            key: 'load',
            label: 'Load',
            detail: `${list(riskCourses)} ${riskCourses.length === 1 ? 'builds' : 'build'} on a weak grade`,
            tag: 'Keep it light',
            tone: 'warning',
            why: [
              ...risks.map((r) => ({ text: `${r.course} needs ${r.prerequisite}, which was ${r.why}.` })),
              { text: 'A lighter load leaves more time for these courses and helps the GPA. Weak means C- or lower, or passed only after failing.' },
            ],
          },
        ]
      : []),
    { key: 'removal', label: 'Removal', detail: removal.detail, tag: removal.tag, tone: removal.tone, why: removalWhy.length ? removalWhy : [{ text: 'There is no mandatory course this term.' }] },
    {
      key: 'waiting',
      label: 'Waiting',
      detail: waitingItems.length ? list(waitingItems.map((w) => w.text)) : 'No open requests',
      tag: waitingItems.length ? 'Open' : 'Clear',
      tone: waitingItems.length ? 'warning' : 'success',
      why: waitingItems.length ? waitingItems : [{ text: 'No pending slot change, removal, extra hours, payment, exit exam or plan.' }],
    },
  ];

  // ---- talking points, the student's topic first
  const points = [];
  if (!schedule) points.push('No draft yet: agree the courses, then start it.');
  if (processed) points.push('The schedule is already processed. Reopen it only if something must change.');
  if (academic.trend === 'worse') points.push(`The GPA slipped in ${academic.lastTerm.label}: ask what changed.`);
  if (risks.length) {
    const basis = risks.slice(0, 3).map((r) => `${r.course} builds on ${r.prerequisite} (${r.why})`);
    points.push(`Keep the load light: ${list(basis)}. ${first} may struggle, and fewer hours leaves room to do well and improve the GPA.`);
  }
  if (offeredMissing.length) points.push(`Add ${list(offeredMissing)} first: failed or unattended courses come before anything else.`);
  if (notOffered.length) points.push(`${list(notOffered)} ${notOffered.length === 1 ? 'is' : 'are'} not offered this term: plan ${notOffered.length === 1 ? 'it' : 'them'} for a later one.`);
  if (possible.length && !pendingRemovals.length) points.push(`${list(possible)} may be removable: check whether ${first} wants to ask before adding it.`);
  if (picked.length) points.push(`Room for ${list(picked.map((r) => `${r.code} (${r.hours} h)`))} with no clash: check the load feels right.`);
  const nothingFits = free > 0 && !picked.length && !offeredMissing.length && schedule && !processed;
  if (nothingFits) points.push(`${free} hours are still free, but nothing on the semester plan fits without a clash.`);
  if (limits.onProbation) points.push(`On probation (GPA ${s.gpa?.toFixed(2)}): keep the load manageable and discuss a plan to get below 3.70.`);
  if (unpaid.length) points.push(`Remind ${first} to choose how to pay ${list(unpaid.map((r) => r.reference))}.`);
  if (slotChanges) points.push(`${plural(slotChanges, 'slot change')} to talk through before you decide.`);
  if (exitExams) points.push('An exit-exam request is waiting for the Coordinator.');
  const topicPoint =
    topic === 'extra_hours'
      ? `${first} asked about extra hours: ${extra.tag.toLowerCase()} (${extra.detail.toLowerCase()}).`
      : topic === 'graduation_plan'
        ? plan
          ? `${first} asked about the graduation plan: it is ${plan.status}.`
          : s.currentSemester === 8
            ? `${first} asked about the graduation plan: none yet, so start it together.`
            : `${first} asked about the graduation plan: it can only be made in semester 8 (now semester ${s.currentSemester}).`
        : null;
  if (topicPoint) points.unshift(topicPoint);
  if (!points.length) points.push('Nothing is outstanding: confirm the schedule matches what the student wants.');

  const standing = limits.onProbation ? 'on probation' : 'in good standing';
  const load = !schedule ? 'has no draft yet' : `has ${draftHours} of ${allowance} hours in the ${processed ? 'processed schedule' : 'draft'}`;
  const next = offeredMissing.length
    ? `Start with ${list(offeredMissing)}, which must be taken.`
    : picked.length && !processed
      ? `${list(picked.map((r) => r.code))} can fill the free hours.`
      : nothingFits
        ? `${free} hours are still free.`
        : waitingItems.length
          ? 'Go through the open requests.'
          : 'Nothing urgent is outstanding.';

  const caution = risks.length && !processed ? ` Keep the load light: ${list(riskCourses.slice(0, 3))} may be hard.` : '';

  // ---- facts for the planning page, and the four short points of the meeting page
  const weakCodes = riskCourses;
  const draftCourses = entries.map((e) => ({
    courseId: e.course._id,
    code: e.course.code,
    name: e.course.name ?? null,
    hours: e.course.creditHours ?? 0,
    mandatory: Boolean(e.isMandatory),
    weakBase: weakCodes.includes(e.course.code),
  }));
  const mustByCode = new Map(musts.map((m) => [m.courseCode, m]));
  const canAdd = [
    ...offeredMissing.map((code) => {
      const course = byCode.get(code).course;
      const m = mustByCode.get(code);
      return { courseId: course._id, code, name: course.name ?? null, hours: course.creditHours ?? 0, mandatory: true, weakBase: weakCodes.includes(code), why: `Must take: ${m.result} in ${m.whenLabel}` };
    }),
    ...picked.map((c) => ({ courseId: c.courseId, code: c.code, name: c.name ?? null, hours: c.hours, mandatory: false, weakBase: weakCodes.includes(c.code), unlocks: c.unlocks ?? [], why: c.reason.charAt(0).toUpperCase() + c.reason.slice(1) })),
  ];
  const draftLoad = loadLevel(draftHours, draftCourses.filter((c) => c.weakBase).length);
  const facts = {
    allowance,
    maxWithExtra: Math.max(limits.maxAllowed, allowance),
    extraAvailable: limits.available,
    onProbation: limits.onProbation,
    // req 83's limit in words for the meeting plan: how many hours above the allowance, and why
    extraLimit: { maxExtra: Math.max(0, limits.maxAllowed - allowance), alreadyRequested: limits.alreadyRequested, graduatingWithinYear: limits.graduatingWithinYear, reason: limits.reason },
    hasDraft: Boolean(schedule),
    draftStatus: schedule?.status ?? null,
    draftHours,
    free,
    draftCourses,
    canAdd,
    weak: risks,
    removals: removals.map((r) => ({ code: r.courseCode, status: r.status, decidedAt: r.reviewedAt ?? null, requestedAt: r.createdAt })),
    removable,
    load: draftLoad,
  };

  const firstRisk = risks[0];
  const highlights = [
    limits.onProbation
      ? { key: 'extra', tone: 'danger', icon: 'alert', title: 'No extra hours allowed.', detail: `On probation (GPA ${s.gpa?.toFixed(2)}).` }
      : free > 0 || draftHours <= allowance
        ? { key: 'extra', tone: 'success', icon: 'check', title: 'No extra hours needed.', detail: `${free} h still free in the ${allowance} h allowance.` }
        : { key: 'extra', tone: 'warning', icon: 'alert', title: `Needs ${draftHours - allowance} extra hours.`, detail: extra.detail + '.' },
    firstRisk
      ? {
          key: 'load',
          tone: 'warning',
          icon: 'alert',
          title: `${firstRisk.course} may be hard.`,
          detail: `It builds on ${firstRisk.prerequisite}, ${firstRisk.why}.${risks.length > 1 ? ` ${list(riskCourses.filter((c) => c !== firstRisk.course))} too.` : ''}`,
        }
      : { key: 'load', tone: 'success', icon: 'check', title: 'No weak foundations.', detail: 'No course this term builds on a weak grade.' },
    pendingRemovals.length
      ? { key: 'removal', tone: 'info', icon: 'outArrow', title: `${list(pendingRemovals)} removal is waiting`, detail: `for the Coordinator.${excused.length ? ` ${list(excused)} was already removed.` : ''}` }
      : removable.some((r) => r.reasons.some((x) => x.allowed && x.key !== 'other' && x.key !== 'deferral_restricted_pair'))
        ? { key: 'removal', tone: 'info', icon: 'outArrow', title: `${list(removable.filter((r) => r.reasons.some((x) => x.allowed && ['wrong_designation_makeup', 'deferral_over_157_hours'].includes(x.key))).map((r) => r.code))} may be removable.`, detail: 'Request it with a reason; the Coordinator decides.' }
        : excused.length
          ? { key: 'removal', tone: 'info', icon: 'outArrow', title: `${list(excused)} was removed.`, detail: 'The Coordinator approved the removal.' }
          : { key: 'removal', tone: 'info', icon: 'outArrow', title: 'No removal in play.', detail: musts.length ? 'No removal reason applies right now.' : 'No mandatory course this term.' },
    offeredMissing.length
      ? { key: 'add', tone: 'primary', icon: 'calendar', title: 'Must add:', detail: `${list(offeredMissing.map((c) => `${c} (${byCode.get(c).course.creditHours ?? 0} h)`))}. Failed or unattended courses come first.` }
      : picked.length
        ? { key: 'add', tone: 'primary', icon: 'calendar', title: 'Can add:', detail: `${list(picked.map((c) => `${c.code} (${c.hours} h)`))}. ${picked.length === 1 ? 'It is' : 'All are'} on the semester ${s.currentSemester} plan, with no clash.` }
        : { key: 'add', tone: 'primary', icon: 'calendar', title: 'Nothing else to add.', detail: free ? `${free} h free, but nothing on the plan fits without a clash.` : 'The allowance is full.' },
  ];

  return { summary: `${first} is ${standing} and ${load}. ${next}${caution}`, academic, rows, points, highlights, facts };
}
