import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Card, Badge, Button, Icon, Spinner, Alert, EmptyState, useToast } from '../../components/ui';
import api, { errorMessage } from '../../api/client';
import { setPublished } from '../../modules/m07-offerings/api';
import { TYPE_LABEL, sessionRows } from '../../modules/m07-offerings/groupText';
import { DashboardGreeting, daysLeft } from './widgets';
import './admin-dashboard.css';

const DAY = 24 * 60 * 60 * 1000;
const WEEK = 7 * DAY;
const DRAFT_ROWS = 8; // the rest are one click away on the Offerings page

/* ------------------------------------------------------------------ helpers */

const utcDate = (value, opts) => new Date(value).toLocaleDateString('en-GB', { timeZone: 'UTC', ...opts });
const dayMonth = (value) => utcDate(value, { day: 'numeric', month: 'short' });
const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

/** "1 lecture · 4 tutorials · 2 labs" */
const groupsText = (c = {}) =>
  [c.lecture && plural(c.lecture, 'lecture'), c.tutorial && plural(c.tutorial, 'tutorial'), c.lab && plural(c.lab, 'lab')].filter(Boolean).join(' · ') ||
  'No groups yet';

/** Week X of Y of the teaching period, or where today sits outside it. */
function teachingWeek(start, end, now = new Date()) {
  const s = new Date(start).getTime();
  const e = new Date(end).getTime();
  const total = Math.max(1, Math.ceil((e - s + DAY) / WEEK));
  if (now.getTime() < s) return { total, week: 0, label: `Teaching starts ${dayMonth(start)}`, progress: 0 };
  if (now.getTime() > e + DAY) return { total, week: total, label: 'Teaching has ended', progress: 1 };
  const week = Math.min(total, Math.floor((now.getTime() - s) / WEEK) + 1);
  return { total, week, label: `Week ${week} of ${total}`, progress: week / total };
}

/** One key date: "in N days" / "today" / "passed", and whether it is close (30 days or less). */
function keyDate(date) {
  const left = daysLeft(date); // 1 on the day itself (a date stays open for its whole day)
  if (left <= 0) return { when: 'passed', soon: false };
  if (left === 1) return { when: 'today', soon: true };
  const n = left - 1;
  return { when: `in ${plural(n, 'day')}`, soon: n <= 30 };
}

/** "Sun · Slot 2 · C7.301", one line per meeting time */
const whenText = (sessions) => sessionRows(sessions).map((r) => [r.days, r.slot ? `Slot ${r.slot}` : r.time, r.room].join(' · '));

/* ------------------------------------------------------------------ data */

/**
 * Everything the Admin Home needs, in one go (one spinner, one retry):
 *   current term + deadlines, catalogue size, published + draft offerings of the current term, and the full groups.
 * Full groups: the offerings list has no seat numbers, so each published offering is opened (GET /offerings/:id,
 * whose groups carry remainingCapacity). A term has a few dozen offerings, so this stays small.
 */
async function loadHome() {
  let current;
  try {
    current = (await api.get('/catalogue/terms/current')).data;
  } catch (err) {
    if (err?.response?.status === 404) return { term: null };
    throw err;
  }
  const [courses, published, drafts] = await Promise.all([
    api.get('/catalogue/courses', { params: { limit: 1 } }).then((r) => r.data),
    api.get('/offerings', { params: { status: 'published', limit: 100 } }).then((r) => r.data),
    api.get('/offerings', { params: { status: 'draft', limit: 100 } }).then((r) => r.data),
  ]);
  const details = await Promise.all(published.items.map((o) => api.get(`/offerings/${o._id}`).then((r) => r.data.offering)));
  const fullGroups = details.flatMap((o) =>
    (o.groups ?? [])
      .filter((g) => g.maxCapacity > 0 && (g.remainingCapacity ?? g.maxCapacity - (g.assignedCount ?? 0)) <= 0)
      .map((g) => ({ offering: o, group: g }))
  );
  return { term: current.term, deadlines: current, courseCount: courses.total ?? 0, published, drafts, fullGroups };
}

/* ------------------------------------------------------------------ sections */

function TermHeader({ term }) {
  const w = teachingWeek(term.teachingStart, term.teachingEnd);
  return (
    <section className="adm-term" aria-label="Current term">
      <div className="adm-term__title">
        <h2>{term.name ?? `${term.season} ${term.academicYear}`}</h2>
        <span className="adm-pill">Current term</span>
      </div>
      <strong className="adm-term__week">{w.label}</strong>
      <div
        className="adm-progress"
        role="progressbar"
        aria-label="Teaching weeks"
        aria-valuemin={0}
        aria-valuemax={w.total}
        aria-valuenow={w.week}
      >
        <span style={{ width: `${Math.round(w.progress * 100)}%` }} />
      </div>
      <span className="adm-muted">
        {dayMonth(term.teachingStart)} – {utcDate(term.teachingEnd, { day: 'numeric', month: 'short', year: 'numeric' })}
      </span>
    </section>
  );
}

function StatusLine({ steps, next, onPublish, publishing, publishError }) {
  const done = steps.filter((s) => s.done).length;
  if (!next) {
    return (
      <section className="adm-status" aria-label="Term status">
        <div className="adm-status__text">
          <div className="adm-status__title">
            <h3>This term is ready for scheduling</h3>
            <Badge tone="success">{`${done} of ${steps.length} done`}</Badge>
          </div>
          <p>Coordinators and advisors can build schedules. Nothing is waiting on you.</p>
        </div>
        <Button as={Link} to="/offerings">
          View offerings
        </Button>
      </section>
    );
  }
  const left = steps.length - done;
  return (
    <section className="adm-status" aria-label="Term status">
      <div className="adm-status__text">
        <div className="adm-status__title">
          <h3>{left === 1 ? 'One step left to open this term' : `${left} steps left to open this term`}</h3>
          <Badge tone="warning">{`${done} of ${steps.length} done`}</Badge>
        </div>
        <p>{next.explain}</p>
        {publishError && (
          <Alert tone="danger" title="Nothing was published">
            {publishError} Open the offerings to fix them.
          </Alert>
        )}
      </div>
      {next.publish ? (
        <Button variant="primary" icon="check" loading={publishing} onClick={onPublish}>
          {next.action}
        </Button>
      ) : (
        <Button variant="primary" as={Link} to={next.to}>
          {next.action}
        </Button>
      )}
    </section>
  );
}

function KeyDates({ items }) {
  const shown = items.filter((i) => i.date);
  if (!shown.length) return null;
  return (
    <section aria-label="Key dates">
      <h3 className="adm-h3">Key dates</h3>
      <ul className="adm-dates">
        {shown.map((i) => {
          const k = keyDate(i.date);
          return (
            <li key={i.label} className={k.soon ? 'adm-date adm-date--soon' : 'adm-date'}>
              <span className="adm-date__tile" aria-hidden="true">
                <span className="adm-date__month">{utcDate(i.date, { month: 'short' })}</span>
                <span className="adm-date__day">{utcDate(i.date, { day: 'numeric' })}</span>
              </span>
              <span className="adm-date__text">
                <span className="adm-date__name">{i.label}</span>
                <span className="adm-date__when">
                  <span className="ot-sr-only">{utcDate(i.date, { day: 'numeric', month: 'long' })}, </span>
                  {k.when}
                </span>
              </span>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function SetupStepper({ steps, nextIndex }) {
  return (
    <section aria-label="Setup steps">
      <h3 className="adm-h3">Setup steps</h3>
      <ol className="adm-steps">
        {steps.map((s, i) => {
          const state = s.done ? 'done' : i === nextIndex ? 'current' : 'todo';
          return (
            <li key={s.label} className={`adm-step adm-step--${state}`}>
              <Link to={s.to} className="adm-step__link" aria-current={state === 'current' ? 'step' : undefined}>
                <span className="adm-step__track">
                  <span className="adm-step__dot">{s.done ? <Icon name="check" size={14} /> : i + 1}</span>
                  {i < steps.length - 1 && <span className="adm-step__line" />}
                </span>
                <span className="adm-step__label">{s.label}</span>
                <span className="adm-step__sub">{s.sub}</span>
              </Link>
            </li>
          );
        })}
      </ol>
    </section>
  );
}

function SectionHead({ title, link }) {
  return (
    <div className="adm-sechead">
      <h3 className="adm-h3">{title}</h3>
      {link}
    </div>
  );
}

function DraftsTable({ drafts }) {
  const rows = drafts.items.slice(0, DRAFT_ROWS);
  return (
    <section aria-label="Draft offerings">
      <SectionHead title="Still drafts · not visible for scheduling" />
      <table className="ot-table adm-table">
        <thead>
          <tr>
            <th scope="col">Code</th>
            <th scope="col">Course</th>
            <th scope="col">Groups</th>
            <th scope="col">
              <span className="ot-sr-only">Action</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map((o) => (
            <tr key={o._id}>
              <td className="ot-mono" data-label="Code">
                {o.course.code}
              </td>
              <td className="adm-table__name" data-label="Course">
                {o.course.name}
              </td>
              <td data-label="Groups">{groupsText(o.groupCounts)}</td>
              <td className="adm-table__action">
                <Button size="sm" className="adm-rowbtn" as={Link} to={`/offerings?open=${o._id}`}>
                  Review
                </Button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {drafts.total > rows.length && <p className="adm-muted">{`+${drafts.total - rows.length} more on the Offerings page`}</p>}
    </section>
  );
}

function FullGroupsTable({ rows }) {
  return (
    <section aria-label="Full groups">
      <SectionHead title="Full groups · no seats left for new students" />
      {rows.length === 0 ? (
        <EmptyState icon="users" title="No full groups" description="Every group still has seats." />
      ) : (
        <table className="ot-table adm-table">
          <thead>
            <tr>
              <th scope="col">Code</th>
              <th scope="col">Group</th>
              <th scope="col">When</th>
              <th scope="col">Seats</th>
              <th scope="col">
                <span className="ot-sr-only">Action</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map(({ offering: o, group: g }) => (
              <tr key={g._id}>
                <td className="ot-mono" data-label="Code">
                  {o.course.code}
                </td>
                <td data-label="Group">{`${TYPE_LABEL[g.type] ?? g.type} ${g.groupNumber}`}</td>
                <td data-label="When">
                  {whenText(g.sessions).map((line) => (
                    <span key={line} className="adm-table__line">
                      {line}
                    </span>
                  ))}
                </td>
                <td data-label="Seats">
                  <span className="adm-full">Full</span> · {g.assignedCount} of {g.maxCapacity}
                </td>
                <td className="adm-table__action">
                  <Button size="sm" className="adm-rowbtn" as={Link} to={`/offerings?open=${o._id}&add=groups&type=${g.type}`}>
                    Add a group
                  </Button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  );
}

/* ------------------------------------------------------------------ page */

/**
 * Administrator Home (journey 18 "Prepare a new term"). One card, top to bottom:
 *   the current term (week X of Y) -> what is left to open it, with ONE primary action -> key dates ->
 *   the setup steps (term -> deadlines -> courses -> offerings) -> drafts still to publish (only when there are some)
 *   -> full groups that need another group.
 * No current term: only "No current term" + "Create a term".
 */
export default function AdminDashboard({ user }) {
  const toast = useToast();
  const [state, setState] = useState({ loading: true, error: '', data: null });
  const [publishing, setPublishing] = useState(false);
  const [publishError, setPublishError] = useState('');

  const load = useCallback(() => {
    let cancelled = false;
    setState((s) => ({ ...s, loading: true, error: '' }));
    loadHome()
      .then((data) => !cancelled && setState({ loading: false, error: '', data }))
      .catch((err) => !cancelled && setState({ loading: false, error: errorMessage(err), data: null }));
    return () => {
      cancelled = true;
    };
  }, []);
  useEffect(() => load(), [load]);

  const { loading, error, data } = state;
  const term = data?.term;

  let steps = [];
  let nextIndex = -1;
  if (term) {
    const { deadlines, courseCount, published, drafts } = data;
    const deadlinesSet = Boolean(deadlines.advisingDeadline && deadlines.swapDeadline);
    const draftCount = drafts.total ?? 0;
    const publishedCount = published.total ?? 0;
    steps = [
      { label: 'Term created', done: true, sub: term.name ?? `${term.season} ${term.academicYear}`, to: '/terms' },
      {
        label: 'Deadlines set',
        done: deadlinesSet,
        sub: deadlinesSet ? `Advising ${dayMonth(deadlines.advisingDeadline)} · Swap ${dayMonth(deadlines.swapDeadline)}` : 'Advising and swap deadlines',
        to: '/terms',
        action: 'Set the deadlines',
        explain: 'Set the advising and swap deadlines so students and advisors know when requests close.',
      },
      {
        label: 'Courses ready',
        done: courseCount > 0,
        sub: courseCount > 0 ? `${plural(courseCount, 'course')} in the catalogue` : 'No courses yet',
        to: '/courses',
        action: 'Add courses',
        explain: 'Add courses to the catalogue first: offerings are made from them.',
      },
      {
        label: 'Offerings published',
        done: publishedCount > 0 && draftCount === 0,
        sub:
          draftCount > 0
            ? `${publishedCount} published · ${plural(draftCount, 'draft')} left`
            : publishedCount > 0
              ? `${publishedCount} published`
              : 'None yet',
        to: '/offerings',
        ...(draftCount > 0
          ? {
              action: `Publish ${plural(draftCount, 'draft')}`,
              publish: true,
              explain: `${plural(draftCount, 'offering')} ${draftCount === 1 ? 'is' : 'are'} still ${draftCount === 1 ? 'a draft' : 'drafts'}, so coordinators and advisors can't use ${draftCount === 1 ? 'it' : 'them'} for scheduling yet.`,
            }
          : {
              action: 'Create offerings',
              explain: "Create the term's offerings (groups, times, rooms and seats) so schedules can be built.",
            }),
      },
    ];
    nextIndex = steps.findIndex((s) => !s.done);
  }
  const next = nextIndex >= 0 ? steps[nextIndex] : null;

  const publishDrafts = async () => {
    setPublishing(true);
    setPublishError('');
    try {
      const { updated } = await setPublished(
        data.drafts.items.map((o) => o._id),
        true
      );
      toast(`${plural(updated, 'offering')} published. ${updated === 1 ? "It's" : "They're"} now visible for scheduling.`);
      load();
    } catch (err) {
      // all or nothing: the server lists every offering that blocked it
      const details = err?.response?.data?.details;
      setPublishError(Array.isArray(details) && details.length > 1 ? details.map((d) => d.message).join(' · ') : errorMessage(err));
    } finally {
      setPublishing(false);
    }
  };

  let body;
  if (loading && !data) {
    body = <Spinner />;
  } else if (error) {
    body = (
      <Alert tone="danger" title="The Home page couldn't load">
        {error}{' '}
        <Button size="sm" variant="secondary" onClick={load}>
          Try again
        </Button>
      </Alert>
    );
  } else if (!term) {
    body = (
      <EmptyState
        icon="calendar"
        title="No current term"
        description="Create a term and set it as current to start preparing it."
        action={
          <Button variant="primary" icon="plus" as={Link} to="/terms">
            Create a term
          </Button>
        }
      />
    );
  } else {
    body = (
      <>
        <TermHeader term={term} />
        <hr className="adm-divider" />
        <StatusLine steps={steps} next={next} onPublish={publishDrafts} publishing={publishing} publishError={publishError} />
        <SetupStepper steps={steps} nextIndex={nextIndex} />
        <KeyDates
          items={[
            { label: 'Advising deadline', date: data.deadlines.advisingDeadline },
            { label: 'Swap deadline', date: data.deadlines.swapDeadline },
            { label: 'Teaching ends', date: term.teachingEnd },
          ]}
        />
        {data.drafts.total > 0 && <DraftsTable drafts={data.drafts} />}
        <hr className="adm-divider" />
        <FullGroupsTable rows={data.fullGroups} />
      </>
    );
  }

  return (
    <>
      <DashboardGreeting user={user} />
      <Card className="adm-home" aria-busy={loading || undefined}>
        {body}
      </Card>
    </>
  );
}
