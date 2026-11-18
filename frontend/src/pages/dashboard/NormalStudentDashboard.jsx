import { Link } from 'react-router-dom';
import { Badge, Card, EmptyState, Icon, PageHeader, StatusBadge, Tag } from '../../components/ui';
import api from '../../api/client';
import { GUC_SLOTS } from '../../constants/enums';
import { TYPE_LABELS, buildWeek, daysOff, groupCode } from '../../modules/m09-schedules/myWeek';
import useLoad from './useLoad';
import { CardState, daysLeft } from './widgets';
import './normal-dashboard.css';

/**
 * Normal student Home (journeys 01-02):
 *  - Today: the day's classes as a timeline (done / now / next with "starts in N min"), free slots in between
 *  - Whole-schedule swap: days left before the swap deadline, requests that want my group, my open request
 *  - This term: courses, credit hours, day off
 *  - Quick actions: download / print, calendar sync, unread notifications
 * Every card loads on its own (useLoad), so one failing API only affects its card.
 */

const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const DAY = 24 * 60 * 60 * 1000;

export const greeting = (now) => {
  const h = now.getHours();
  if (h < 12) return 'Good morning';
  if (h < 18) return 'Good afternoon';
  return 'Good evening';
};
const toMinutes = (hhmm) => {
  const [h, m] = String(hhmm).split(':').map(Number);
  return h * 60 + m;
};
const inText = (minutes) => {
  if (minutes < 60) return `${minutes} min`;
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return m ? `${h} h ${m} min` : `${h} h`;
};
const shortDate = (d) => new Date(d).toLocaleDateString('en-GB', { timeZone: 'UTC', day: 'numeric', month: 'short' });

/** "Sunday 15 Nov 2026 · Week 6 of 14" (the week only during the teaching period). */
export function dateLine(now, term) {
  const date = now.toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'short', year: 'numeric' });
  if (!term?.teachingStart || !term?.teachingEnd) return date;
  const start = new Date(term.teachingStart).getTime();
  const end = new Date(term.teachingEnd).getTime();
  if (now.getTime() < start || now.getTime() > end + DAY) return date;
  const week = Math.floor((now.getTime() - start) / (7 * DAY)) + 1;
  const weeks = Math.ceil((end - start + DAY) / (7 * DAY));
  return `${date} · Week ${week} of ${weeks}`;
}

/**
 * Today's timeline: every class (done, now or next) and the free slots between the first and last class
 * (consecutive free slots are one row: "Nothing until 15:45").
 */
function todayTimeline(sessions, now) {
  const minutes = now.getHours() * 60 + now.getMinutes();
  const classes = sessions.map((s) => ({ ...s, start: toMinutes(s.startTime), end: toMinutes(s.endTime) }));
  const current = classes.find((c) => c.start <= minutes && minutes < c.end);
  const next = current ? null : classes.find((c) => c.start > minutes);

  const rows = [];
  const first = Math.min(...classes.map((c) => c.slotIndex));
  const last = Math.max(...classes.map((c) => c.slotIndex));
  for (let i = first; i <= last; i++) {
    const here = classes.filter((c) => c.slotIndex === i);
    if (here.length) {
      here.forEach((c) =>
        rows.push({
          kind: 'class',
          key: c.key,
          time: c.startTime,
          c,
          state: c === current ? 'now' : c === next ? 'next' : c.end <= minutes ? 'done' : 'later',
        })
      );
    } else if (rows.at(-1)?.kind !== 'free') {
      // the first of a run of free slots: "nothing until" the next class
      const until = classes.filter((c) => c.slotIndex > i).sort((a, b) => a.start - b.start)[0];
      rows.push({ kind: 'free', key: `free-${i}`, time: GUC_SLOTS[i].start, until: until?.startTime });
    }
  }
  return { rows, current, next, minutes };
}

export default function NormalStudentDashboard({ user }) {
  const now = new Date();
  const schedule = useLoad(() => api.get('/schedules/me').then((r) => r.data.data), []);
  const termInfo = useLoad(() => api.get('/catalogue/terms/current').then((r) => r.data), []);
  const swaps = useLoad(() => api.get('/templates/swap-requests/me').then((r) => r.data), []);
  const offers = useLoad(() => api.get('/templates/swap-requests/available').then((r) => r.data.items?.length ?? 0), []);
  const unread = useLoad(() => api.get('/notifications/unread-count').then((r) => r.data.unreadCount ?? 0), []);

  const firstName = (user?.fullName ?? '').split(/\s+/)[0];
  const status = user?.student?.workflow?.status;
  const studyGroup = user?.student?.studyGroup;

  return (
    <div className="nsd">
      <PageHeader
        title={`${greeting(now)}, ${firstName}`}
        subtitle={dateLine(now, termInfo.data?.term)}
        unread={unread.data ?? 0}
        actions={
          <div className="nsd-head__chips">
            {status && <StatusBadge status={status} />}
            {studyGroup && <Tag>Group {studyGroup}</Tag>}
          </div>
        }
      />

      <div className="nsd-grid">
        <TodayCard schedule={schedule} now={now} />
        <div className="nsd-side">
          <SwapCard termInfo={termInfo} swaps={swaps} offers={offers.data ?? 0} />
          <TermStats schedule={schedule} />
          <QuickActions unread={unread.data} processed={schedule.data?.status === 'processed'} />
        </div>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ Today */

function TodayCard({ schedule, now }) {
  const today = WEEKDAYS[now.getDay()];
  const week = buildWeek(schedule.data);
  const todays = week.sessions.filter((s) => s.day === today);
  const { rows } = todays.length ? todayTimeline(todays, now) : { rows: [] };

  return (
    <Card className="nsd-card nsd-today">
      <div className="nsd-card__head">
        <h2 className="nsd-card__title">Today</h2>
        <Link to="/my-schedule" className="nsd-link">
          Open my week
        </Link>
      </div>
      <CardState loading={schedule.loading} error={schedule.error}>
        {!schedule.data ? (
          <EmptyState icon="calendar" title="No schedule assigned yet" description="Your classes appear here once the coordinator assigns you to a study group." />
        ) : today === 'Friday' ? (
          <EmptyState icon="moon" title="It's Friday" description="No classes today. Enjoy your weekend." />
        ) : rows.length === 0 ? (
          <EmptyState icon="moon" title="No classes today" description="Today is your day off." />
        ) : (
          <ol className="nsd-timeline">
            {rows.map((r) =>
              r.kind === 'free' ? (
                <li key={r.key} className="nsd-tl is-free">
                  <span className="nsd-tl__time">{r.time}</span>
                  <span className="nsd-tl__dot" aria-hidden="true" />
                  <span className="nsd-tl__body">
                    <span className="nsd-tl__title">Free slot</span>
                    <span className="nsd-tl__meta">{r.until ? `Nothing until ${r.until}` : 'Nothing after this'}</span>
                  </span>
                </li>
              ) : (
                <ClassRow key={r.key} row={r} now={now} />
              )
            )}
          </ol>
        )}
      </CardState>
    </Card>
  );
}

function ClassRow({ row, now }) {
  const { c, state } = row;
  const minutes = now.getHours() * 60 + now.getMinutes();
  const meta = [
    `${TYPE_LABELS[c.type]} ${groupCode(c.type, c.groupNumber)}`.trim(),
    c.room,
    c.instructor && c.instructor !== 'TBA' ? c.instructor : null,
    state === 'done' ? 'done' : state === 'next' ? `starts in ${inText(c.start - minutes)}` : state === 'now' ? `until ${c.endTime}` : null,
  ]
    .filter(Boolean)
    .join(' · ');
  return (
    <li className={`nsd-tl is-${state}`} aria-current={state === 'now' ? 'time' : undefined}>
      <span className="nsd-tl__time">{row.time}</span>
      <span className="nsd-tl__dot" aria-hidden="true" />
      <span className="nsd-tl__body">
        <span className="nsd-tl__title">
          {c.code} · {c.name}
        </span>
        <span className="nsd-tl__meta">{meta}</span>
      </span>
      {(state === 'next' || state === 'now') && (
        <Badge tone={state === 'now' ? 'success' : 'info'}>{state === 'now' ? 'Now' : 'Next'}</Badge>
      )}
    </li>
  );
}

/* ------------------------------------------------------------------ Whole-schedule swap (reqs 34-39) */

function SwapCard({ termInfo, swaps, offers }) {
  const deadline = termInfo.data?.swapDeadline;
  const open = termInfo.data?.swapOpen;
  const left = daysLeft(deadline);
  const myOpen = swaps.data?.items?.find((r) => r.status === 'Open');
  const groups = (list) => list.map((g) => g.studyGroup).join(' or ');

  let text = 'Move your whole schedule to another group with exactly the same courses.';
  if (myOpen) text = `Your request to move to ${groups(myOpen.desiredGroups)} is open. A student in one of those groups can take it.`;
  else if (offers > 0) text = `${offers} ${offers === 1 ? 'student in another group wants' : 'students in other groups want'} your group. You can take their place in one step.`;
  if (deadline && !open) text = 'The swap period is over. Your group stays as it is this term.';

  return (
    <div className="nsd-swap">
      <div className="nsd-swap__top">
        <span className="nsd-swap__eyebrow">Whole-schedule swap</span>
        {deadline && <span className="nsd-swap__pill">{open ? `Closes ${shortDate(deadline)}` : `Closed ${shortDate(deadline)}`}</span>}
      </div>
      <CardState loading={termInfo.loading} error={termInfo.error}>
        <p className="nsd-swap__big">
          {!deadline ? 'No swap period' : !open ? 'Swaps closed' : left <= 1 ? 'Closes today' : `${left} days left`}
        </p>
        <p className="nsd-swap__text">{text}</p>
        {open && (
          <div className="nsd-swap__actions">
            {offers > 0 && (
              <Link to="/swap-groups?tab=open" className="nsd-swap__btn is-primary">
                See {offers} open {offers === 1 ? 'request' : 'requests'}
              </Link>
            )}
            <Link to={myOpen ? '/swap-groups?tab=open' : '/swap-groups'} className="nsd-swap__btn">
              {myOpen ? 'View my request' : 'Ask to swap'}
            </Link>
          </div>
        )}
      </CardState>
    </div>
  );
}

/* ------------------------------------------------------------------ This term */

function TermStats({ schedule }) {
  const week = buildWeek(schedule.data);
  const hours = week.courses.reduce((sum, c) => sum + (c.credits || 0), 0);
  const off = daysOff(week.sessions).map((d) => d.slice(0, 3));
  return (
    <Card className="nsd-card">
      <div className="nsd-card__head">
        <h2 className="nsd-card__title">This term</h2>
        <Link to="/my-schedule" className="nsd-link">
          Registered courses
        </Link>
      </div>
      <CardState loading={schedule.loading} error={schedule.error}>
        <div className="nsd-stats">
          <Stat value={schedule.data ? week.courses.length : '—'} label="courses" />
          <Stat value={schedule.data ? `${hours} h` : '—'} label="credit hours" />
          <Stat value={schedule.data ? (off.length ? off.join(', ') : 'None') : '—'} label={off.length > 1 ? 'days off' : 'day off'} />
        </div>
      </CardState>
    </Card>
  );
}

function Stat({ value, label }) {
  return (
    <div className="nsd-stat">
      <span className="nsd-stat__value">{value}</span>
      <span className="nsd-stat__label">{label}</span>
    </div>
  );
}

/* ------------------------------------------------------------------ Quick actions */

function QuickActions({ unread, processed }) {
  const items = [
    processed && { to: '/my-schedule', icon: 'download', label: 'Download or print my schedule' },
    processed && { to: '/my-schedule?calendar=open', icon: 'upDown', label: 'Sync to Google Calendar' }, // opens the sync pop-up
    {
      to: '/notifications',
      icon: 'bell',
      label: unread ? `${unread} unread notification${unread === 1 ? '' : 's'}` : 'No unread notifications',
    },
  ].filter(Boolean);
  return (
    <Card className="nsd-card">
      <h2 className="nsd-card__title">Quick actions</h2>
      <ul className="nsd-actions">
        {items.map((a) => (
          <li key={a.label}>
            <Link to={a.to} className="nsd-action">
              <Icon name={a.icon} size={16} />
              <span>{a.label}</span>
              <Icon name="chevRight" size={14} />
            </Link>
          </li>
        ))}
      </ul>
    </Card>
  );
}
