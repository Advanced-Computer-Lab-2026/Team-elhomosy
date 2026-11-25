import { Link } from 'react-router-dom';
import { Badge, Card, EmptyState, Icon, PageHeader, StatusBadge } from '../../components/ui';
import api from '../../api/client';
import { DAYS } from '../../constants/enums';
import { TYPE_LABELS, buildWeek, daysOff } from '../../modules/m09-schedules/myWeek';
import useLoad from './useLoad';
import { CardState, daysLeft } from './widgets';
import './normal-dashboard.css';

/**
 * Normal student Home (journeys 01-02). Two columns:
 *  - left:  the term band (semester timeline, this week's classes, credit hours, days off) and the agenda
 *           (the next 3 days that have classes)
 *  - right: one side panel with Coming up (swap deadline, end of teaching, end of term), Latest updates
 *           (the 2 newest notifications) and Quick actions (download / print, calendar sync)
 * Both columns stretch to the same height. Every section loads on its own (useLoad), so one failing API only
 * affects its section.
 */

const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const DAY = 24 * 60 * 60 * 1000;
const WEEK = 7 * DAY;
const AGENDA_DAYS = 3;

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
export const shortDate = (d) => new Date(d).toLocaleDateString('en-GB', { timeZone: 'UTC', day: 'numeric', month: 'short' });
const tileOf = (d) => {
  const date = new Date(d);
  return {
    top: date.toLocaleDateString('en-GB', { timeZone: 'UTC', month: 'short' }).toUpperCase(),
    bottom: date.toLocaleDateString('en-GB', { timeZone: 'UTC', day: 'numeric' }),
  };
};
export const initials = (name = '') =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0].toUpperCase())
    .join('');

/** "3 min ago", "5 h ago", "yesterday", "4 days ago" */
export function ago(date, now = new Date()) {
  const minutes = Math.max(0, Math.round((now - new Date(date)) / 60000));
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours} h ago`;
  const days = Math.round(hours / 24);
  return days === 1 ? 'yesterday' : `${days} days ago`;
}

/** The teaching period in weeks: { week, weeks, weekOf(date) }, or null outside it / without dates. */
function teachingWeeks(now, term) {
  if (!term?.teachingStart || !term?.teachingEnd) return null;
  const start = new Date(term.teachingStart).getTime();
  const end = new Date(term.teachingEnd).getTime();
  if (now.getTime() < start || now.getTime() > end + DAY) return null;
  const weekOf = (d) => Math.floor((new Date(d).getTime() - start) / WEEK) + 1;
  return { week: weekOf(now), weeks: Math.ceil((end - start + DAY) / WEEK), weekOf };
}

/** "Sunday 15 Nov 2026 · Week 6 of 14" (the week only during the teaching period). Kept for other pages. */
export function dateLine(now, term) {
  const date = now.toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'short', year: 'numeric' });
  const t = teachingWeeks(now, term);
  return t ? `${date} · Week ${t.week} of ${t.weeks}` : date;
}

export default function NormalStudentDashboard({ user }) {
  const now = new Date();
  const schedule = useLoad(() => api.get('/schedules/me').then((r) => r.data.data), []);
  const termInfo = useLoad(() => api.get('/catalogue/terms/current').then((r) => r.data), []);
  const swaps = useLoad(() => api.get('/templates/swap-requests/me').then((r) => r.data), []);
  const offers = useLoad(() => api.get('/templates/swap-requests/available').then((r) => r.data.items?.length ?? 0), []);
  const notes = useLoad(() => api.get('/notifications', { params: { limit: 2 } }).then((r) => r.data), []);

  const s = user?.student ?? {};
  const firstName = (user?.fullName ?? '').split(/\s+/)[0];
  const facts = [s.studentId, s.major && s.currentSemester ? `${s.major}, semester ${s.currentSemester}` : s.major, s.studyGroup && `Group ${s.studyGroup}`]
    .filter(Boolean)
    .join(' · ');

  return (
    <div className="nsd">
      <div className="nsd-head">
        <span className="nsd-head__avatar" aria-hidden="true">
          {initials(user?.fullName)}
        </span>
        <PageHeader
          title={`${greeting(now)}, ${firstName}`}
          subtitle={facts}
          unread={notes.data?.unreadCount ?? 0}
          actions={s.workflow?.status ? <StatusBadge status={s.workflow.status} /> : null}
        />
      </div>

      <div className="nsd-layout">
        <div className="nsd-main">
          <TermBand
            termInfo={termInfo}
            now={now}
            marker={termInfo.data?.swapOpen && termInfo.data?.swapDeadline ? { date: termInfo.data.swapDeadline, label: 'Swap closes' } : null}
          >
            <CardState loading={schedule.loading} error={schedule.error}>
              {schedule.data && <WeekStats schedule={schedule.data} user={user} now={now} />}
            </CardState>
          </TermBand>
          <Agenda schedule={schedule} now={now} />
        </div>

        <Card as="aside" className="nsd-panel nsd-side" aria-label="Coming up, updates and quick actions">
          <ComingUp termInfo={termInfo} swaps={swaps} offers={offers.data ?? 0} />
          <LatestUpdates notes={notes} now={now} />
          <QuickActions processed={schedule.data?.status === 'processed'} />
        </Card>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ Term band */

/**
 * The semester band: term name, "Week N of M", one block per teaching week with "You are here" and an optional
 * deadline marker ({ date, label }), then whatever stats the page passes as children. Shared with the advising Home.
 */
export function TermBand({ termInfo, now, marker, children }) {
  const term = termInfo.data?.term;
  const t = teachingWeeks(now, term);
  const deadline = marker?.date;
  const swapWeek = t && deadline ? t.weekOf(deadline) : null;
  const weeks = t ? Array.from({ length: t.weeks }, (_, i) => i + 1) : [];

  return (
    <Card className="nsd-panel nsd-band" aria-label="Term summary">
      <CardState loading={termInfo.loading} error={termInfo.error}>
        <div className="nsd-band__top">
          <div className="nsd-band__title">
            <span className="nsd-band__eyebrow">{term ? `${term.season} ${term.academicYear}` : 'Current term'}</span>
            {t ? (
              <span className="nsd-band__week">
                Week {t.week}
                <span> of {t.weeks}</span>
              </span>
            ) : (
              <span className="nsd-band__week">{term ? 'Outside teaching weeks' : 'No current term'}</span>
            )}
          </div>
          {t && (
            <span className="nsd-band__left">
              <strong>{t.weeks - t.week}</strong> {t.weeks - t.week === 1 ? 'week' : 'weeks'} of classes to go
            </span>
          )}
        </div>

        {t && (
          <div className="nsd-weeks">
            <div className="nsd-weeks__row nsd-weeks__labels" style={{ '--weeks': t.weeks }}>
              {weeks.map((w) => (
                <span key={w}>
                  {w === t.week ? (
                    <span className="nsd-weeks__tag is-now">You are here</span>
                  ) : w === swapWeek ? (
                    <span className="nsd-weeks__tag is-swap">{marker.label}</span>
                  ) : null}
                </span>
              ))}
            </div>
            <div className="nsd-weeks__row" style={{ '--weeks': t.weeks }}>
              {weeks.map((w) => (
                <span
                  key={w}
                  className={`nsd-weeks__cell${w < t.week ? ' is-past' : ''}${w === t.week ? ' is-now' : ''}${w === swapWeek ? ' is-swap' : ''}`}
                  title={`Week ${w}`}
                />
              ))}
            </div>
            <div className="nsd-weeks__legend">
              <span>Week 1</span>
              {swapWeek && <span>{shortDate(deadline)}</span>}
              <span>Week {t.weeks}</span>
            </div>
          </div>
        )}
      </CardState>
      {children}
    </Card>
  );
}

function WeekStats({ schedule, user, now }) {
  const week = buildWeek(schedule);
  const todayIdx = DAYS.indexOf(WEEKDAYS[now.getDay()]); // -1 on Friday: the whole week is behind us
  const minutes = now.getHours() * 60 + now.getMinutes();
  const states = week.sessions.map((x) => {
    if (todayIdx === -1 || x.dayIndex < todayIdx) return 'done';
    if (x.dayIndex > todayIdx) return 'later';
    if (toMinutes(x.endTime) <= minutes) return 'done';
    return toMinutes(x.startTime) <= minutes ? 'now' : 'later';
  });
  const nextIdx = states.includes('now') ? -1 : states.indexOf('later');
  const done = states.filter((x) => x === 'done').length;

  const hours = week.courses.reduce((sum, c) => sum + (c.credits || 0), 0);
  const off = daysOff(week.sessions);

  return (
    <div className="nsd-stats">
      <div className="nsd-stat">
        <span className="nsd-stat__label">This week&apos;s classes</span>
        <div className="nsd-dots">
          {week.sessions.map((x, i) => (
            <span key={x.key} className={`nsd-dot is-${i === nextIdx ? 'next' : states[i]}`} title={`${x.code} · ${x.day} ${x.startTime}`}>
              {states[i] === 'done' && <Icon name="check" size={10} />}
            </span>
          ))}
        </div>
        <span className="nsd-stat__line">
          <strong>
            {done} of {states.length}
          </strong>{' '}
          done
        </span>
      </div>

      <div className="nsd-stat">
        <span className="nsd-stat__label">Credit hours</span>
        <div className="nsd-hours">
          {week.courses.map((c) => (
            <span key={c.id} className={`nsd-hours__part tone-${c.tone}`} style={{ flexGrow: c.credits || 1 }} title={`${c.code} · ${c.name}`}>
              {c.code.split(' ').at(-1)} · {c.credits}h
            </span>
          ))}
        </div>
        <span className="nsd-stat__line">
          <strong>{hours} h</strong>
          {user?.student?.completedHours != null && ` · ${user.student.completedHours} h overall`}
        </span>
      </div>

      <div className="nsd-stat">
        <span className="nsd-stat__label">{off.length === 1 ? 'Day off' : 'Days off'}</span>
        <div className="nsd-days">
          {[...DAYS, 'Friday'].map((d) => (
            <span key={d} className={`nsd-days__day${d === 'Friday' ? ' is-weekend' : off.includes(d) ? ' is-off' : ''}`} title={d}>
              {d.slice(0, 2)}
            </span>
          ))}
        </div>
        <span className="nsd-stat__line">
          <strong>{off.length ? off.join(', ') : 'None'}</strong> + Friday
        </span>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ Agenda: the next 3 days with classes */

function agendaDays(sessions, now) {
  const minutes = now.getHours() * 60 + now.getMinutes();
  const days = [];
  for (let offset = 0; offset < 7 && days.length < AGENDA_DAYS; offset++) {
    const date = new Date(now.getTime() + offset * DAY);
    const todays = sessions.filter((x) => x.day === WEEKDAYS[date.getDay()]);
    if (!todays.length) continue; // days off and Fridays are skipped, so the agenda never shows an empty day
    const label = date.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric' }).replace(',', '');
    days.push({
      key: date.toDateString(),
      title: offset === 0 ? `Today · ${label}` : offset === 1 ? `Tomorrow · ${label}` : label,
      rows: todays.map((x) => {
        let state = 'later';
        if (offset === 0 && toMinutes(x.endTime) <= minutes) state = 'done';
        else if (offset === 0 && toMinutes(x.startTime) <= minutes) state = 'now';
        return { ...x, state, rowKey: `${date.toDateString()}-${x.key}` };
      }),
    });
  }
  // the first class still to come is "Next", unless one is on right now
  const all = days.flatMap((d) => d.rows);
  if (!all.some((r) => r.state === 'now')) {
    const next = all.find((r) => r.state === 'later');
    if (next) next.state = 'next';
  }
  return days;
}

/** The next 3 days that have classes. Shared with the advising Home. */
export function Agenda({ schedule, now }) {
  const week = buildWeek(schedule.data);
  const days = schedule.data ? agendaDays(week.sessions, now) : [];
  const instructorOf = (x) => x.instructor || week.courses.find((c) => c.id === x.courseId)?.instructors?.[0];

  return (
    <Card className="nsd-panel nsd-agenda">
      <div className="nsd-panel__head">
        <h2 className="nsd-panel__title is-big">Agenda</h2>
        <span className="nsd-agenda__hint">
          Next {AGENDA_DAYS} days ·{' '}
          <Link to="/my-schedule" className="nsd-link">
            Full timetable →
          </Link>
        </span>
      </div>
      <CardState loading={schedule.loading} error={schedule.error}>
        {!schedule.data ? (
          <EmptyState icon="calendar" title="No schedule assigned yet" description="Your classes appear here once the coordinator assigns you to a study group." />
        ) : days.length === 0 ? (
          <EmptyState icon="moon" title="No classes coming up" description="Nothing on your timetable for the next week." />
        ) : (
          days.map((d) => (
            <section key={d.key} className="nsd-day">
              <h3 className="nsd-day__title">{d.title}</h3>
              <ol className="nsd-day__list">
                {d.rows.map((x) => {
                  const what = `${x.code} ${TYPE_LABELS[x.type] ?? ''} ${x.groupNumber ?? ''}`.trim();
                  const instructor = instructorOf(x);
                  const meta = [x.name, x.room, instructor && instructor !== 'TBA' ? instructor : null].filter(Boolean).join(' · ');
                  return (
                    <li key={x.rowKey} className={`nsd-row is-${x.state}`} aria-current={x.state === 'now' ? 'time' : undefined}>
                      <span className="nsd-row__time">
                        {x.startTime}–{x.endTime}
                      </span>
                      <span className="nsd-row__body">
                        <span className="nsd-row__title">
                          {what}
                          {x.state === 'done' && x.room ? ` · ${x.room}` : ''}
                        </span>
                        {x.state !== 'done' && <span className="nsd-row__meta">{meta}</span>}
                      </span>
                      {x.state === 'done' && <span className="nsd-row__done">Done</span>}
                      {x.state === 'next' && <span className="nsd-row__badge">Next</span>}
                      {x.state === 'now' && <Badge tone="success">Now</Badge>}
                    </li>
                  );
                })}
              </ol>
            </section>
          ))
        )}
      </CardState>
    </Card>
  );
}

/* ------------------------------------------------------------------ Side panel */

export function DateTile({ date }) {
  const { top, bottom } = tileOf(date);
  return (
    <span className="nsd-tile" aria-hidden="true">
      <span className="nsd-tile__top">{top}</span>
      <span className="nsd-tile__bottom">{bottom}</span>
    </span>
  );
}

/** Swap deadline (reqs 34-39), end of teaching and end of term, all from the current term. */
function ComingUp({ termInfo, swaps, offers }) {
  const term = termInfo.data?.term;
  const deadline = termInfo.data?.swapDeadline;
  const open = termInfo.data?.swapOpen;
  const left = daysLeft(deadline);
  const myOpen = swaps.data?.items?.find((r) => r.status === 'Open');
  const groups = (list) => list.map((g) => g.studyGroup).join(' or ');

  let swapText = 'Move your whole schedule to another group with the same courses.';
  if (myOpen) swapText = `Your request to move to ${groups(myOpen.desiredGroups)} is open.`;
  else if (offers > 0) swapText = `${offers} ${offers === 1 ? 'student wants' : 'students want'} your group.`;
  if (open && left != null) swapText += left <= 1 ? ' Closes today.' : ` ${left} days left.`;

  return (
    <section className="nsd-side__section">
      <h2 className="nsd-panel__title">Coming up</h2>
      <CardState loading={termInfo.loading} error={termInfo.error}>
        {!term ? (
          <p className="nsd-muted">No current term yet.</p>
        ) : (
          <ul className="nsd-events">
            {deadline && (
              <li className="nsd-event">
                <DateTile date={deadline} />
                <span className="nsd-event__body">
                  <span className="nsd-event__title">{open ? 'Swap window closes' : 'Swap window closed'}</span>
                  <span className="nsd-event__meta">{open ? swapText : 'Your group stays as it is this term.'}</span>
                  {open && (
                    <Link to={myOpen || offers > 0 ? '/swap-groups?tab=open' : '/swap-groups'} className="nsd-link nsd-event__link">
                      {myOpen ? 'View my request →' : offers > 0 ? `See ${offers} open ${offers === 1 ? 'request' : 'requests'} →` : 'Ask to swap →'}
                    </Link>
                  )}
                </span>
              </li>
            )}
            <TermEndEvents term={term} />
          </ul>
        )}
      </CardState>
    </section>
  );
}

/** "Last day of classes" and "End of term" rows for a Coming up list. Shared with the advising Home. */
export function TermEndEvents({ term }) {
  return (
    <>
      {term.teachingEnd && (
        <li className="nsd-event">
          <DateTile date={term.teachingEnd} />
          <span className="nsd-event__body">
            <span className="nsd-event__title">Last day of classes</span>
            <span className="nsd-event__meta">Teaching ends {shortDate(term.teachingEnd)}</span>
          </span>
        </li>
      )}
      {term.termEnd && (
        <li className="nsd-event">
          <DateTile date={term.termEnd} />
          <span className="nsd-event__body">
            <span className="nsd-event__title">End of term</span>
            <span className="nsd-event__meta">
              {term.season} {term.academicYear} ends {shortDate(term.termEnd)}
            </span>
          </span>
        </li>
      )}
    </>
  );
}

/** The 2 newest notifications. Shared with the advising Home. */
export function LatestUpdates({ notes, now }) {
  const items = notes.data?.items ?? [];
  return (
    <section className="nsd-side__section">
      <div className="nsd-panel__head">
        <h2 className="nsd-panel__title">Latest updates</h2>
        <Link to="/notifications" className="nsd-link">
          See all
        </Link>
      </div>
      <CardState loading={notes.loading} error={notes.error}>
        {items.length === 0 ? (
          <p className="nsd-muted">No notifications yet.</p>
        ) : (
          <ul className="nsd-updates">
            {items.map((n) => (
              <li key={n._id}>
                <Link to={n.link || '/notifications'} className={`nsd-update${n.isRead ? '' : ' is-unread'}`}>
                  <span className="nsd-update__dot" aria-hidden="true" />
                  <span className="nsd-update__body">
                    <span className="nsd-update__title">{n.title}</span>
                    <span className="nsd-update__meta">{ago(n.createdAt, now)}</span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </CardState>
    </section>
  );
}

function QuickActions({ processed }) {
  const items = [
    { to: '/my-schedule', icon: 'download', label: 'Download or print my schedule' },
    { to: '/my-schedule?calendar=open', icon: 'calendar', label: 'Sync to Google Calendar' }, // opens the sync pop-up
  ];
  return (
    <section className="nsd-side__section">
      <h2 className="nsd-panel__title">Quick actions</h2>
      {processed ? (
        <ul className="nsd-actions">
          {items.map((a) => (
            <li key={a.label}>
              <Link to={a.to} className="nsd-action">
                <Icon name={a.icon} size={16} />
                <span>{a.label}</span>
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <p className="nsd-muted">Download and calendar sync open once your schedule is assigned.</p>
      )}
    </section>
  );
}
