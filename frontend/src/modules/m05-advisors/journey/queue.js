import { useEffect, useState } from 'react';
import api from '../../../api/client';
import { formatDate } from '../utils';
import { fetchAdvisingStudents } from '../api';
import { fetchAdvisingSchedules } from '../../m09-schedules/advisingSchedules';
import { fetchDrafts } from '../../m07-offerings/api';
import { continueAction } from './continueAction';

/**
 * MODULE 5: the data behind the Advising students list AND the Advising scheduling work queue (one loader, one rule).
 *   fetchAdvisingData()  every advising student + the current term's schedules + the drafts' group progress
 *   buildQueue(...)      the viewer's work queue, in groups (the page and the sidebar count use the same one)
 *   queueTodoCount()     the sidebar bubble: how many students are in the viewer's to-do groups
 */

/** Every page of a list API that pages at 100. */
export async function allPages(fetchPage) {
  const first = await fetchPage(1);
  const pages = Math.ceil((first.total ?? 0) / 100);
  const rest = await Promise.all(Array.from({ length: Math.max(0, pages - 1) }, (_, i) => fetchPage(i + 2)));
  return [first, ...rest].flatMap((p) => p.items);
}

/**
 * Every advising student, plus what decides the next step: the current term's schedules (status, courses) and the
 * drafts' group progress. The last two are optional: if one fails, it is null and the callers fall back.
 */
// ONE shared in-flight request, and the result kept for 5 seconds: the sidebar badge, the page and a step all ask for the same lists, so
// they get the same promise / copy. invalidateAdvisingData() drops it (call it after anything that changes a schedule or a student).
const CACHE_MS = 5000;
let inflight = null;
let cached = null;
let cachedAt = 0;
let generation = 0; // an invalidate while a load is running keeps that (older) result out of the cache

export function invalidateAdvisingData() {
  generation += 1;
  cached = null;
  inflight = null;
}

export function fetchAdvisingData() {
  if (cached && Date.now() - cachedAt < CACHE_MS) return Promise.resolve(cached);
  if (inflight) return inflight;
  const mine = generation;
  const promise = loadAdvisingData()
    .then((d) => {
      if (mine === generation) {
        cached = d;
        cachedAt = Date.now();
      }
      return d;
    })
    .finally(() => {
      if (inflight === promise) inflight = null;
    });
  inflight = promise;
  return promise;
}

/** Like allPages, and keeps the first page's advising state (the deadline) that the schedules list sends along. */
async function allSchedulePages() {
  const first = await fetchAdvisingSchedules('page=1&limit=100');
  const pages = Math.ceil((first.total ?? 0) / 100);
  const rest = await Promise.all(Array.from({ length: Math.max(0, pages - 1) }, (_, i) => fetchAdvisingSchedules(`page=${i + 2}&limit=100`)));
  return { items: [first, ...rest].flatMap((p) => p.items), advising: first.advising ?? null };
}

async function loadAdvisingData() {
  const [students, scheduleData, drafts] = await Promise.all([
    allPages((page) => fetchAdvisingStudents(`page=${page}&limit=100`)),
    allSchedulePages().catch(() => null),
    fetchDrafts()
      .then((d) => d.items)
      .catch(() => null),
  ]);
  return { students, schedules: scheduleData?.items ?? null, drafts, advising: scheduleData?.advising ?? null };
}

/* ------------------------------------------------------------------ the queue */

// The groups, in order. todo: counts in "n to do" and in the sidebar bubble.
// The waiting students, split by the reason each row already shows (placeOf's meta), then Processed last.
const WAITING_GROUPS = [
  { id: 'wait-student', label: 'Waiting on student', todo: false }, // student reviewing
  { id: 'wait-advisor', label: 'Waiting on advisor', todo: false }, // a complete draft the advisor still has to mark ready (and its "n issues")
  { id: 'wait-requests', label: 'Pending requests', todo: false }, // slot-change request, extra hours pending
  { id: 'wait-payment', label: 'Awaiting payment', todo: false }, // awaiting payment, payment deferred
  { id: 'processed', label: 'Processed', todo: false },
];
const ADVISOR_GROUPS = [
  { id: 'courses', label: 'Choose courses', todo: true },
  { id: 'groups', label: 'Assign groups', todo: true },
  { id: 'review', label: 'Review & mark ready', todo: true },
  ...WAITING_GROUPS,
];
const COORDINATOR_GROUPS = [
  { id: 'advisor', label: 'Needs an advisor', todo: true },
  { id: 'courses', label: 'Choose courses', todo: true },
  { id: 'groups', label: 'Assign groups', todo: true },
  { id: 'process', label: 'Ready to process', todo: true },
  ...WAITING_GROUPS,
];

/** Which waiting group a waiting row belongs to, from its meta (the reason it shows). */
function waitingGroupOf(meta) {
  if (meta === 'student reviewing') return 'wait-student';
  if (meta === 'slot-change request' || meta === 'extra hours pending') return 'wait-requests';
  if (meta === 'awaiting payment' || meta === 'payment deferred') return 'wait-payment';
  if (meta === 'processed') return 'processed';
  return 'wait-advisor'; // "ready to mark", "n issues": the advisor's step
}

// "Waiting on others": a short state for each workflow status
const WAITING_META = {
  'Ready for Student Review': 'student reviewing',
  'Change Request Pending': 'slot-change request',
  'Pending Approval': 'extra hours pending',
  'Awaiting Payment Choice': 'awaiting payment',
  'Deferred to Next Installment': 'payment deferred',
  'Ready to Process': 'ready to process',
  Processed: 'processed',
};

const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

/**
 * Where ONE student sits in the viewer's queue: { group, meta } or null (not in this viewer's queue).
 * From the records only: the workflow status + blocking step (derived by the backend), the schedule's status, and the
 * draft's courses / complete courses.
 *   schedule  { status, courseCount } | null (no schedule this term) | undefined (the schedules list failed)
 *   draft     { courseCount, completeCourses } | undefined
 */
export function placeOf({ student, schedule, draft, role, userId }) {
  const isCoordinator = role === 'coordinator';
  const mine = Boolean(student.advisor?._id) && student.advisor._id === userId;
  if (!isCoordinator && !mine) return null; // an advisor's queue: their own students only
  if (!student.advisor) return { group: 'advisor', meta: 'no advisor yet' };

  const status = student.workflow?.status ?? '';
  const step = student.workflow?.blockingStep ?? '';
  if (status === 'Pending Approval') return { group: 'waiting', meta: WAITING_META[status] };
  if (status === 'Change Request Pending') {
    // the advisor reviews the slot-change request; for the Coordinator it waits on the advisor
    return isCoordinator || !/^advisor must/i.test(step) ? { group: 'waiting', meta: WAITING_META[status] } : { group: 'review', meta: 'slot-change request' };
  }
  if (status === 'Ready to Process') return { group: isCoordinator ? 'process' : 'review', meta: 'ready to process' };

  if (!schedule) return { group: 'courses', meta: schedule === null ? 'not started' : 'no schedule yet' };
  if (schedule.status === 'processed') return { group: 'waiting', meta: 'processed' };
  if (schedule.status !== 'draft') return { group: 'waiting', meta: WAITING_META[status] ?? 'student reviewing' };

  // a draft (also a reopened schedule): where it really is
  const courses = draft?.courseCount ?? schedule.courseCount ?? 0;
  if (courses === 0) return { group: 'courses', meta: 'no courses yet' };
  const left = draft ? courses - draft.completeCourses : null;
  if (left === null) return { group: 'groups', meta: 'groups missing' };
  if (left > 0) return { group: 'groups', meta: `${plural(left, 'course')} left` };
  const issues = /fix (\d+) issue/i.exec(step);
  const meta = issues ? plural(Number(issues[1]), 'issue') : 'ready to mark';
  // the Coordinator processes; marking ready is the advisor's step
  return { group: isCoordinator ? 'waiting' : 'review', meta };
}

/**
 * The viewer's queue: { groups: [{ id, label, todo, rows }], todo, waiting } (empty groups left out).
 * row = { student, group, meta, to (the journey step to open), muted }
 * search: name / ID / email · advisor (Coordinator): an advisor id, "none" (unassigned) or "" (everyone)
 */
export function buildQueue({ students = [], schedules, drafts, advising = null, user, search = '', advisor = '' }) {
  const role = user?.role;
  const defs = role === 'coordinator' ? COORDINATOR_GROUPS : ADVISOR_GROUPS;
  const scheduleOf = new Map((schedules ?? []).filter((x) => x.student).map((x) => [String(x.student._id), x]));
  const draftOf = new Map((drafts ?? []).map((x) => [String(x.student?._id), x]));
  const q = search.trim().toLowerCase();

  const rows = [];
  for (const s of students) {
    if (q && ![s.fullName, s.studentId, s.email].some((v) => v?.toLowerCase().includes(q))) continue;
    if (advisor && (advisor === 'none' ? Boolean(s.advisor) : s.advisor?._id !== advisor)) continue;
    const sch = schedules ? scheduleOf.get(String(s._id)) ?? null : undefined;
    const draft = draftOf.get(String(s._id));
    const place = placeOf({ student: s, schedule: sch, draft, role, userId: user?._id });
    if (!place) continue;
    const next = continueAction({ student: s, schedule: sch ? { status: sch.status, courseCount: sch.courseCount } : null, draft, userId: user?._id, role });
    const waits = place.group === 'waiting';
    const group = waits ? waitingGroupOf(place.meta) : place.group;
    const unfinished = group !== 'processed';
    // after the advising deadline every unfinished student is overdue (they sort first anyway: Processed is the last group)
    rows.push({ student: s, ...place, group, unfinished, overdue: unfinished && advising?.level === 'passed', to: next.to ?? `/advising-scheduling/${s._id}/courses`, muted: waits });
  }
  // inside a group: the longest waiting first (oldest update)
  rows.sort((a, b) => new Date(a.student.workflow?.updatedAt ?? 0) - new Date(b.student.workflow?.updatedAt ?? 0));

  const groups = defs.map((d) => ({ ...d, rows: rows.filter((r) => r.group === d.id) })).filter((g) => g.rows.length);
  const todo = groups.filter((g) => g.todo).reduce((n, g) => n + g.rows.length, 0);
  const waiting = groups.filter((g) => !g.todo).reduce((n, g) => n + g.rows.length, 0);
  return { groups, todo, waiting };
}

/* ------------------------------------------------------------------ the advising deadline (plain text, four places only) */

const people = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

/** The slim line in an unfinished student's journey, or null. */
export function deadlineLineText(advising) {
  if (advising?.level === 'closing') return `The advising deadline is in ${people(advising.daysLeft, 'day')}. Finish this schedule soon.`;
  if (advising?.level === 'passed') return `The advising deadline passed ${people(advising.daysOver, 'day')} ago. Finish this schedule now.`;
  return null;
}

/** The advising state ({ deadline, level, daysLeft, daysOver }) from the shared queue data, or null until it is known. */
export function useAdvisingState() {
  const [advising, setAdvising] = useState(null);
  useEffect(() => {
    let alive = true;
    fetchAdvisingData()
      .then((d) => alive && setAdvising(d.advising ?? null))
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, []);
  return advising;
}

/** The sidebar bubble on "Advising scheduling": the students in the viewer's to-do groups. */
export async function queueTodoCount() {
  const [{ data }, all] = await Promise.all([api.get('/auth/me'), fetchAdvisingData()]);
  return buildQueue({ ...all, user: data.user ?? data }).todo;
}
