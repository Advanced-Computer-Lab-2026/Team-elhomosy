import { Link } from 'react-router-dom';
import { Icon, PageHeaderExtra, PageState } from '../../components/ui';
import { parallel, useApi } from '../../hooks';
import { AllClear, HomeSkeleton, dayMonth, daysUntil, plural } from './HomeParts';
import { get, readCurrentTerm, readUnread, soft } from './homeData';
import './coordinator-dashboard.css';

/**
 * Coordinator Home, built to fit one screen without scrolling:
 *   1. A teal band: "Welcome, <name>", the term + "Advising open", the bell, and the term's dates as a timeline
 *      (Today -> next reminder to advisors -> advising / swap deadline -> teaching ends).
 *   2. Where things stand (no actions): advising schedules by status (one bar) with the advisors, and normal
 *      students in a group.
 *   3. Needs your attention, in two columns, one row per KIND of work (never one row per student):
 *        01 Decide     the decision inboxes: how many, how long the oldest has waited (oldest first)
 *        02 Assign     advising students without an advisor, normal students without a study group
 *        03 Follow up  drafts not sent to students, advisors over capacity
 * Each number appears once. Groups with nothing to do are hidden.
 */

const CAPACITY = 15; // more advising students than this is "over capacity"
const DAY = 24 * 60 * 60 * 1000;

// The Coordinator's decision inboxes: what still waits for a decision, and where it opens
const INBOXES = [
  { id: 'removals', label: 'Mandatory-course removals', desc: 'Dropping a required course', url: '/schedules/removal-requests', params: { status: 'Pending' }, to: '/removal-requests' },
  { id: 'slot', label: 'Slot changes', desc: 'Advisors can also decide these', url: '/advisors/slot-change-requests', params: { status: 'pending' }, to: '/slot-change-requests' },
  { id: 'extra', label: 'Extra hours', desc: 'Includes payment and refunds', url: '/templates/extra-hours', params: { decision: 'pending' }, to: '/extra-hours-requests' },
  { id: 'plans', label: 'Graduation plans', desc: 'Accept or reject', url: '/academic/graduation-plans', params: { status: 'Submitted' }, to: '/graduation-plans' },
  { id: 'exams', label: 'Exit exams', desc: 'Replaces a failed course', url: '/academic/exit-exams', params: { status: 'Pending' }, to: '/exit-exams' },
];

const sentAt = (r) => r.createdAt ?? r.submittedAt ?? r.requestedAt ?? null;
const daysAgo = (d) => Math.max(0, Math.floor((Date.now() - new Date(d).getTime()) / DAY));
const cohortOf = (s) => `${s.major === 'UNDECLARED' ? 'Undeclared' : s.major ?? ''} ${s.currentSemester ?? s.semester ?? ''}`.trim();
/** "CS 7 x5 · CS 5 x3 · DMET 3", the biggest groups first, at most `max` of them */
function cohorts(items, max = 4) {
  const counts = items.reduce((acc, s) => acc.set(cohortOf(s), (acc.get(cohortOf(s)) ?? 0) + 1), new Map());
  const list = [...counts].sort((a, b) => b[1] - a[1]);
  const shown = list.slice(0, max).map(([k, n]) => (n > 1 ? `${k} ×${n}` : k));
  return list.length > max ? `${shown.join(' · ')} · +${list.length - max} more` : shown.join(' · ');
}
/** "A, B, C +2" */
const names = (list, max = 3) => (list.length > max ? `${list.slice(0, max).join(', ')} +${list.length - max}` : list.join(', '));

/** Everything at once: the term, the five inboxes, the pending-work lists, the advisors, the groups and the bell run together. */
function loadHome(signal) {
  const inboxes = () =>
    Promise.all(
      INBOXES.map((q) =>
        soft(
          get(q.url, { ...q.params, limit: 100 }, signal).then((r) => {
            const dates = (r.items ?? []).map(sentAt).filter(Boolean).map((d) => new Date(d).getTime());
            return { ...q, n: r.total ?? 0, oldest: dates.length ? Math.min(...dates) : null };
          }),
          { ...q, n: 0, oldest: null }
        )
      )
    );
  return parallel({
    current: () => readCurrentTerm(),
    inbox: inboxes,
    work: () => get('/auth/pending-work', { studentType: 'advising', limit: 1 }, signal),
    swaps: () => soft(get('/auth/pending-work', { studentType: 'normal', limit: 1 }, signal)), // the group swaps (req 122)
    noAdvisor: () => soft(get('/auth/pending-work', { studentType: 'advising', advisor: 'none', limit: 100 }, signal), { items: [], total: 0 }),
    advisors: () => soft(get('/advisors', { inSystem: 'true', limit: 100 }, signal).then((r) => r.items ?? []), []),
    noGroup: () => soft(get('/templates/students', { group: 'none', limit: 100 }, signal), { items: [], total: 0 }),
    allNormal: () => soft(get('/templates/students', { limit: 1 }, signal).then((r) => r.total ?? 0), 0),
    reminders: () => soft(get('/notifications/deadline-reminders', { limit: 1 }, signal)),
    unread: () => readUnread(),
  });
}

/* ------------------------------------------------------------------ the dates as a timeline */

/** points: [{ key, label, date, tone: 'plain' | 'deadline', hint? }], placed by date from today to the last one.
 *  Also used by the student homes (StudentHomeParts). */
export function Timeline({ points }) {
  const now = Date.now();
  const shown = points.filter((p) => p.date && new Date(p.date).getTime() >= now - DAY).sort((a, b) => new Date(a.date) - new Date(b.date));
  if (!shown.length) return null;
  const end = new Date(shown[shown.length - 1].date).getTime();
  const span = Math.max(DAY, end - now);
  // place by date, but keep at least ~20% between points so the labels never collide, and the last one at 100%
  const raw = shown.map((p) => Math.min(100, Math.max(0, ((new Date(p.date).getTime() - now) / span) * 100)));
  const pos = [];
  raw.forEach((x, i) => pos.push(i === 0 ? Math.max(x, 20) : Math.max(x, pos[i - 1] + 20)));
  const scale = pos[pos.length - 1] > 100 ? 100 / pos[pos.length - 1] : 1;
  const at = pos.map((x) => x * scale);
  // the rail is lit from today up to the first deadline
  const lit = at[Math.max(0, shown.findIndex((p) => p.tone === 'deadline'))];

  const all = [{ key: 'today', label: 'Today', when: dayMonth(new Date()), left: 0, tone: 'today' }].concat(
    shown.map((p, i) => {
      const days = daysUntil(p.date);
      return {
        key: p.key,
        label: p.label,
        when: `${dayMonth(p.date)} · ${days === 0 ? 'today' : `in ${plural(days, 'day')}`}`,
        left: at[i],
        tone: p.tone,
        hint: p.hint,
        last: i === shown.length - 1,
      };
    })
  );

  return (
    <div className="cd-tl" role="list" aria-label="Dates of the term">
      <span className="cd-tl__rail" />
      <span className="cd-tl__lit" style={{ width: `${lit}%` }} />
      {all.map((p) => (
        <span key={p.key} role="listitem" title={p.hint} className={`cd-tl__pt is-${p.tone}${p.left === 0 ? ' is-first' : ''}${p.last ? ' is-last' : ''}`} style={{ left: `${p.left}%` }}>
          <b className="cd-tl__name">{p.label}</b>
          <span className="cd-tl__dotwrap">
            <i />
          </span>
          <span className="cd-tl__when">{p.when}</span>
        </span>
      ))}
    </div>
  );
}

/* ------------------------------------------------------------------ needs your attention */

/** One kind of work, the whole row is the link: a count badge, what it is, how long the oldest has waited (or its deadline), an arrow. */
function Row({ r }) {
  return (
    <li className="cd-item">
      <Link to={r.to} className={`cd-row${r.age ? ' has-age' : ''}`} aria-label={`${r.action}: ${r.title} (${r.n})`}>
        <b className="cd-row__n">{r.n}</b>
        <span className="cd-row__text" title={r.hint ?? r.sub}>
          <b>{r.title}</b>
          {r.sub && <span>{r.sub}</span>}
        </span>
        {r.age && (
          <span className="cd-age">
            <span className="cd-age__line">
              <b className={r.age.late ? 'is-late' : ''}>{plural(r.age.days, 'day')}</b>
              <span>· since {dayMonth(r.age.since)}</span>
            </span>
            <span className="cd-age__track">
              <span className={r.age.late ? 'is-late' : ''} style={{ width: `${Math.max(6, Math.min(100, (r.age.days / 14) * 100))}%` }} />
            </span>
          </span>
        )}
        {r.due && <span className="cd-due">Due {dayMonth(r.due)}</span>}
        <Icon name="chevRight" size={18} className="cd-row__go" />
      </Link>
    </li>
  );
}

function Group({ title, aside, rows }) {
  if (!rows.length) return null;
  return (
    <div className="cd-group">
      <div className="cd-group__head">
        <h3>{title}</h3>
        {aside}
      </div>
      <ul className="cd-rows">
        {rows.map((r) => (
          <Row key={r.key} r={r} />
        ))}
      </ul>
    </div>
  );
}

export default function CoordinatorDashboard({ user }) {
  // one skeleton of the real layout, then everything together; a later refresh keeps the Home on screen (dimmed)
  const q = useApi(loadHome, [], { cache: 'home:coordinator', ttl: 20000 });
  return (
    <PageState request={q} skeleton={<HomeSkeleton left={4} right={3} />} errorTitle="Could not load your Home">
      {(data) => <CoordinatorHome user={user} data={data} />}
    </PageState>
  );
}

function CoordinatorHome({ user, data }) {
  const { current, inbox, work, swaps, noAdvisor, advisors, noGroup, allNormal, reminders, unread } = data;
  const term = current?.term ?? null;
  const advisingDate = current?.advisingDeadline ?? term?.advisingDeadline ?? null;
  const swapDate = current?.swapDeadline ?? term?.swapDeadline ?? null;

  // ---- the next automatic reminder still ahead (the server's, or worked out from the reminder days)
  const nextReminder = reminders?.nextReminder ?? null;
  const reminderOn =
    nextReminder?.on && new Date(nextReminder.on).getTime() > Date.now()
      ? nextReminder.on
      : advisingDate
        ? ([...(reminders?.reminderDays ?? [])]
            .sort((x, y) => y - x)
            .map((d) => new Date(advisingDate).getTime() - d * DAY)
            .find((t) => t > Date.now()) ?? null)
        : null;
  const reminderBefore = reminderOn && advisingDate ? Math.round((new Date(advisingDate).getTime() - new Date(reminderOn).getTime()) / DAY) : null;
  const sameDay = advisingDate && swapDate && Math.abs(new Date(advisingDate) - new Date(swapDate)) < DAY;

  // ---- where things stand
  const advising = work.summary?.byStudentType?.find((g) => g.studentType === 'advising');
  const statusCount = (s) => advising?.statuses?.find((x) => x.status === s)?.count ?? 0;
  const total = advising?.students ?? 0;
  const processed = statusCount('Processed');
  const inReview = statusCount('Ready for Student Review');
  const notStarted = statusCount('Not Started');
  const working = Math.max(0, total - processed - inReview - notStarted);
  const inGroup = Math.max(0, allNormal - noGroup.total);
  // group swaps of normal students (req 122): the open ones and the completed ones
  const normal = swaps?.summary?.byStudentType?.find((g) => g.studentType === 'normal');
  const swapCount = (s) => normal?.statuses?.find((x) => x.status === s)?.count ?? 0;
  const swapsOpen = swapCount('Swap Request Open');
  const swapsDone = swapCount('Swap Completed');
  const bar = [
    { key: 'done', n: processed, label: 'processed' },
    { key: 'review', n: inReview, label: 'in student review' },
    { key: 'work', n: working, label: 'in progress' },
    { key: 'none', n: notStarted, label: 'not started' },
  ];

  // ---- needs your attention
  const requestRows = inbox
    .filter((q) => q.n > 0)
    .sort((a, b) => (a.oldest ?? Infinity) - (b.oldest ?? Infinity))
    .map((q) => ({
      key: q.id,
      n: q.n,
      title: q.label,
      sub: q.desc,
      age: q.oldest ? { days: daysAgo(q.oldest), since: q.oldest, late: daysAgo(q.oldest) >= 7 } : null,
      action: 'Review',
      to: q.to,
    }));
  const openRequests = requestRows.reduce((n, r) => n + r.n, 0);

  const drafts = (work.summary?.byAdvisor ?? [])
    .filter((g) => g.advisor)
    .map((g) => ({ name: g.advisor.fullName, n: g.statuses.find((s) => s.status === 'Draft')?.count ?? 0 }))
    .filter((d) => d.n > 0)
    .sort((a, b) => b.n - a.n);
  const draftTotal = drafts.reduce((n, d) => n + d.n, 0);
  const over = advisors.filter((a) => a.assignedCount > CAPACITY).sort((a, b) => b.assignedCount - a.assignedCount);

  const assignRows = [
    noAdvisor.total > 0 && {
      key: 'no-advisor',
      n: noAdvisor.total,
      title: noAdvisor.total === 1 ? 'Advising student, no advisor' : 'Advising students, no advisor',
      hint: `Can't start a schedule · ${cohorts(noAdvisor.items)}`,
      due: advisingDate,
      action: 'Assign',
      to: '/students?type=advising&advisor=none',
    },
    noGroup.total > 0 && {
      key: 'no-group',
      n: noGroup.total,
      title: noGroup.total === 1 ? 'Normal student, no study group' : 'Normal students, no study group',
      hint: `No schedule until placed · ${cohorts(noGroup.items)}`,
      action: 'Assign',
      to: '/student-groups?tab=none',
    },
  ].filter(Boolean);
  const assignTotal = assignRows.reduce((n, r) => n + r.n, 0);

  const followRows = [
    swapsOpen + swapsDone > 0 && {
      key: 'swaps',
      n: swapsOpen + swapsDone,
      title: swapsOpen + swapsDone === 1 ? 'Group swap' : 'Group swaps',
      sub: `${swapsOpen} open · ${swapsDone} completed`,
      action: 'See swaps',
      to: '/students?type=normal&status=Swap+Request+Open%2CSwap+Completed',
    },
    draftTotal > 0 && {
      key: 'drafts',
      n: draftTotal,
      title: draftTotal === 1 ? 'Draft not sent to the student' : 'Drafts not sent to students',
      hint: drafts.every((d) => d.n === 1) ? `${names(drafts.map((d) => d.name))} · one each` : names(drafts.map((d) => `${d.name} ${d.n}`)),
      due: advisingDate,
      action: 'See drafts',
      to: '/advising-scheduling',
    },
    over.length > 0 && {
      key: 'capacity',
      n: over.length,
      title: over.length === 1 ? 'Advisor over capacity' : 'Advisors over capacity',
      sub: `${names(over.map((a) => `${a.fullName} ${a.assignedCount}`))} · more than ${CAPACITY} students`,
      action: 'Rebalance',
      to: '/advisors',
    },
  ].filter(Boolean);

  const itemCount = requestRows.length + assignRows.length + followRows.length;
  const hasRight = assignRows.length > 0 || followRows.length > 0;
  return (
    <div className="cd">
      {/* 1. the band: welcome, term, bell, and the dates as a timeline */}
      <header className="cd-band">
        <div className="cd-band__top">
          <div>
            <h1>{user?.fullName ? `Welcome, ${user.fullName}` : 'Welcome'}</h1>
            <p className="cd-band__term">
              <b>{term ? `${term.season} ${term.academicYear}` : 'No current term'}</b>
            </p>
          </div>
          <div className="cd-band__side">
            <PageHeaderExtra />
            <Link to="/notifications" className="cd-bell" aria-label={unread ? `Notifications, ${unread} unread` : 'Notifications'}>
              <Icon name="bell" size={17} />
              {unread > 0 && <span className="cd-bell__dot" />}
            </Link>
          </div>
        </div>
        <Timeline
          points={[
            {
              key: 'reminder',
              label: 'Reminder to advisors',
              date: reminderOn,
              tone: 'plain',
              hint: reminderBefore ? `Advisors with open schedules get the reminder automatically, ${plural(reminderBefore, 'day')} before the deadline` : undefined,
            },
            { key: 'advising', label: sameDay ? 'Advising + swap deadline' : 'Advising deadline', date: advisingDate, tone: 'deadline' },
            ...(sameDay ? [] : [{ key: 'swap', label: 'Swap deadline', date: swapDate, tone: 'deadline' }]),
            { key: 'teaching', label: 'Teaching ends', date: term?.teachingEnd, tone: 'plain' },
          ]}
        />
      </header>

      {/* 2. where things stand */}
      <div className="cd-stand">
        <section className="cd-stand__col" aria-label="Advising schedules">
          <div className="cd-stand__line">
            <span>
              <strong>{processed}</strong> of {total} advising schedules processed
            </span>
          </div>
          <span className="cd-bar" role="img" aria-label={bar.map((b) => `${b.n} ${b.label}`).join(', ')}>
            {bar
              .filter((b) => b.n > 0)
              .map((b) => (
                <span key={b.key} className={`is-${b.key}`} style={{ flexGrow: b.n }} />
              ))}
          </span>
          <span className="cd-legend">
            {bar
              .filter((b) => b.n > 0)
              .map((b) => (
                <span key={b.key} className={`is-${b.key}`}>
                  {b.n} {b.label}
                </span>
              ))}
          </span>
        </section>
        <section className="cd-stand__col" aria-label="Normal students">
          <div className="cd-stand__line">
            <span>
              <strong>{inGroup}</strong> of {allNormal} normal students in a group
            </span>
          </div>
          <span className="cd-bar" role="img" aria-label={`${inGroup} of ${allNormal} normal students are in a group`}>
            <span className="is-teal" style={{ flexGrow: inGroup }} />
            <span className="is-none" style={{ flexGrow: Math.max(0, allNormal - inGroup) }} />
          </span>
        </section>
      </div>

      {/* 3. needs your attention */}
      <section className="cd-attn" aria-labelledby="cd-attn-title">
        <div className="cd-attn__head">
          <h2 id="cd-attn-title">Needs your attention</h2>
          {itemCount > 0 && <span>{plural(itemCount, 'item')} · oldest first</span>}
        </div>
        {itemCount === 0 ? (
          <div className="cd-attn__empty">
            <AllClear text="Nothing is waiting on you today" link={{ label: 'Pending work ›', to: '/pending-work' }} />
          </div>
        ) : (
          <div className="cd-attn__cols">
            {requestRows.length > 0 && (
              <div className="cd-attn__col">
                <Group title="Decide" aside={<span className="cd-chip is-purple">{plural(openRequests, 'open request')}</span>} rows={requestRows} />
              </div>
            )}
            {hasRight && (
              <div className="cd-attn__col">
                <Group title="Assign" aside={<span className="cd-chip is-purple">{plural(assignTotal, 'student')}</span>} rows={assignRows} />
                <Group title="Follow up" rows={followRows} />
              </div>
            )}
          </div>
        )}
      </section>
    </div>
  );
}
