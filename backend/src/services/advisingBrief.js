import { AcademicRecord, Course, CourseOffering, ExtraHoursRequest, ExitExamRequest, GraduationPlan, MandatoryRemovalRequest, SlotChangeRequest, StudentSchedule } from '../models/index.js';
import { SETTLEMENT_STATUSES } from '../models/ExtraHoursRequest.js';
import { limitsFor } from '../controllers/m08-extra-hours.controller.js'; // req 83: the one place the limits are decided
import { mandatoryCandidates } from './m09-schedule-rules.js'; // req 61: the one rule for mandatory courses
import { sessionsOverlap } from './offeringRules.js';
import { SLOT_TYPES } from '../constants/enums.js';

/**
 * Module 11: the advising brief an advisor reads before a meeting. Written from the app's own rules (no AI, nothing
 * leaves the server): can the student take extra hours, what must they take, what else fits, is a removal supported,
 * what is still waiting, and what to talk about. Computed live, so it is never out of date.
 *
 *   buildBrief(student, term, { topic }) -> { summary, rows: [{ key, label, detail, tag, tone }], points: [string] }
 */

const MAX_TOTAL_DEGREE_HOURS = 157; // above this a course may be deferred (removal reason, req 64)
const FIELD = { lecture: 'lectureGroup', tutorial: 'tutorialGroup', lab: 'labGroup' };
const list = (items) => (items.length <= 1 ? items.join('') : `${items.slice(0, -1).join(', ')} and ${items.at(-1)}`);
const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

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

export async function buildBrief(student, term, { topic } = {}) {
  const s = student.student;
  const first = student.fullName.split(' ')[0];
  const forTerm = { student: student._id, $or: [{ term: term._id }, { term: null }] };

  const [limits, schedule, offerings, records, mandatory, removals, slotChanges, extraHours, exitExams, plan] = await Promise.all([
    limitsFor(student, term),
    StudentSchedule.findOne({ student: student._id, term: term._id, kind: 'advising' }).populate('entries.course', 'code creditHours').lean(),
    CourseOffering.find({ term: term._id, isPublished: true }).populate('course', 'code creditHours prerequisites recommendedFor').lean(),
    AcademicRecord.find({ student: student._id }).select('courseCode status').lean(),
    mandatoryCandidates(student._id),
    MandatoryRemovalRequest.find({ student: student._id, term: term._id }).select('courseCode status').lean(),
    SlotChangeRequest.countDocuments({ student: student._id, status: 'pending' }),
    ExtraHoursRequest.find(forTerm).select('reference status settlementStatus').lean(),
    ExitExamRequest.countDocuments({ student: student._id, status: 'Pending' }),
    GraduationPlan.findOne({ student: student._id }).sort({ updatedAt: -1 }).select('status').lean(),
  ]);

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
  const musts = mandatory.map((m) => m.courseCode).filter((code) => !removed.has(code));
  const excused = mandatory.map((m) => m.courseCode).filter((code) => removed.has(code)); // failed, but the removal is approved
  const missing = musts.filter((code) => !inDraft.has(code));
  const offeredMissing = missing.filter((code) => byCode.has(code));
  const notOffered = missing.filter((code) => !byCode.has(code));

  // ---- what else fits: offered, never passed, prerequisites passed, on the student's semester plan, no clash
  const passed = new Set(records.filter((r) => r.status === 'passed').map((r) => r.courseCode));
  const semesterOf = (course) => course.recommendedFor?.find((r) => r.major === s.major && r.semester <= s.currentSemester)?.semester ?? null;
  const busy = draftSessions(schedule, byCourse);
  const mustHours = offeredMissing.reduce((n, code) => n + (byCode.get(code).course.creditHours ?? 0), 0);
  let room = Math.max(0, free - mustHours);
  const recommended = [];
  const candidates = offerings
    .filter((o) => o.course && !passed.has(o.course.code) && !inDraft.has(o.course.code) && !musts.includes(o.course.code) && !removed.has(o.course.code))
    .filter((o) => semesterOf(o.course) !== null && (o.course.prerequisites ?? []).every((p) => passed.has(p)))
    .sort((a, b) => semesterOf(b.course) - semesterOf(a.course) || a.course.code.localeCompare(b.course.code));
  for (const o of candidates) {
    if (recommended.length === 3) break;
    const hours = o.course.creditHours ?? 0;
    if (hours > room || !placeable(o, busy)) continue;
    recommended.push({ code: o.course.code, hours });
    room -= hours;
  }

  // ---- extra hours
  const pendingExtra = extraHours.find((r) => r.status === 'pending');
  const unpaid = extraHours.filter((r) => r.status === 'approved' && r.settlementStatus === SETTLEMENT_STATUSES.AWAITING_CHOICE);
  let extra;
  if (limits.onProbation) extra = { tag: 'Not allowed', tone: 'danger', detail: 'On probation, so no extra hours' };
  else if (pendingExtra) extra = { tag: 'Already requested', tone: 'warning', detail: `${pendingExtra.reference} is waiting for the Coordinator` };
  else if (free > 0) extra = { tag: 'Not needed', tone: 'neutral', detail: `${free} h still free in the allowance` };
  else if (limits.available > 0) extra = { tag: `Yes, up to ${limits.available} h`, tone: 'success', detail: limits.graduatingWithinYear ? 'Graduating within one year' : 'Allowance is full' };
  else extra = { tag: 'No room left', tone: 'warning', detail: 'The extra-hours limit is used up' };

  // ---- removal: only what the records can show
  const pendingRemovals = removals.filter((r) => r.status === 'Pending').map((r) => r.courseCode);
  const over157 = (s.completedHours ?? 0) + draftHours + mustHours > MAX_TOTAL_DEGREE_HOURS;
  const removal = pendingRemovals.length
    ? { tag: 'Pending', tone: 'warning', detail: `${list(pendingRemovals)} is waiting for the Coordinator` }
    : over157 && missing.length
      ? { tag: 'Can defer', tone: 'success', detail: `Taking everything passes ${MAX_TOTAL_DEGREE_HOURS} degree hours` }
      : excused.length
        ? { tag: 'Approved', tone: 'success', detail: `${list(excused)} was removed from the mandatory courses` }
        : { tag: 'None found', tone: 'neutral', detail: musts.length ? 'The records show no removal reason' : 'No mandatory course to remove' };

  // ---- waiting items
  const waiting = [
    slotChanges && plural(slotChanges, 'slot change'),
    pendingExtra && 'an extra-hours request',
    pendingRemovals.length && plural(pendingRemovals.length, 'removal request'),
    unpaid.length && `${list(unpaid.map((r) => r.reference))} to be paid`,
    exitExams && 'an exit-exam request',
    plan?.status === 'Submitted' && 'a submitted graduation plan',
  ].filter(Boolean);

  const rows = [
    { key: 'extra', label: 'Extra hours', detail: extra.detail, tag: extra.tag, tone: extra.tone },
    {
      key: 'must',
      label: 'Must take',
      detail: musts.length
        ? `${list(musts)}${notOffered.length ? ` · ${list(notOffered)} not offered now` : ''}`
        : excused.length
          ? `${list(excused)}: removal approved, so nothing is required`
          : 'No failed or unattended course',
      tag: !musts.length ? 'Nothing' : offeredMissing.length ? 'Add to draft' : notOffered.length ? 'Plan for later' : 'In draft',
      tone: !musts.length || (!offeredMissing.length && !notOffered.length) ? 'success' : 'warning',
    },
    {
      key: 'free',
      label: 'Free hours',
      detail: recommended.length ? `Room for ${list(recommended.map((r) => r.code))}` : free ? 'No other course found that fits without a clash' : 'The allowance is full',
      tag: `${free} of ${allowance} h`,
      tone: free ? 'success' : 'neutral',
    },
    { key: 'removal', label: 'Removal', detail: removal.detail, tag: removal.tag, tone: removal.tone },
    { key: 'waiting', label: 'Waiting', detail: waiting.length ? list(waiting) : 'No open requests', tag: waiting.length ? 'Open' : 'Clear', tone: waiting.length ? 'warning' : 'success' },
  ];

  // ---- talking points, the student's topic first
  const points = [];
  if (!schedule) points.push('No draft yet: agree the courses, then start it.');
  if (processed) points.push('The schedule is already processed. Reopen it only if something must change.');
  if (offeredMissing.length) points.push(`Add ${list(offeredMissing)} first: failed or unattended courses come before anything else.`);
  if (notOffered.length) points.push(`${list(notOffered)} ${notOffered.length === 1 ? 'is' : 'are'} not offered this term: plan ${notOffered.length === 1 ? 'it' : 'them'} for a later one.`);
  if (recommended.length) points.push(`Room for ${list(recommended.map((r) => `${r.code} (${r.hours} h)`))} with no clash: check the load feels right.`);
  const nothingFits = free > 0 && !recommended.length && !offeredMissing.length && schedule && !processed;
  if (nothingFits) points.push(`${free} hours are still free, but nothing on the semester plan fits without a clash: look at electives together.`);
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
    : recommended.length && !processed
      ? `${list(recommended.map((r) => r.code))} can fill the free hours.`
      : nothingFits
        ? `${free} hours are still free.`
        : waiting.length
          ? 'Go through the open requests.'
        : 'Nothing urgent is outstanding.';

  return { summary: `${first} is ${standing} and ${load}. ${next}`, rows, points };
}
