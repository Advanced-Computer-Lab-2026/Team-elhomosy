import { Link } from 'react-router-dom';
import { Badge, Card, EmptyState, PageState } from '../../components/ui';
import { parallel, useApi } from '../../hooks';
import { DAYS } from '../../constants/enums';
import { TYPE_LABELS, buildWeek, daysOff, groupCode } from '../../modules/m09-schedules/myWeek';
import { CardState } from './widgets';
import { HomeSkeleton, dayMonth, plural } from './HomeParts';
import { get, readCurrentTerm, soft } from './homeData';
import { Age, Attention, Bar, Chip, DayTile, Due, HomeGroup, HomeRow, IconTile, Legend, Stand, StandLine, StudentBand } from './StudentHomeParts';
import './normal-dashboard.css';

/**
 * Normal student Home, in the Coordinator Home's style (StudentHomeParts):
 *  1. the teal band: welcome, the term and study group, the bell, the dates (swap deadline, teaching ends, term ends)
 *  2. where things stand: days on campus this week (a day strip) and the term's credit hours per course
 *  3. Needs your attention: Swap groups (requests for my group, my open request) and unread notifications on the
 *     left; the next 3 classes on the right
 * TermBand, Agenda, DateTile, TermEndEvents and LatestUpdates below are kept for the other pages that import them.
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
export const shortDate = (d) => new Date(d).toLocaleDateString('en-GB', { timeZone: 'Africa/Cairo', day: 'numeric', month: 'short', year: 'numeric' });
const tileOf = (d) => {
  const date = new Date(d);
  return {
    top: date.toLocaleDateString('en-GB', { timeZone: 'Africa/Cairo', month: 'short' }).toUpperCase(),
    bottom: date.toLocaleDateString('en-GB', { timeZone: 'Africa/Cairo', day: 'numeric' }),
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
  const date = now.toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'short', year: 'numeric' , timeZone: 'Africa/Cairo' });
  const t = teachingWeeks(now, term);
  return t ? `${date} · Week ${t.week} of ${t.weeks}` : date;
}

/** Five requests, all at once: the term and the schedule (the Home needs them) and the three optional ones. */
function loadHome(signal) {
  return parallel({
    schedule: () => get('/schedules/me', undefined, signal).then((r) => r.data),
    termInfo: () => readCurrentTerm(),
    swaps: () => soft(get('/templates/swap-requests/me', undefined, signal)),
    offers: () => soft(get('/templates/swap-requests/available', undefined, signal).then((r) => r.items ?? [])),
    notes: () => soft(get('/notifications', { limit: 2 }, signal)),
  });
}

export default function NormalStudentDashboard({ user }) {
  const q = useApi(loadHome, [], { cache: 'home:normal-student', ttl: 20000 });
  return (
    <PageState request={q} skeleton={<HomeSkeleton left={2} right={3} />} errorTitle="Could not load your Home">
      {(data) => <NormalStudentHome user={user} data={data} />}
    </PageState>
  );
}

function NormalStudentHome({ user, data }) {
  const now = new Date();
  // the same names as before: each card's data is `<name>.data`
  const of = (value) => ({ data: value });
  const [schedule, termInfo, swaps, offers, notes] = [data.schedule, data.termInfo, data.swaps, data.offers, data.notes].map(of);

  const s = user?.student ?? {};
  const term = termInfo.data?.term ?? null;
  const swapOpen = Boolean(termInfo.data?.swapOpen);
  const swapDeadline = termInfo.data?.swapDeadline ?? term?.swapDeadline ?? null;
  const unread = notes.data?.unreadCount ?? 0;

  // ---- where things stand: this week's days and the term's credit hours (from the processed schedule)
  const week = buildWeek(schedule.data);
  const off = daysOff(week.sessions);
  const hours = week.courses.reduce((sum, c) => sum + (c.credits || 0), 0);

  // ---- needs your attention
  const myOpen = swaps.data?.items?.find((r) => r.status === 'Open');
  const wanting = offers.data ?? [];
  const groupsText = (list) => list.map((g) => g.studyGroup).join(' or ');
  const offerTimes = wanting.map((a) => Date.parse(a.submittedAt)).filter((t) => !Number.isNaN(t));
  const oldestOffer = offerTimes.length ? Math.min(...offerTimes) : null;
  const swapRows = [
    swapOpen && wanting.length > 0 && (
      <HomeRow
        key="offers"
        to="/swap-groups?tab=requests"
        n={wanting.length}
        title={wanting.length === 1 ? 'Request for your group' : 'Requests for your group'}
        sub={`Students in ${[...new Set(wanting.map((a) => a.fromGroup?.studyGroup).filter(Boolean))].join(' and ')} want to swap into ${s.studyGroup ?? 'your group'}`}
        right={oldestOffer ? <Age since={oldestOffer} /> : null}
      />
    ),
    myOpen && (
      <HomeRow
        key="mine"
        to="/swap-groups?tab=mine"
        n={1}
        title="Your open swap request"
        sub={`${myOpen.currentGroup?.studyGroup ?? s.studyGroup ?? ''} → ${groupsText(myOpen.desiredGroups ?? [])} · waiting for a match`}
        right={swapDeadline ? <Due>Closes {dayMonth(swapDeadline)}</Due> : null}
      />
    ),
  ].filter(Boolean);
  const updateRows = unread > 0 ? [<HomeRow key="unread" to="/notifications" n={unread} title={unread === 1 ? 'Unread notification' : 'Unread notifications'} sub={(notes.data?.items ?? []).map((n) => n.title).join(' · ')} />] : [];

  // Updates: a nudge to compare groups while swaps are open and nothing is sent, and a swap that ended in the last 14 days
  const myLast = (swaps.data?.items ?? []).find((r) => r.status !== 'Open');
  const lastAt = myLast && (myLast.completedAt ?? myLast.withdrawnAt ?? myLast.expiredAt ?? myLast.updatedAt);
  const recent = lastAt && Date.now() - new Date(lastAt).getTime() < 14 * DAY;
  if (swapOpen && !myOpen && s.studyGroup && schedule.data) {
    updateRows.push(
      <HomeRow
        key="compare"
        to="/swap-groups?tab=find"
        tile={<IconTile name="swap" />}
        title="Want a different group?"
        sub={`Compare the groups with exactly your courses before swaps close on ${dayMonth(swapDeadline)}`}
        right={swapDeadline ? <Due>Closes {dayMonth(swapDeadline)}</Due> : null}
      />
    );
  }
  if (recent) {
    const to = groupsText(myLast.desiredGroups ?? []);
    const done = myLast.status === 'Completed';
    updateRows.push(
      <HomeRow
        key="lastswap"
        to="/swap-groups?tab=mine"
        tile={<IconTile name={done ? 'checkCircle' : 'swap'} tone={done ? 'teal' : 'plain'} />}
        title={done ? `Swap completed: you are now in ${s.studyGroup ?? to}` : `Swap request ${String(myLast.status).toLowerCase()}`}
        sub={`${myLast.currentGroup?.studyGroup ?? ''} → ${to} · ${dayMonth(lastAt)}`}
      />
    );
  }

  const left =
    swapRows.length || updateRows.length ? (
      <>
        <HomeGroup title="Swap groups" aside={swapRows.length ? <Chip>{swapRows.length} open</Chip> : null}>
          {swapRows}
        </HomeGroup>
        <HomeGroup title="Updates">{updateRows}</HomeGroup>
      </>
    ) : null;
  const right = <NextClasses schedule={schedule.data} now={now} empty="Your classes appear here once you are in a study group." />;

  return (
    <div className="cd sh">
      <StudentBand
        name={user?.fullName}
        unread={unread}
        line={
          <span>
            <b>{term ? `${term.season} ${term.academicYear}` : 'No current term'}</b>
            {s.studyGroup ? ` · Group ${s.studyGroup}` : ''}
          </span>
        }
        points={[
          { key: 'swap', label: swapOpen ? 'Swap deadline' : 'Swaps closed', date: swapDeadline, tone: swapOpen ? 'deadline' : 'plain' },
          { key: 'teaching', label: 'Teaching ends', date: term?.teachingEnd, tone: 'plain' },
          { key: 'end', label: 'Term ends', date: term?.termEnd, tone: 'plain' },
        ]}
      />

      <Stand
        left={{
          label: 'This week',
          node: schedule.data ? (
            <>
              <StandLine big={plural(DAYS.length - off.length, 'day')} rest={`on campus this week${off.length ? ` · ${off.map((d) => d.slice(0, 3)).join(', ')} off` : ''}`} />
              <span className="sh-days" role="img" aria-label={off.length ? `Days off: ${off.join(', ')}` : 'No day off'}>
                {DAYS.map((d) => (
                  <span key={d} className={off.includes(d) ? 'is-off' : undefined}>
                    {d.slice(0, 3)}
                    {off.includes(d) ? ' off' : ''}
                  </span>
                ))}
              </span>
            </>
          ) : (
            <StandLine big="No schedule" rest="yet · it appears once you are in a study group" />
          ),
        }}
        right={{
          label: 'Credit hours',
          node: (
            <>
              <StandLine big={`${hours} h`} rest={`${plural(week.courses.length, 'course')} this term`} />
              {/* one colour per course, the same as on the weekly schedule (tone 1-5 -> student-home.css is-c1..is-c5) */}
              <Bar label={week.courses.map((c) => `${c.code} ${c.credits} h`).join(', ')} parts={week.courses.map((c) => ({ key: c.id, n: c.credits || 1, tone: `c${c.tone}` }))} />
              <Legend items={week.courses.map((c) => ({ key: c.id, label: `${c.code} · ${c.credits} h`, tone: `c${c.tone}` }))} />
            </>
          ),
        }}
      />

      {/* the count is what needs the student (swap rows, unread notifications), not the informational updates */}
      <Attention count={swapRows.length + (unread > 0 ? 1 : 0)} left={left} right={right} />
    </div>
  );
}

/* ------------------------------------------------------------------ Next classes (both student homes) */

/** "Next classes": the next 3 classes still to come, from the next days with classes (a day tile, time and room). */
export function NextClasses({ schedule, now = new Date(), empty }) {
  const week = buildWeek(schedule);
  const upcoming = schedule
    ? agendaDays(week.sessions, now, 4)
        .flatMap((d) => d.rows.map((x) => ({ ...x, date: d.date, offset: d.offset })))
        .filter((x) => x.state !== 'done')
        .slice(0, 3)
    : [];
  const whenText = (o) => (o === 0 ? 'Today' : o === 1 ? 'Tomorrow' : `In ${o} days`);
  return (
    <HomeGroup
      title="Next classes"
      aside={
        <Link to="/my-schedule" className="sh-link">
          Weekly schedule
        </Link>
      }
      empty={schedule ? 'No classes in the coming week.' : empty}
    >
      {upcoming.map((x) => (
        <HomeRow
          key={x.rowKey}
          to="/my-schedule"
          tile={<DayTile date={x.date} />}
          title={`${x.code} ${TYPE_LABELS[x.type] ?? ''} ${x.groupNumber != null ? groupCode(x.type, x.groupNumber) : ''}`.trim()}
          sub={[`${x.startTime}–${x.endTime}`, x.room].filter(Boolean).join(' · ')}
          right={<Due>{x.state === 'now' ? 'Now' : whenText(x.offset)}</Due>}
        />
      ))}
    </HomeGroup>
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

/* ------------------------------------------------------------------ Agenda: the next 3 days with classes */

function agendaDays(sessions, now, count = AGENDA_DAYS) {
  const minutes = now.getHours() * 60 + now.getMinutes();
  const days = [];
  for (let offset = 0; offset < 7 && days.length < count; offset++) {
    const date = new Date(now.getTime() + offset * DAY);
    const todays = sessions.filter((x) => x.day === WEEKDAYS[date.getDay()]);
    if (!todays.length) continue; // days off and Fridays are skipped, so the agenda never shows an empty day
    const label = date.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric' }).replace(',', '');
    days.push({
      key: date.toDateString(),
      date,
      offset,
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
