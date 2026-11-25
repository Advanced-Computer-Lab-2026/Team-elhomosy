import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Alert, Icon } from '../../components/ui';
import api, { errorMessage } from '../../api/client';
import { AllClear, HomeCard, HomeSkeleton, Pill, dayMonth, daysUntil, plural, todayLong } from './HomeParts';
import './coordinator-dashboard.css';

/**
 * Coordinator Home ("today" focus), in ONE card:
 *   1. Header: the term + "Advising open" + today's date on the left, the term's dates as a small timeline in the
 *      middle (Today → next reminder to advisors → advising / swap deadline → teaching ends), the bell on the right.
 *   2. Where things stand (no actions): advising schedules by status (one bar), advisors, normal students in a group.
 *   3. Needs attention, one white panel in two columns, one row per KIND of work (never one row per student, so it
 *      stays short however many students there are):
 *        left   Requests to review   one row per inbox: how many, how long the oldest has waited (oldest first)
 *        right  Advising students    no advisor yet · drafts not sent · advisors over capacity
 *               Normal students      not in a study group yet
 * Each number appears once. Groups with nothing to do are hidden.
 */

const CAPACITY = 15; // more advising students than this is "over capacity"
const DAY = 24 * 60 * 60 * 1000;

// The Coordinator's decision inboxes: what still waits for a decision, and where it opens
const INBOXES = [
  { id: 'removals', label: 'Mandatory-course removals', url: '/schedules/removal-requests', params: { status: 'Pending' }, to: '/removal-requests' },
  { id: 'slot', label: 'Slot changes', url: '/advisors/slot-change-requests', params: { status: 'pending' }, to: '/slot-change-requests' },
  { id: 'extra', label: 'Extra hours', url: '/templates/extra-hours', params: { decision: 'pending' }, to: '/extra-hours-requests' },
  { id: 'plans', label: 'Graduation plans', url: '/academic/graduation-plans', params: { status: 'Submitted' }, to: '/graduation-plans' },
  { id: 'exams', label: 'Exit exams', url: '/academic/exit-exams', params: { status: 'Pending' }, to: '/exit-exams' },
];

const sentAt = (r) => r.createdAt ?? r.submittedAt ?? r.requestedAt ?? null;
const daysAgo = (d) => Math.max(0, Math.floor((Date.now() - new Date(d).getTime()) / DAY));
const cohortOf = (s) => `${s.major === 'UNDECLARED' ? 'Undeclared' : s.major ?? ''} ${s.currentSemester ?? s.semester ?? ''}`.trim();
/** "CS 7 ×5 · CS 5 ×3 · DMET 3", the biggest groups first, at most `max` of them */
function cohorts(items, max = 4) {
  const counts = items.reduce((acc, s) => acc.set(cohortOf(s), (acc.get(cohortOf(s)) ?? 0) + 1), new Map());
  const list = [...counts].sort((a, b) => b[1] - a[1]);
  const shown = list.slice(0, max).map(([k, n]) => (n > 1 ? `${k} ×${n}` : k));
  return list.length > max ? `${shown.join(' · ')} · +${list.length - max} more` : shown.join(' · ');
}
/** "A, B, C +2" */
const names = (list, max = 3) => (list.length > max ? `${list.slice(0, max).join(', ')} +${list.length - max}` : list.join(', '));

async function loadHome() {
  let current = null;
  try {
    current = (await api.get('/catalogue/terms/current')).data;
  } catch (err) {
    if (err?.response?.status !== 404) throw err;
  }
  const soft = (p, fallback = null) => p.catch(() => fallback);
  const [inbox, work, noAdvisor, advisors, noGroup, allNormal, reminders, unread] = await Promise.all([
    Promise.all(
      INBOXES.map((q) =>
        soft(
          api.get(q.url, { params: { ...q.params, limit: 100 } }).then((r) => {
            const dates = (r.data.items ?? []).map(sentAt).filter(Boolean).map((d) => new Date(d).getTime());
            return { ...q, n: r.data.total ?? 0, oldest: dates.length ? Math.min(...dates) : null };
          }),
          { ...q, n: 0, oldest: null }
        )
      )
    ),
    api.get('/auth/pending-work', { params: { studentType: 'advising', limit: 1 } }).then((r) => r.data),
    soft(api.get('/auth/pending-work', { params: { studentType: 'advising', advisor: 'none', limit: 100 } }).then((r) => r.data), { items: [], total: 0 }),
    soft(api.get('/advisors', { params: { inSystem: 'true', limit: 100 } }).then((r) => r.data.items ?? []), []),
    soft(api.get('/templates/students', { params: { group: 'none', limit: 100 } }).then((r) => r.data), { items: [], total: 0 }),
    soft(api.get('/templates/students', { params: { limit: 1 } }).then((r) => r.data.total ?? 0), 0),
    soft(api.get('/notifications/deadline-reminders', { params: { limit: 1 } }).then((r) => r.data)),
    soft(api.get('/notifications/unread-count').then((r) => r.data.unreadCount ?? 0), 0),
  ]);
  return { current, inbox, work, noAdvisor, advisors, noGroup, allNormal, reminders, unread };
}

/* ------------------------------------------------------------------ the dates as a timeline */

/** points: [{ key, label, date, tone: 'today' | 'deadline' | 'plain' }], placed by date from today to the last one */
function DateLine({ points, note }) {
  const now = Date.now();
  const shown = points.filter((p) => p.date && new Date(p.date).getTime() >= now - DAY).sort((a, b) => new Date(a.date) - new Date(b.date));
  if (!shown.length) return <div className="cd-line" />;
  const end = new Date(shown[shown.length - 1].date).getTime();
  const span = Math.max(DAY, end - now);
  // place by date, but keep at least ~18% between points so labels never collide
  const raw = shown.map((p) => Math.min(100, Math.max(0, ((new Date(p.date).getTime() - now) / span) * 100)));
  const pos = [];
  raw.forEach((x, i) => pos.push(i === 0 ? Math.max(x, 0) : Math.max(x, pos[i - 1] + 18)));
  const over = Math.max(0, pos[pos.length - 1] - 100);
  const scaled = pos.map((x) => (over ? x * (100 / pos[pos.length - 1]) : x));

  return (
    <div className="cd-line">
      <div className="cd-line__track">
        <span className="cd-line__rail" />
        <span className="cd-line__point is-today" style={{ left: 0 }}>
          <i />
          <b>Today</b>
        </span>
        {shown.map((p, i) => {
          const left = Math.max(scaled[i], 14);
          const days = daysUntil(p.date);
          return (
            <span key={p.key} className={`cd-line__point is-${p.tone}${left > 88 ? ' is-end' : ''}`} style={{ left: `${left}%` }}>
              <span className="cd-line__label">
                <b>{p.label}</b>
                <span>
                  {dayMonth(p.date)} · {days === 0 ? 'today' : plural(days, 'day')}
                </span>
              </span>
              <i />
            </span>
          );
        })}
      </div>
      {note && <p className="cd-line__note">{note}</p>}
    </div>
  );
}

/* ------------------------------------------------------------------ needs attention */

function Group({ title, hint, tone, rows }) {
  if (!rows.length) return null;
  return (
    <>
      <div className="cd-group">
        <span className={`cd-dot is-${tone}`} aria-hidden="true" />
        <b>{title}</b>
        <span>{hint}</span>
      </div>
      <ul className="cd-rows">
        {rows.map((r) => (
          <li key={r.key} className="cd-row">
            <b className="cd-row__n">{r.n}</b>
            <span className="cd-row__text">
              <b>{r.title}</b>
              <span>{r.sub}</span>
            </span>
            <Link to={r.to} className="cd-row__go">
              {r.action}
            </Link>
          </li>
        ))}
      </ul>
    </>
  );
}

export default function CoordinatorDashboard() {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    let alive = true;
    loadHome()
      .then((d) => alive && setData(d))
      .catch((err) => alive && setError(errorMessage(err)));
    return () => {
      alive = false;
    };
  }, []);

  if (error) {
    return (
      <HomeCard>
        <Alert tone="danger" title="Could not load your Home">
          {error}
        </Alert>
      </HomeCard>
    );
  }
  if (!data) {
    return (
      <HomeCard busy>
        <HomeSkeleton />
      </HomeCard>
    );
  }

  const { current, inbox, work, noAdvisor, advisors, noGroup, allNormal, reminders, unread } = data;
  const term = current?.term ?? null;
  const advisingDate = current?.advisingDeadline ?? term?.advisingDeadline ?? null;
  const swapDate = current?.swapDeadline ?? term?.swapDeadline ?? null;
  const advisingOpen = advisingDate ? daysUntil(advisingDate) !== null : false;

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
  const assignedSum = advisors.reduce((n, a) => n + (a.assignedCount ?? 0), 0);
  const inGroup = Math.max(0, allNormal - noGroup.total);
  const bar = [
    { key: 'done', n: processed },
    { key: 'review', n: inReview, label: 'in student review' },
    { key: 'work', n: working, label: 'in progress' },
    { key: 'none', n: notStarted, label: 'not started' },
  ];

  // ---- needs attention
  const requestRows = inbox
    .filter((q) => q.n > 0)
    .sort((a, b) => (a.oldest ?? Infinity) - (b.oldest ?? Infinity))
    .map((q) => ({
      key: q.id,
      n: q.n,
      title: q.label,
      sub: q.oldest ? (
        <>
          Oldest waiting <em className={daysAgo(q.oldest) >= 7 ? 'is-late' : ''}>{plural(daysAgo(q.oldest), 'day')}</em> · since {dayMonth(q.oldest)}
        </>
      ) : (
        'Waiting for your decision'
      ),
      action: 'Review',
      to: q.to,
    }));

  const drafts = (work.summary?.byAdvisor ?? [])
    .filter((g) => g.advisor)
    .map((g) => ({ name: g.advisor.fullName, n: g.statuses.find((s) => s.status === 'Draft')?.count ?? 0 }))
    .filter((d) => d.n > 0)
    .sort((a, b) => b.n - a.n);
  const draftTotal = drafts.reduce((n, d) => n + d.n, 0);
  const over = advisors.filter((a) => a.assignedCount > CAPACITY).sort((a, b) => b.assignedCount - a.assignedCount);

  const advisingRows = [
    noAdvisor.total > 0 && {
      key: 'no-advisor',
      n: noAdvisor.total,
      title: noAdvisor.total === 1 ? 'Student without an advisor' : 'Students without an advisor',
      sub: `Can't start a schedule · ${cohorts(noAdvisor.items)}`,
      action: 'Assign',
      to: '/students?type=advising&advisor=none',
    },
    draftTotal > 0 && {
      key: 'drafts',
      n: draftTotal,
      title: draftTotal === 1 ? 'Draft not sent to the student' : 'Drafts not sent to students',
      sub: drafts.every((d) => d.n === 1) ? `${names(drafts.map((d) => d.name))} · one each` : names(drafts.map((d) => `${d.name} ${d.n}`)),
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

  const normalRows = [
    noGroup.total > 0 && {
      key: 'no-group',
      n: noGroup.total,
      title: noGroup.total === 1 ? 'Student without a study group' : 'Students without a study group',
      sub: `No schedule until placed · ${cohorts(noGroup.items)}`,
      action: 'Assign',
      to: '/student-groups?tab=none',
    },
  ].filter(Boolean);

  const itemCount = requestRows.length + advisingRows.length + normalRows.length;

  return (
    <HomeCard fill>
      <div className="cd">
        {/* 1. header: term · dates as a timeline · bell */}
        <header className="cd-head">
          <div className="cd-head__term">
            <div className="cd-head__title">
              <h1>{term ? `${term.season} ${term.academicYear}` : 'No current term'}</h1>
              {term && (advisingOpen ? <Pill tone="accent">Advising open</Pill> : <Pill tone="neutral">Advising closed</Pill>)}
            </div>
            <p>{todayLong()}</p>
          </div>
          <DateLine
            points={[
              { key: 'reminder', label: 'Reminder to advisors', date: reminderOn, tone: 'plain' },
              { key: 'advising', label: sameDay ? 'Advising + swap deadline' : 'Advising deadline', date: advisingDate, tone: 'deadline' },
              ...(sameDay ? [] : [{ key: 'swap', label: 'Swap deadline', date: swapDate, tone: 'deadline' }]),
              { key: 'teaching', label: 'Teaching ends', date: term?.teachingEnd, tone: 'plain' },
            ]}
            note={reminderBefore ? `Advisors with open schedules get the reminder automatically, ${plural(reminderBefore, 'day')} before the deadline` : null}
          />
          <Link to="/notifications" className="ot-bell" aria-label={unread ? `Notifications, ${unread} unread` : 'Notifications'}>
            <Icon name="bell" size={17} />
            {unread > 0 && <span className="ot-bell__dot" />}
          </Link>
        </header>

        {/* 2. where things stand */}
        <dl className="cd-stand">
          <div className="cd-stand__col is-wide">
            <dt>Advising schedules</dt>
            <dd>
              <span className="cd-stand__value">
                <strong>{processed}</strong> of {total} processed
              </span>
              <span className="cd-bar" role="img" aria-label={bar.map((b) => `${b.n} ${b.label ?? 'processed'}`).join(', ')}>
                {bar
                  .filter((b) => b.n > 0)
                  .map((b) => (
                    <span key={b.key} className={`is-${b.key}`} style={{ flexGrow: b.n }} />
                  ))}
              </span>
              <span className="cd-legend">
                {bar
                  .filter((b) => b.label && b.n > 0)
                  .map((b) => (
                    <span key={b.key}>
                      <i className={`is-${b.key}`} />
                      {b.n} {b.label}
                    </span>
                  ))}
              </span>
            </dd>
          </div>
          <div className="cd-stand__col">
            <dt>Advisors</dt>
            <dd>
              <span className="cd-stand__value">
                <strong>{advisors.length}</strong> {advisors.length === 1 ? 'advisor' : 'advisors'}
              </span>
              <span className="cd-stand__note">
                {advisors.length ? `About ${Math.round(assignedSum / advisors.length)} students each` : 'Add advisors to start advising'}
              </span>
            </dd>
          </div>
          <div className="cd-stand__col">
            <dt>Normal students in a group</dt>
            <dd>
              <span className="cd-stand__value">
                <strong>{inGroup}</strong> of {allNormal}
              </span>
              <span className="cd-stand__note">Schedules come from the group templates</span>
            </dd>
          </div>
        </dl>

        {/* 3. needs attention */}
        <section className="cd-attn" aria-labelledby="cd-attn-title">
          <div className="cd-attn__head">
            <h2 id="cd-attn-title">Needs attention</h2>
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
                  <Group title="Requests to review" hint="Only you can decide these" tone="danger" rows={requestRows} />
                </div>
              )}
              {(advisingRows.length > 0 || normalRows.length > 0) && (
                <div className="cd-attn__col">
                  <Group title="Advising students" hint="Due by the advising deadline" tone="warning" rows={advisingRows} />
                  <Group title="Normal students" hint="Group schedules" tone="neutral" rows={normalRows} />
                </div>
              )}
            </div>
          )}
        </section>
      </div>
    </HomeCard>
  );
}

