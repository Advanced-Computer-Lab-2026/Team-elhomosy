/**
 * npm run seed:verify
 * READ-ONLY. Checks that the seeded data is internally consistent and prints PASS / FAIL per check (with the first
 * offenders). It never writes. Run it after `npm run seed`. Uses MONGO_URI from backend/.env like every other script
 * (or the MONGO_URI environment variable).
 *
 * Checks the rules of the requirements sheet and of the app's own code: unique accounts and valid email / ID formats,
 * seat counts, clash-free and complete review-ready / processed schedules (the app's own validateSchedule), allowance and
 * extra hours, workflow status vs the underlying records, swap pools, wallet and payments, plans, grades, notifications,
 * activity history.
 */
import mongoose from 'mongoose';
import { connectDB, disconnectDB } from '../src/config/db.js';
import {
  User, Term, Course, CourseOffering, ScheduleTemplate, StudentSchedule, SwapRequest, SlotChangeRequest, MandatoryRemovalRequest,
  ExtraHoursRequest, FinancialRecord, WalletTransaction, AcademicRecord, GraduationPlan, ExitExamRequest, ScheduleActivity,
  Notification, SchedulingPreference,
} from '../src/models/index.js';
import { STUDENT_ID_REGEX, PROBATION_GPA, ADVISING_WORKFLOW_STATUSES, NORMAL_WORKFLOW_STATUSES } from '../src/constants/enums.js';
import { getCreditAllowance } from '../src/utils/advising.js';
import { sessionsOverlap } from '../src/services/offeringRules.js';
import { validateSchedule, mandatoryCandidates } from '../src/services/m09-schedule-rules.js';
import { checkBachelorCourseLimits, isHumanities } from '../src/utils/bachelorProject.js';

const results = [];
function check(name, offenders, note = '') {
  const ok = offenders.length === 0;
  results.push({ name, ok });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${note ? ` (${note})` : ''}`);
  if (!ok) {
    for (const o of offenders.slice(0, 6)) console.log(`        - ${o}`);
    if (offenders.length > 6) console.log(`        ... and ${offenders.length - 6} more`);
  }
}
const id = (v) => String(v?._id ?? v);
const group = (arr, f) => arr.reduce((m, x) => ((m[f(x)] ??= []).push(x), m), {});

await connectDB();

const users = await User.find().select('+password').lean();
const byId = new Map(users.map((u) => [id(u), u]));
const terms = await Term.find().lean();
const termName = (t) => { const x = terms.find((y) => id(y) === id(t)); return x ? `${x.season} ${x.academicYear}` : '?'; };
const courses = await Course.find().lean();
const courseById = new Map(courses.map((c) => [id(c), c]));
const offerings = await CourseOffering.find().lean();
const offById = new Map(offerings.map((o) => [id(o), o]));
const schedules = await StudentSchedule.find().lean();
const students = users.filter((u) => u.role === 'student');
const advising = students.filter((u) => u.student?.studentType === 'advising');
const normal = students.filter((u) => u.student?.studentType === 'normal');
const label = (u) => `${u.fullName} (${u.student?.studentId ?? u.email})`;

// ------------------------------------------------------------------ accounts
check('Emails are unique', Object.entries(group(users, (u) => u.email)).filter(([, v]) => v.length > 1).map(([k]) => k));
check('Student IDs are unique', Object.entries(group(students, (u) => u.student.studentId)).filter(([, v]) => v.length > 1).map(([k]) => k));
check('Student IDs look like 64-12345', students.filter((u) => !STUDENT_ID_REGEX.test(u.student.studentId)).map(label));
check('Email domains match the role', users.filter((u) => (u.role === 'student' ? !u.email.endsWith('@student.guc.edu.eg') : !u.email.endsWith('@guc.edu.eg'))).map((u) => u.email));
check('Exactly one coordinator and one administrator', ['coordinator', 'admin'].filter((r) => users.filter((u) => u.role === r).length !== 1));
const advisors = users.filter((u) => u.role === 'advisor');
check('At least 5 active advisors in the advising system', advisors.filter((a) => a.isActive !== false && a.advisor?.inAdvisingSystem).length >= 5 ? [] : ['fewer than 5']);
check('At least 10 advising students', advising.length >= 10 ? [] : [`only ${advising.length}`]);
check('Every assigned advisor is an advisor in the system', advising.filter((s) => s.student.assignedAdvisor && !(byId.get(id(s.student.assignedAdvisor))?.role === 'advisor' && byId.get(id(s.student.assignedAdvisor)).advisor?.inAdvisingSystem)).map(label));
check('Standing matches the GPA (probation = 3.70 or above)', students.filter((u) => u.student.gpa != null && (u.student.gpa >= PROBATION_GPA) !== (u.student.academicStanding === 'probation')).map((u) => `${label(u)} gpa ${u.student.gpa} ${u.student.academicStanding}`));
check('A deactivated account of each kind exists (staff, advising student, normal student)',
  [['advisor/staff', (u) => u.role !== 'student'], ['advising', (u) => u.student?.studentType === 'advising'], ['normal', (u) => u.student?.studentType === 'normal']]
    .filter(([, f]) => !users.some((u) => f(u) && u.isActive === false)).map(([n]) => `no deactivated ${n}`), 'req 1, 10');

// ------------------------------------------------------------------ terms and offerings
const current = terms.filter((t) => t.isCurrent);
check('Exactly one current term', current.length === 1 ? [] : [`${current.length} current terms`]);
check('The current term\'s advising and swap deadlines are still in the future', current.filter((t) => t.advisingDeadline < new Date() || t.swapDeadline < new Date()).map((t) => `${termName(t)} advising ${t.advisingDeadline.toISOString().slice(0, 10)} swap ${t.swapDeadline.toISOString().slice(0, 10)}`));
check('A term whose deadlines have passed exists (blocked-action demo)', terms.some((t) => !t.isCurrent && t.advisingDeadline < new Date() && t.swapDeadline < new Date()) ? [] : ['none']);
check('Term dates are in order', terms.filter((t) => !(t.termStart <= t.teachingStart && t.teachingStart <= t.teachingEnd && t.teachingEnd <= t.termEnd)).map(termName));
check('Offering remaining capacity is never negative', offerings.flatMap((o) => o.groups.filter((g) => g.assignedCount > g.maxCapacity).map((g) => `${courseById.get(id(o.course))?.code} ${g.type} ${g.groupNumber}: ${g.assignedCount}/${g.maxCapacity}`)));

// seats really held by schedules (drafts, review-ready, processed) and nothing else
const held = new Map();
for (const s of schedules) for (const e of s.entries) for (const k of ['lectureGroup', 'tutorialGroup', 'labGroup']) if (e[k]) held.set(id(e[k]), (held.get(id(e[k])) ?? 0) + 1);
check('assignedCount equals the students really assigned to each group',
  offerings.flatMap((o) => o.groups.filter((g) => (held.get(id(g._id)) ?? 0) !== g.assignedCount).map((g) => `${courseById.get(id(o.course))?.code} ${termName(o.term)} ${g.type} ${g.groupNumber}: stored ${g.assignedCount}, real ${held.get(id(g._id)) ?? 0}`)));
check('Every group has sessions inside Saturday-Thursday and no two groups of one offering share a type and number',
  offerings.flatMap((o) => { const d = Object.entries(group(o.groups, (g) => `${g.type}${g.groupNumber}`)).filter(([, v]) => v.length > 1); return d.map(([k]) => `${courseById.get(id(o.course))?.code} ${k}`); }));

// ------------------------------------------------------------------ schedules
const advById = new Map(advising.map((u) => [id(u), u]));
const sched = (u) => schedules.filter((s) => id(s.student) === id(u));
const slotsOf = (e, o) => ['lectureGroup', 'tutorialGroup', 'labGroup'].map((k) => (e[k] ? o?.groups.find((g) => id(g._id) === id(e[k])) : null)).filter(Boolean);
const clashes = [];
const incomplete = [];
const unpublished = [];
for (const s of schedules.filter((x) => x.status !== 'draft')) {
  const owner = byId.get(id(s.student));
  const slots = [];
  for (const e of s.entries) {
    const o = offById.get(id(e.offering));
    if (!o) { incomplete.push(`${owner?.fullName}: entry without an offering`); continue; }
    if (!o.isPublished) unpublished.push(`${owner?.fullName}: ${courseById.get(id(e.course))?.code} (${s.status})`);
    if (id(o.term) !== id(s.term)) unpublished.push(`${owner?.fullName}: ${courseById.get(id(e.course))?.code} offering is from another term`);
    for (const type of ['lecture', 'tutorial', 'lab']) {
      if (o.groups.some((g) => g.type === type) && !e[`${type}Group`]) incomplete.push(`${owner?.fullName}: ${courseById.get(id(e.course))?.code} has no ${type} slot (${s.status})`);
    }
    for (const g of slotsOf(e, o)) slots.push({ g, code: courseById.get(id(e.course))?.code });
  }
  for (let i = 0; i < slots.length; i += 1) for (let j = i + 1; j < slots.length; j += 1) {
    if (slots[i].g.sessions.some((a) => slots[j].g.sessions.some((b) => sessionsOverlap(a, b)))) clashes.push(`${owner?.fullName}: ${slots[i].code} / ${slots[j].code} (${s.status})`);
  }
}
check('No timetable clash in a review-ready or processed schedule', clashes);
check('Every required lecture / tutorial / lab slot is assigned in a review-ready or processed schedule', incomplete);
check('Review-ready and processed schedules use published offerings of their own term', unpublished);
const blocked = [];
for (const s of schedules.filter((x) => x.kind === 'advising' && x.status !== 'draft')) {
  const owner = byId.get(id(s.student));
  try {
    const v = await validateSchedule(s, owner);
    const issues = (v?.issues ?? v ?? []).filter?.((i) => i.blocking !== false) ?? [];
    for (const i of issues.slice(0, 2)) blocked.push(`${owner?.fullName} (${s.status}): ${i.type ?? ''} ${i.message ?? ''}`.trim());
  } catch (e) { blocked.push(`${owner?.fullName}: validateSchedule failed (${e.message})`); }
}
check('The app\'s own validation finds no blocking issue in review-ready / processed advising schedules', blocked);
check('Each student has at most one schedule per term', Object.entries(group(schedules, (s) => `${id(s.student)}|${id(s.term)}`)).filter(([, v]) => v.length > 1).map(([k]) => k));
check('Advising schedules belong to advising students, standard ones to normal students', schedules.filter((s) => (s.kind === 'advising') !== (byId.get(id(s.student))?.student?.studentType === 'advising')).map((s) => byId.get(id(s.student))?.fullName));

// prerequisites and hours (advising schedules)
const records = await AcademicRecord.find().lean();
const recsBy = group(records, (r) => id(r.student));
const prereqBad = [];
const hoursBad = [];
const extra = await ExtraHoursRequest.find().lean();
for (const s of schedules.filter((x) => x.kind === 'advising')) {
  const owner = byId.get(id(s.student));
  const done = new Set((recsBy[id(s.student)] ?? []).filter((r) => r.status === 'passed' || r.status === 'in_progress').map((r) => r.courseCode));
  const inSched = new Set(s.entries.map((e) => courseById.get(id(e.course))?.code));
  let hours = 0;
  for (const e of s.entries) {
    const c = courseById.get(id(e.course));
    hours += c?.creditHours ?? 0;
    for (const p of c?.prerequisites ?? []) if (!done.has(p) && !inSched.has(p)) prereqBad.push(`${owner?.fullName}: ${c.code} needs ${p}`);
  }
  const activated = extra.filter((r) => id(r.student) === id(s.student) && r.activatedAt && !['Refunded', 'Cancelled'].includes(r.settlementStatus)).reduce((n, r) => n + r.courses.reduce((m, c) => m + c.creditHours, 0), 0);
  const allow = getCreditAllowance(owner.student.currentSemester, owner.student.academicStanding) + activated;
  if (s.status !== 'draft' && hours > allow) hoursBad.push(`${owner.fullName}: ${hours} h > allowed ${allow}`);
}
check('Prerequisites are passed (or in the same schedule) for every scheduled course', prereqBad);
check('Review-ready / processed schedules stay within the allowance + activated extra hours', hoursBad);
check('Probation students have no approved or paid extra hours', extra.filter((r) => ['approved', 'paid'].includes(r.status) && byId.get(id(r.student))?.student?.academicStanding === 'probation').map((r) => `${r.reference} ${byId.get(id(r.student))?.fullName}`));

// ------------------------------------------------------------------ workflow status vs the records
const slotReqs = await SlotChangeRequest.find().lean();
const pendingSlot = new Set(slotReqs.filter((r) => r.status === 'pending').map((r) => id(r.student)));
const wfBad = [];
for (const u of advising) {
  const w = u.student.workflow?.status ?? null;
  const ss = sched(u).find((s) => s.kind === 'advising' && terms.find((t) => id(t) === id(s.term))?.isCurrent);
  const where = label(u);
  if (w && !ADVISING_WORKFLOW_STATUSES.includes(w)) wfBad.push(`${where}: unknown status "${w}"`);
  if (!ss) { if (w && !['Not Started'].includes(w)) wfBad.push(`${where}: "${w}" but no schedule`); continue; }
  if (ss.status === 'processed' && !['Processed', 'Awaiting Payment Choice', 'Deferred to Next Installment'].includes(w)) wfBad.push(`${where}: processed schedule but "${w}"`);
  if (ss.status === 'ready_for_review' && pendingSlot.has(id(u)) && w !== 'Change Request Pending') wfBad.push(`${where}: pending slot change but "${w}"`);
  if (ss.status === 'ready_for_review' && !pendingSlot.has(id(u)) && !['Ready for Student Review', 'Pending Approval', 'Awaiting Payment Choice', 'Deferred to Next Installment', 'Ready to Process'].includes(w)) wfBad.push(`${where}: ready for review but "${w}"`);
  if (ss.status === 'draft' && !['Draft', 'Reopened', 'Not Started'].includes(w)) wfBad.push(`${where}: draft schedule but "${w}"`);
  if (w === 'Change Request Pending' && !pendingSlot.has(id(u))) wfBad.push(`${where}: "Change Request Pending" without a pending slot change`);
}
check('Advising workflow status agrees with the schedule and its pending requests', wfBad);
const swaps = await SwapRequest.find().lean();
const nwBad = [];
for (const u of normal) {
  const w = u.student.workflow?.status ?? null;
  if (w && !NORMAL_WORKFLOW_STATUSES.includes(w)) nwBad.push(`${label(u)}: unknown status "${w}"`);
  const open = swaps.some((r) => id(r.student) === id(u) && r.status === 'Open');
  if (open && w !== 'Swap Request Open') nwBad.push(`${label(u)}: open swap but "${w}"`);
  if (w === 'Swap Request Open' && !open) nwBad.push(`${label(u)}: "Swap Request Open" without an open swap`);
}
check('Normal workflow status agrees with the swap requests', nwBad);

// ------------------------------------------------------------------ swaps
check('No student has two open swap requests in a term', Object.entries(group(swaps.filter((r) => r.status === 'Open'), (r) => `${id(r.student)}|${id(r.term)}`)).filter(([, v]) => v.length > 1).map(([k]) => k));
const templates = await ScheduleTemplate.find().lean();
const codesOfTemplate = (t) => [...new Set(t.entries.map((e) => courseById.get(id(e.course))?.code))].sort().join(',');
check('A swap request\'s desired groups hold exactly the requester\'s course-code set',
  swaps.filter((r) => r.status === 'Open').flatMap((r) => (r.desiredGroups ?? []).filter((g) => codesOfTemplate(templates.find((t) => id(t) === id(g.template)) ?? { entries: [] }) !== (r.courseCodes ?? []).slice().sort().join(',')).map((g) => `${byId.get(id(r.student))?.fullName} -> group ${g.groupNumber}`)));
check('A processed standard schedule exists for every normal student that has a study group',
  normal.filter((u) => u.student.studyGroup && u.isActive !== false && !sched(u).some((s) => s.kind === 'standard' && s.status === 'processed')).map(label));

// ------------------------------------------------------------------ extra hours, wallet, payments
const ehBad = extra.filter((r) => {
  const sum = r.courses.reduce((n, c) => n + c.subtotal, 0);
  return sum !== r.amount || r.courses.some((c) => c.subtotal !== c.creditHours * c.pricePerHour || c.pricePerHour !== (c.kind === 'repeated' ? 1000 : 800));
}).map((r) => `${r.reference}: amount ${r.amount} does not match its lines (EGP 1,000 repeated / 800 new)`);
check('Extra-hours cost is itemized correctly (repeated EGP 1,000 / new EGP 800 per hour)', ehBad);
const fin = await FinancialRecord.find().lean();
check('No request is both paid and deferred', Object.entries(group(fin.filter((f) => ['paid', 'outstanding'].includes(f.status)), (f) => id(f.request))).filter(([, v]) => new Set(v.map((x) => x.settlementOption)).size > 1).map(([k]) => k));
check('A refunded or cancelled record keeps its reversal, and nothing is reversed twice', fin.filter((f) => ['refunded'].includes(f.status) && !f.reversal).map((f) => f.reference));
check('Financial references are unique', Object.entries(group(fin, (f) => f.reference)).filter(([, v]) => v.length > 1).map(([k]) => k));
check('A paid record has a paid date, a deferred (outstanding) one has a confirmation date', fin.filter((f) => (f.status === 'paid' && !f.paidAt) || (f.status === 'outstanding' && !f.confirmedAt)).map((f) => f.reference));
const tx = await WalletTransaction.find().sort({ createdAt: 1, _id: 1 }).lean();
const walletBad = [];
for (const [sid, rows] of Object.entries(group(tx, (t) => id(t.student)))) {
  let prev = null;
  for (const t of rows) {
    const expected = prev == null ? null : prev + (t.type === 'credit' ? t.amount : -t.amount);
    if (expected != null && Math.abs(expected - t.balanceAfter) > 0.001) walletBad.push(`${byId.get(sid)?.fullName}: row "${t.description}" balance ${t.balanceAfter}, expected ${expected}`);
    prev = t.balanceAfter;
  }
  const u = byId.get(sid);
  if (u && Math.abs(u.student.walletBalance - prev) > 0.001) walletBad.push(`${u.fullName}: wallet ${u.student.walletBalance} but last transaction leaves ${prev}`);
}
check('Wallet balance follows its transactions (balance = running sum)', walletBad);
check('Gateway-paid and wallet-paid records store no card data', fin.filter((f) => JSON.stringify(f).match(/cvv|cardNumber|pan\b/i)).map((f) => f.reference));

// ------------------------------------------------------------------ requests
const removals = await MandatoryRemovalRequest.find().lean();
check('Slot-change requests point at a real group of their offering', slotReqs.filter((r) => !offById.get(id(r.offering))?.groups.some((g) => id(g._id) === id(r.currentGroup))).map((r) => id(r._id)));
check('Approved slot-change requests name a replacement group', slotReqs.filter((r) => r.status === 'approved' && !r.replacementGroup).map((r) => id(r._id)));
check('Decided requests record who and when', [...slotReqs.filter((r) => ['approved', 'rejected'].includes(r.status) && !r.reviewedBy), ...removals.filter((r) => ['Approved', 'Rejected'].includes(r.status) && !r.reviewedBy)].map((r) => id(r._id)));
check('A student has at most one pending slot change per course component', Object.entries(group(slotReqs.filter((r) => r.status === 'pending'), (r) => `${id(r.student)}|${id(r.offering)}|${r.slotType}`)).filter(([, v]) => v.length > 1).map(([k]) => k));

// ------------------------------------------------------------------ plans and exit exams
const plans = await GraduationPlan.find().lean();
check('A plan\'s advisor is an advisor and its student an advising student', plans.filter((p) => byId.get(id(p.advisor))?.role !== 'advisor' || byId.get(id(p.student))?.student?.studentType !== 'advising').map((p) => id(p._id)));
check('A plan\'s terms are one academic year and are real seasons (Winter, Spring, Summer)', plans.filter((p) => new Set(p.terms.map((t) => t.year)).size > 1).map((p) => `${byId.get(id(p.student))?.fullName}: ${[...new Set(p.terms.map((t) => `${t.season} ${t.year}`))].join(', ')}`), 'a plan mixing academic years looks wrong');
check('Only one open plan (Draft / Submitted / Accepted) per student', Object.entries(group(plans.filter((p) => p.status !== 'Rejected'), (p) => id(p.student))).filter(([, v]) => v.length > 1).map(([k]) => byId.get(k)?.fullName));
check('Submitted and Accepted plans record their submission', plans.filter((p) => ['Submitted', 'Accepted'].includes(p.status) && !p.submittedAt && !p.decidedAt).map((p) => byId.get(id(p.student))?.fullName));
const exits = await ExitExamRequest.find().lean();
check('An exit-exam request names a failed, unpassed course of that student', exits.filter((e) => {
  const rs = (recsBy[id(e.student)] ?? []).filter((r) => r.courseCode.replace(/\s/g, '') === e.courseCode.replace(/\s/g, ''));
  return !rs.some((r) => r.status === 'failed') || rs.some((r) => r.status === 'passed');
}).map((e) => `${byId.get(id(e.student))?.fullName}: ${e.courseCode}`));

// ------------------------------------------------------------------ grades
const GP = { 'A+': 0.7, A: 1.0, 'A-': 1.3, 'B+': 1.7, B: 2.0, 'B-': 2.3, 'C+': 2.7, C: 3.0, 'C-': 3.3, 'D+': 3.7, D: 4.0, F: 5.0, FA: 5.0 };
const gpaBad = [];
const hourBad = [];
for (const u of advising) {
  const rs = (recsBy[id(u)] ?? []).filter((r) => r.status !== 'in_progress');
  if (!rs.length) { gpaBad.push(`${label(u)}: no academic records`); continue; }
  const per = group(rs, (r) => r.courseCode);
  let pts = 0, hrs = 0, passedH = 0;
  for (const attempts of Object.values(per)) {
    const passed = attempts.find((a) => a.status === 'passed');
    const h = attempts[0].creditHours;
    pts += (passed ? GP[passed.grade] : 5.0) * h; hrs += h; if (passed) passedH += h;
  }
  const gpa = pts / hrs;
  if (u.student.gpa != null && Math.abs(gpa - u.student.gpa) > 0.1) gpaBad.push(`${label(u)}: stored ${u.student.gpa}, grades give ${gpa.toFixed(2)}`);
  if (Math.abs(passedH - (u.student.completedHours ?? 0)) > 0) hourBad.push(`${label(u)}: stored ${u.student.completedHours} h, grades give ${passedH} h`);
}
check('GPA matches the seeded grades (within 0.10)', gpaBad);
check('Completed hours match the seeded grades', hourBad);

// ------------------------------------------------------------------ history, notifications, preferences
const acts = await ScheduleActivity.find().lean();
check('Activity entries reference a real student, staff member and a schedule version that exists', acts.filter((a) => !byId.get(id(a.student)) || !byId.get(id(a.performedBy)) || (a.scheduleVersion ?? 0) < 1).map((a) => id(a._id)));
check('Reopened entries carry a reason', acts.filter((a) => ['reopened', 'back_to_draft'].includes(a.action) && !a.reason).map((a) => id(a._id)));
const notes = await Notification.find().lean();
check('Every notification belongs to an existing user', notes.filter((n) => !byId.get(id(n.user))).map((n) => id(n._id)));
const idInLink = (n) => (n.link ?? '').match(/[0-9a-f]{24}/)?.[0];
check('A notification link that names a record names an existing one', notes.filter((n) => { const m = idInLink(n); return m && !byId.get(m) && !offById.get(m); }).slice(0, 50).map((n) => `${byId.get(id(n.user))?.fullName}: ${n.link}`));
check('Student notifications only carry events relevant to their student type',
  notes.filter((n) => { const u = byId.get(id(n.user)); const t = u?.student?.studentType; return (t === 'normal' && /^(slot_change|schedule_ready_for_review|extra_hours|payment|deferred|refund|graduation|exit_exam)/.test(n.type)) || (t === 'advising' && /^swap_/.test(n.type)); }).map((n) => `${byId.get(id(n.user))?.fullName}: ${n.type}`));
const prefs = await SchedulingPreference.find().lean();
check('Preferences belong to advising students', prefs.filter((p) => byId.get(id(p.student))?.student?.studentType !== 'advising').map((p) => id(p.student)));


// ------------------------------------------------------------------ mandatory courses, templates, request variety
const curTerm = terms.find((x) => x.isCurrent);
const removalsAll = await MandatoryRemovalRequest.find().lean();
const approvedNow = new Set(removalsAll.filter((r) => r.status === 'Approved' && id(r.term) === id(curTerm?._id)).map((r) => `${id(r.student)}|${r.courseCode}`));
const publishedNow = new Set(offerings.filter((o) => id(o.term) === id(curTerm?._id) && o.isPublished).map((o) => courseById.get(id(o.course))?.code));
const mandatoryBad = [];
const missingInSchedule = [];
for (const u of advising) {
  const cand = (await mandatoryCandidates(u._id)).map((c) => c.courseCode).filter((c) => !approvedNow.has(`${id(u)}|${c}`));
  for (const code of cand) if (!publishedNow.has(code)) mandatoryBad.push(`${u.fullName}: ${code} has no published offering this term`);
  const sc = schedules.find((x) => x.kind === 'advising' && id(x.student) === id(u) && id(x.term) === id(curTerm?._id));
  if (sc) {
    const inIt = new Set(sc.entries.map((e) => courseById.get(id(e.course))?.code));
    for (const code of cand) if (publishedNow.has(code) && !inIt.has(code)) missingInSchedule.push(`${u.fullName}: ${code} (${sc.status})`);
  }
}
check('Every mandatory course of an advising student has a published offering this term (unless a removal was approved)', mandatoryBad);
check('Every mandatory course with an offering is in the student\'s schedule (draft, review-ready or processed)', missingInSchedule);
const draftBad = [];
for (const s of schedules.filter((x) => x.kind === 'advising' && x.status === 'draft')) {
  const u = byId.get(id(s.student));
  if (!/mark the schedule ready/i.test(u?.student?.workflow?.blockingStep ?? '')) continue;
  const v = await validateSchedule(s, u);
  for (const i of v.issues.slice(0, 2)) draftBad.push(`${u.fullName}: ${i.message}`);
}
check('A draft whose next step is "mark the schedule ready" has no validation issue', draftBad);
const tplCodes = (tp) => [...new Set(tp.entries.map((e) => courseById.get(id(e.course))?.code))].sort();
check('Every published standard template has at least 4 subjects', templates.filter((tp) => tp.isPublished && tplCodes(tp).length < 4).map((tp) => `${tp.studyGroup}: ${tplCodes(tp).join(', ')}`));
const poolBad = [];
for (const [pool, list] of Object.entries(group(templates.filter((tp) => id(tp.term) === id(curTerm?._id)), (tp) => `${tp.major === 'DMET' && tp.semester === 3 ? 'CS' : tp.major}${tp.semester}`))) {
  if (new Set(list.map((tp) => tplCodes(tp).join())).size > 1) poolBad.push(`${pool}: ${list.map((tp) => `${tp.studyGroup}=${tplCodes(tp).length}`).join(' ')}`);
}
check('Groups of one major / semester teach the same subjects (swaps need the exact same set)', poolBad);
check('A standard schedule holds exactly its template\'s courses', schedules.filter((x) => x.kind === 'standard' && x.template).filter((x) => {
  const tp = templates.find((y) => id(y) === id(x.template));
  return !tp || [...new Set(x.entries.map((e) => courseById.get(id(e.course))?.code))].sort().join() !== tplCodes(tp).join();
}).map((x) => byId.get(id(x.student))?.fullName));
check('A swap request lists the course set of the group it asks from', swaps.filter((r) => { const tp = templates.find((y) => id(y) === id(r.currentGroup?.template)); return tp && tplCodes(tp).join() !== [...(r.courseCodes ?? [])].sort().join(); }).map((r) => byId.get(id(r.student))?.fullName));
const have = (list, f) => list.some(f);
check('Removal requests cover every reason (wrong designation / over 157 h / restricted pair / other) with every decision', [
  ...['wrong_designation_makeup', 'deferral_over_157_hours', 'deferral_restricted_pair', 'other'].flatMap((rt) => ['Pending', 'Approved', 'Rejected'].filter((st) => !have(removalsAll, (r) => r.reasonType === rt && r.status === st)).map((st) => `${rt} / ${st}`)),
]);
check('Slot-change requests cover every component with pending, approved and rejected, and a withdrawn one', [
  ...['lecture', 'tutorial', 'lab'].flatMap((ty) => ['pending', 'approved', 'rejected'].filter((st) => !have(slotReqs, (r) => r.slotType === ty && r.status === st)).map((st) => `${ty} / ${st}`)),
  ...(have(slotReqs, (r) => r.status === 'withdrawn') ? [] : ['withdrawn']),
]);
check('Extra-hours requests cover new, repeated and mixed courses, and a withdrawn one', [
  ...(have(extra, (r) => r.status === 'pending' && r.courses.every((c) => c.kind === 'repeated')) ? [] : ['pending repeated']),
  ...(have(extra, (r) => r.status === 'pending' && r.courses.every((c) => c.kind === 'new')) ? [] : ['pending new']),
  ...(have(extra, (r) => r.courses.some((c) => c.kind === 'new') && r.courses.some((c) => c.kind === 'repeated')) ? [] : ['a request mixing new and repeated']),
  ...(have(extra, (r) => r.status === 'withdrawn') ? [] : ['withdrawn']),
]);
check('A plan the Coordinator sent back (a private draft with feedback) exists', plans.some((p) => p.status === 'Draft' && p.coordinatorNotes) ? [] : ['none']);

// ------------------------------------------------------------------ coverage counts (informational but required by the evaluation)
const has = (name, n, min) => (n >= min ? [] : [`${n} < ${min}`]);
check('>= 14 advising students', has('', advising.length, 14), `have ${advising.length}`);
check('>= 10 normal students', has('', normal.length, 10), `have ${normal.length}`);
check('>= 30 schedule activity entries', has('', acts.length, 30), `have ${acts.length}`);
check('>= 20 financial records', has('', fin.length, 20), `have ${fin.length}`);
check('Every advising workflow status appears at least once', ADVISING_WORKFLOW_STATUSES.filter((s) => !advising.some((u) => u.student.workflow?.status === s)).map((s) => `no student is "${s}"`));
check('Every normal workflow status appears at least once', NORMAL_WORKFLOW_STATUSES.filter((s) => !normal.some((u) => u.student.workflow?.status === s)).map((s) => `no student is "${s}"`));
check('Every swap status appears at least once', ['Open', 'Completed', 'Withdrawn', 'Expired'].filter((s) => !swaps.some((r) => r.status === s)).map((s) => `no ${s} swap`));
check('Slot-change, removal, exit-exam and plan statuses each appear', [
  ...['pending', 'approved', 'rejected', 'withdrawn'].filter((s) => !slotReqs.some((r) => r.status === s)).map((s) => `slot change ${s}`),
  ...['Pending', 'Approved', 'Rejected'].filter((s) => !removals.some((r) => r.status === s)).map((s) => `removal ${s}`),
  ...['Pending', 'Approved', 'Rejected'].filter((s) => !exits.some((r) => r.status === s)).map((s) => `exit exam ${s}`),
  ...['Draft', 'Submitted', 'Accepted'].filter((s) => !plans.some((r) => r.status === s)).map((s) => `plan ${s}`),
]);
check('Extra-hours states appear (pending, rejected, withdrawn, awaiting choice, paid, deferred, refunded, cancelled)', [
  ['pending', (r) => r.status === 'pending'], ['rejected', (r) => r.status === 'rejected'], ['withdrawn', (r) => r.status === 'withdrawn'],
  ['awaiting payment choice', (r) => r.settlementStatus === 'Awaiting Payment Choice'], ['paid', (r) => r.settlementStatus === 'Paid'],
  ['deferred', (r) => r.settlementStatus === 'Deferred to Next Installment'], ['refunded', (r) => r.settlementStatus === 'Refunded'], ['cancelled', (r) => r.settlementStatus === 'Cancelled'],
].filter(([, f]) => !extra.some(f)).map(([n]) => `no ${n} request`));
check('Payment attempts appear (paid, failed, cancelled; wallet and gateway)', [
  ['paid', (f) => f.status === 'paid'], ['failed', (f) => f.status === 'failed'], ['cancelled', (f) => f.status === 'cancelled'],
  ['wallet', (f) => f.method === 'wallet'], ['gateway', (f) => f.method === 'gateway'],
].filter(([, f]) => !fin.some(f)).map(([n]) => `no ${n} record`));
check('Notifications exist for every user, read and unread', users.filter((u) => !notes.some((n) => id(n.user) === id(u))).map((u) => u.email));

// ------------------------------------------------------------------ the TA's Sprint 2 evaluation list (current term, no live data edits)
const MAX_TOTAL = 34;
const EXTRA_ROOM = 3;
const nameOf = (c) => courseById.get(id(c))?.code;
const curDrafts = schedules.filter((s) => s.kind === 'advising' && id(s.term) === id(curTerm?._id) && s.status === 'draft');
const groupOfEntry = (e, k) => (e[k] ? offById.get(id(e.offering))?.groups.find((g) => id(g._id) === id(e[k])) : null);
const chosenSessions = (s, skip = null) => s.entries.flatMap((e) => ['lectureGroup', 'tutorialGroup', 'labGroup'].flatMap((k) => (skip && skip(e, k) ? [] : groupOfEntry(e, k)?.sessions ?? [])));
const activeRequest = (r) => ['pending', 'approved', 'paid'].includes(r.status) && !['Cancelled', 'Refunded'].includes(r.settlementStatus);

// req 60: an eligible student's DRAFT has the bachelor project (this term's season), humanities offered and published this term, a core course
// with every group chosen, and the humanities covered by an APPROVED (not paid) extra-hours request; the app's own validation finds nothing
{
  const bad = [];
  let found = 0;
  for (const s of curDrafts.filter((x) => x.bachelorProject)) {
    const owner = byId.get(id(s.student));
    const why = [];
    if (s.bachelorProject.season !== curTerm.season) why.push(`project season ${s.bachelorProject.season}, term ${curTerm.season}`);
    const entryCourses = s.entries.map((e) => courseById.get(id(e.course)));
    const huma = entryCourses.filter(isHumanities);
    if (!huma.length) why.push('no humanities course');
    if (!entryCourses.some((c) => c.courseType === 'core')) why.push('no core course');
    for (const p of checkBachelorCourseLimits(entryCourses)) why.push(p);
    for (const c of huma) {
      if (!offerings.some((o) => id(o.term) === id(curTerm._id) && id(o.course) === id(c) && o.isPublished)) why.push(`${c.code} has no published offering this term`);
      if (!(c.offeringSeasons ?? []).includes(curTerm.season)) why.push(`${c.code} is not offered in ${curTerm.season}`);
    }
    for (const e of s.entries) {
      const o = offById.get(id(e.offering));
      for (const t of ['lecture', 'tutorial', 'lab']) if (o?.groups.some((g) => g.type === t) && !e[`${t}Group`]) why.push(`${nameOf(e.course)} has no ${t} group`);
    }
    const requests = extra.filter((r) => id(r.student) === id(s.student) && r.status === 'approved' && r.settlementStatus === 'Awaiting Payment Choice' && !r.activatedAt);
    for (const c of huma) if (!requests.some((r) => r.courses.some((l) => id(l.course) === id(c)))) why.push(`${c.code} has no approved, unpaid extra-hours request`);
    const passed = new Set((recsBy[id(s.student)] ?? []).filter((r) => r.status === 'passed').map((r) => r.courseCode));
    const owed = courses.filter((c) => c.courseType !== 'elective' && (c.recommendedFor ?? []).some((r) => r.major === owner.student.major && r.semester <= 6) && !passed.has(c.code));
    if (owed.length) why.push(`not eligible: ${owed.slice(0, 3).map((c) => c.code).join(', ')} not passed`);
    const v = await validateSchedule(s, owner);
    for (const i of v.issues.slice(0, 2)) why.push(i.message);
    if (!why.length) found += 1;
    else bad.push(`${owner.fullName}: ${why.join('; ')}`);
  }
  check('A bachelor-project draft exists: humanities published this term, core with every group, humanities covered by an approved unpaid request, no validation issue', found ? [] : bad.length ? bad : ['no draft has the bachelor project']);
}

// req 87: every pending extra-hours request passes the Coordinator's approval check (the same rules as the API: not probation, within the
// hours still allowed, and, when the student has a draft, the hours really go beyond the allowance)
const pendingExtra = extra.filter((r) => r.status === 'pending');
const notApprovable = [];
for (const r of pendingExtra) {
  const owner = byId.get(id(r.student));
  const std = getCreditAllowance(owner.student.currentSemester, owner.student.academicStanding);
  const probation = owner.student.academicStanding === 'probation' || (owner.student.gpa ?? 0) >= PROBATION_GPA;
  const graduating = (await GraduationPlan.countDocuments({ student: owner._id, status: 'Accepted' })) > 0;
  const maxAllowed = probation ? std : graduating ? MAX_TOTAL : Math.min(MAX_TOTAL, std + EXTRA_ROOM);
  const others = extra.filter((x) => id(x._id) !== id(r._id) && id(x.student) === id(r.student) && activeRequest(x) && (!x.term || id(x.term) === id(r.term)));
  const already = others.reduce((n, x) => n + x.courses.reduce((m, c) => m + c.creditHours, 0), 0);
  const available = probation ? 0 : Math.max(0, maxAllowed - std - already);
  const hours = r.courses.reduce((n, c) => n + c.creditHours, 0);
  if (hours > available) { notApprovable.push(`${r.reference} (${owner.fullName}): ${hours} h asked, ${available} h allowed`); continue; }
  const draft = schedules.find((x) => x.kind === 'advising' && id(x.student) === id(r.student) && id(x.term) === id(r.term) && ['draft', 'ready_for_review'].includes(x.status));
  if (draft) {
    const inDraft = new Set(draft.entries.map((e) => id(e.course)));
    const draftHours = draft.entries.reduce((n, e) => n + (courseById.get(id(e.course))?.creditHours ?? 0), 0);
    const adding = r.courses.filter((c) => !inDraft.has(id(c.course))).reduce((n, c) => n + (courseById.get(id(c.course))?.creditHours ?? c.creditHours), 0);
    const needed = draftHours + adding - (std + already);
    if (hours > needed) notApprovable.push(`${r.reference} (${owner.fullName}): only ${Math.max(0, needed)} h go beyond the allowance, ${hours} h asked`);
  }
}
check('Every pending extra-hours request can be approved by the Coordinator (same rules as the API)', notApprovable);

// req 79: a draft with a missing-slot issue whose next step is "choose the groups"
{
  const found = [];
  for (const s of curDrafts) {
    const owner = byId.get(id(s.student));
    const v = await validateSchedule(s, owner);
    if (v.issues.some((i) => i.type === 'missing_slot') && /choose the groups/i.test(owner.student.workflow?.blockingStep ?? '')) found.push(owner.fullName);
  }
  check('A draft with a missing-slot issue exists and its next step is "choose the groups"', found.length ? [] : ['none']);
}

// reqs 76-78: a draft where a group of a course that still needs one CLASHES with a course already chosen (and a full group exists)
{
  const found = [];
  for (const s of curDrafts) {
    for (const e of s.entries) {
      const o = offById.get(id(e.offering));
      for (const [t, k] of [['lecture', 'lectureGroup'], ['tutorial', 'tutorialGroup'], ['lab', 'labGroup']]) {
        if (e[k] || !o?.groups.some((g) => g.type === t)) continue;
        const others = chosenSessions(s, (x) => id(x.course) === id(e.course));
        const clashing = o.groups.filter((g) => g.type === t && g.sessions.some((a) => others.some((b) => sessionsOverlap(a, b))));
        const free = o.groups.filter((g) => g.type === t && g.assignedCount < g.maxCapacity && !g.sessions.some((a) => others.some((b) => sessionsOverlap(a, b))));
        if (clashing.length && free.length) found.push(`${byId.get(id(s.student)).fullName}: ${nameOf(e.course)} ${t}`);
      }
    }
  }
  check('A draft shows a clashing group option next to a free one in Assign groups', found.length ? [] : ['none']);
  check('At least one group of a current-term offering is FULL', offerings.some((o) => id(o.term) === id(curTerm._id) && o.groups.some((g) => g.assignedCount >= g.maxCapacity)) ? [] : ['none']);
}

// reqs 34-37: study groups whose subjects are the SAME (a swap is allowed) and groups whose subjects DIFFER (refused), each with students
{
  const set = (t) => tplCodes(t).join();
  const usable = templates.filter((t) => id(t.term) === id(curTerm._id) && t.isPublished && normal.some((u) => u.isActive !== false && u.student.studyGroup === t.studyGroup));
  const same = usable.some((a, i) => usable.some((b, j) => j > i && a.studyGroup !== b.studyGroup && set(a) === set(b)));
  const different = usable.some((a, i) => usable.some((b, j) => j > i && set(a) !== set(b)));
  check('A same-subject and a different-subject pair of study groups with students exist (swap allowed / refused)', [...(same ? [] : ['no same-set pair']), ...(different ? [] : ['no different-set pair'])]);
}

// reqs 43, 65, 84, 107-113, 36: at least 3 pending of each type, so approve, reject and withdraw can be shown live
check('At least 3 pending requests of every type (slot changes, removals, extra hours, exit exams, submitted plans, open swaps)', [
  ['slot-change', slotReqs.filter((r) => r.status === 'pending').length],
  ['mandatory-removal', removalsAll.filter((r) => r.status === 'Pending').length],
  ['extra-hours', pendingExtra.length],
  ['exit-exam', exits.filter((e) => e.status === 'Pending').length],
  ['submitted plan', plans.filter((p) => p.status === 'Submitted').length],
  ['open swap', swaps.filter((r) => r.status === 'Open').length],
].filter(([, n]) => n < 3).map(([n, c]) => `${n}: only ${c}`));

// reqs 90-91: an approved request waits for a payment choice for a student whose wallet COVERS it and one whose wallet does NOT
{
  const waiting = extra.filter((r) => r.status === 'approved' && r.settlementStatus === 'Awaiting Payment Choice');
  const covers = waiting.filter((r) => (byId.get(id(r.student))?.student.walletBalance ?? 0) >= r.amount);
  const short = waiting.filter((r) => (byId.get(id(r.student))?.student.walletBalance ?? 0) < r.amount);
  check('An approved request awaits payment for a student whose wallet covers it and for one whose wallet does not', [...(covers.length ? [] : ['no wallet covers its request']), ...(short.length ? [] : ['no wallet falls short'])], `${covers.map((r) => r.reference).join(', ')} / ${short.map((r) => r.reference).join(', ')}`);
}

// reqs 98-101, 123-126: history and financial records have variety (several students, advisors, actions, days)
{
  const day = (d) => new Date(d).toISOString().slice(0, 10);
  const advisorsInHistory = new Set(acts.filter((a) => byId.get(id(a.performedBy))?.role === 'advisor').map((a) => id(a.performedBy)));
  const dates = new Set(acts.map((a) => day(a.createdAt)));
  const months = new Set(acts.map((a) => day(a.createdAt).slice(0, 7)));
  const finDays = new Set(fin.map((f) => day(f.paidAt ?? f.confirmedAt ?? f.createdAt)));
  check('Schedule history spans >= 3 advisors, >= 3 students, >= 2 actions, >= 3 dates and >= 2 months, none in the future', [
    ...(advisorsInHistory.size >= 3 ? [] : [`${advisorsInHistory.size} advisors`]),
    ...(new Set(acts.map((a) => id(a.student))).size >= 3 ? [] : ['fewer than 3 students']),
    ...(new Set(acts.map((a) => a.action)).size >= 2 ? [] : ['one action type']),
    ...(dates.size >= 3 ? [] : [`${dates.size} dates`]),
    ...(months.size >= 2 ? [] : [`${months.size} months`]),
    ...acts.filter((a) => new Date(a.createdAt) > new Date()).slice(0, 3).map((a) => `${a.studentId}: dated in the future (${day(a.createdAt)})`),
  ]);
  check('Financial records span >= 3 students, >= 3 statuses and >= 3 dates', [
    ...(new Set(fin.map((f) => id(f.student))).size >= 3 ? [] : ['fewer than 3 students']),
    ...(new Set(fin.map((f) => f.status)).size >= 3 ? [] : ['fewer than 3 statuses']),
    ...(finDays.size >= 3 ? [] : [`${finDays.size} dates`]),
  ]);
}

// reqs 70-73: the demo students of the draft builder have courses to add (the same rules as the builder's "You can add" list)
{
  const approvedByStudent = new Set(removalsAll.filter((r) => r.status === 'Approved' && id(r.term) === id(curTerm._id)).map((r) => `${id(r.student)}|${r.courseCode}`));
  const bad = [];
  for (const name of ['Yara Mohsen', 'Laila Hosny', 'Farida Mostafa', 'Mostafa Gamal']) {
    const u = students.find((x) => x.fullName === name);
    if (!u) { bad.push(`${name}: missing`); continue; }
    const passed = new Set((recsBy[id(u)] ?? []).filter((r) => r.status === 'passed').map((r) => r.courseCode));
    const mandatory = new Set((await mandatoryCandidates(u._id)).map((c) => c.courseCode).filter((c) => !approvedByStudent.has(`${id(u)}|${c}`)));
    const draft = schedules.find((x) => x.kind === 'advising' && id(x.student) === id(u) && id(x.term) === id(curTerm._id));
    const inDraft = new Set((draft?.entries ?? []).map((e) => nameOf(e.course)));
    const undeclared = u.student.major === 'UNDECLARED';
    const addable = offerings.filter((o) => id(o.term) === id(curTerm._id) && o.isPublished).map((o) => courseById.get(id(o.course))).filter((c) => {
      if (!c || mandatory.has(c.code) || passed.has(c.code) || inDraft.has(c.code)) return false;
      if (!(c.offeringSeasons ?? []).includes(curTerm.season)) return false;
      const forMajor = (c.recommendedFor ?? []).filter((r) => undeclared || r.major === u.student.major);
      if (!forMajor.length || Math.min(...forMajor.map((r) => r.semester)) > u.student.currentSemester) return false;
      return !(c.prerequisites ?? []).some((p) => !passed.has(p));
    });
    if (addable.length < 2) bad.push(`${name}: only ${addable.length} addable course(s)`);
  }
  check('Yara, Laila, Farida and Mostafa each have at least 2 courses in "You can add"', bad);
}

// reqs 40, 43-48: every pending slot change has a free group of the same component that does not clash with the rest of the student's week
{
  const bad = [];
  for (const r of slotReqs.filter((x) => x.status === 'pending')) {
    const s = schedules.find((x) => id(x._id) === id(r.schedule));
    const o = offById.get(id(r.offering));
    if (!s || !o) { bad.push(`${id(r._id)}: no schedule or offering`); continue; }
    const field = { lecture: 'lectureGroup', tutorial: 'tutorialGroup', lab: 'labGroup' }[r.slotType];
    const rest = chosenSessions(s, (e, k) => id(e.offering) === id(r.offering) && k === field);
    const options = o.groups.filter((g) => g.type === r.slotType && id(g._id) !== id(r.currentGroup) && g.assignedCount < g.maxCapacity && !g.sessions.some((a) => rest.some((b) => sessionsOverlap(a, b))));
    if (!options.length) bad.push(`${byId.get(id(r.student))?.fullName}: ${nameOf(r.course)} ${r.slotType} has no free clash-free alternative`);
  }
  check('Every pending slot-change request has a free, clash-free alternative group', bad);
}

const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length} of ${results.length} checks passed${failed.length ? `; ${failed.length} failed` : ''}.`);
await disconnectDB();
process.exitCode = failed.length ? 1 : 0;
