import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Alert, Button, EmptyState } from '../../components/ui';
import api, { errorMessage } from '../../api/client';
import { TYPE_LABEL, sessionRows } from '../../modules/m07-offerings/groupText';
import {
  AllClear, AttentionList, HomeCard, HomeColumns, HomeSkeleton, KeyDates, Pill, StatusRow, Stepper, SummaryStrip, TermHeader,
  dayMonth, daysUntil, plural, teachingWeek, todayLong,
} from './HomeParts';

const DRAFT_ROWS = 8; // the rest are one click away on the Offerings page

/* ------------------------------------------------------------------ helpers */

const utcDate = (value, opts) => new Date(value).toLocaleDateString('en-GB', { timeZone: 'UTC', ...opts });

/** "1 lecture · 4 tutorials · 2 labs" */
const groupsText = (c = {}) =>
  [c.lecture && plural(c.lecture, 'lecture'), c.tutorial && plural(c.tutorial, 'tutorial'), c.lab && plural(c.lab, 'lab')].filter(Boolean).join(' · ') ||
  'No groups yet';

/** "Sun · Slot 2 · C7.201" (first meeting time; the rest after a comma) */
const whenText = (sessions) =>
  sessionRows(sessions)
    .map((r) => [r.days, r.slot ? `Slot ${r.slot}` : r.time, r.room].join(' · '))
    .join(', ');

/** The next deadline still ahead: { days, note } ("Advising & swap · 15 Dec" when both fall on the same day). */
function nextDeadline(deadlines) {
  const list = [
    { name: 'Advising', date: deadlines.advisingDeadline },
    { name: 'Swap', date: deadlines.swapDeadline },
  ]
    .map((d) => ({ ...d, days: daysUntil(d.date) }))
    .filter((d) => d.days !== null)
    .sort((a, b) => a.days - b.days);
  if (!list.length) return null;
  const same = list.filter((d) => dayMonth(d.date) === dayMonth(list[0].date));
  const names = same.length > 1 ? `${same[0].name} & ${same.slice(1).map((d) => d.name.toLowerCase()).join(' & ')}` : list[0].name;
  return { days: list[0].days, note: `${names} · ${dayMonth(list[0].date)}` };
}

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

/* ------------------------------------------------------------------ page */

/**
 * Administrator Home (journey 18 "Prepare a new term"), on the shared Home layout (HomeParts.jsx). One card:
 *   term header -> summary strip (term progress · offerings published · next deadline) -> what is left to open the
 *   term + the 4 setup steps -> "Needs attention" (draft offerings, full groups) beside "Key dates".
 * No current term: only "No current term" + "Create a term".
 */
export default function AdminDashboard() {
  const [state, setState] = useState({ loading: true, error: '', data: null });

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

  let body;
  if (loading && !data) {
    body = <HomeSkeleton />;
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
    const { deadlines, courseCount, published, drafts, fullGroups } = data;
    const termName = term.name ?? `${term.season} ${term.academicYear}`;
    const draftCount = drafts.total ?? 0;
    const publishedCount = published.total ?? 0;
    const deadlinesSet = Boolean(deadlines.advisingDeadline && deadlines.swapDeadline);

    const steps = [
      { label: 'Term created', done: true, sub: termName },
      {
        label: 'Deadlines set',
        done: deadlinesSet,
        sub: deadlinesSet ? `Advising ${dayMonth(deadlines.advisingDeadline)} · Swap ${dayMonth(deadlines.swapDeadline)}` : 'Advising and swap deadlines',
        explain: 'Set the advising and swap deadlines so students and advisors know when requests close.',
        action: { label: 'Set the deadlines', to: '/terms' },
      },
      {
        label: 'Courses ready',
        done: courseCount > 0,
        sub: courseCount > 0 ? `${plural(courseCount, 'course')} in the catalogue` : 'No courses yet',
        explain: 'Add courses to the catalogue first: offerings are made from them.',
        action: { label: 'Add courses', to: '/courses' },
      },
      {
        label: 'Offerings published',
        done: publishedCount > 0 && draftCount === 0,
        sub: draftCount > 0 ? `${publishedCount} published · ${plural(draftCount, 'draft')} left` : publishedCount > 0 ? `${publishedCount} published` : 'None yet',
        ...(draftCount > 0
          ? {
              explain: `${plural(draftCount, 'offering')} ${draftCount === 1 ? 'is' : 'are'} still ${draftCount === 1 ? 'a draft' : 'drafts'}, so coordinators and advisors can't use ${draftCount === 1 ? 'it' : 'them'} for scheduling yet.`,
              action: { label: 'Review drafts', to: '/offerings?status=draft' },
            }
          : {
              explain: "Create the term's offerings (groups, times, rooms and seats) so schedules can be built.",
              action: { label: 'Create offerings', to: '/offerings' },
            }),
      },
    ];
    const done = steps.filter((s) => s.done).length;
    const next = steps.find((s) => !s.done);
    const left = steps.length - done;

    const week = teachingWeek(term.teachingStart, term.teachingEnd);
    const deadline = nextDeadline(deadlines);
    const totalOfferings = publishedCount + draftCount;

    const draftRows = drafts.items.slice(0, DRAFT_ROWS).map((o) => ({
      key: o._id,
      lead: o.course.code,
      title: o.course.name,
      sub: groupsText(o.groupCounts),
      action: { label: 'Review', to: `/offerings?open=${o._id}`, aria: `Review ${o.course.code}` },
    }));
    const fullRows = fullGroups.map(({ offering: o, group: g }) => ({
      key: g._id,
      lead: o.course.code,
      title: `${TYPE_LABEL[g.type] ?? g.type} ${g.groupNumber}`,
      sub: whenText(g.sessions),
      right: <span className="home-seats">{`${g.assignedCount ?? g.maxCapacity} / ${g.maxCapacity} seats`}</span>,
      action: { label: 'Add a group', to: `/offerings?open=${o._id}&add=groups&type=${g.type}`, aria: `Add a group to ${o.course.code}` },
    }));

    body = (
      <>
        <TermHeader
          title={termName}
          pill={<Pill tone="accent">Current term</Pill>}
          line={`${todayLong()} · ${dayMonth(term.teachingStart)} – ${utcDate(term.teachingEnd, { day: 'numeric', month: 'short', year: 'numeric' })}`}
        />

        <SummaryStrip
          items={[
            {
              label: 'Term progress',
              value: week.week === 0 ? 'Week 0' : `Week ${week.week}`,
              unit: `of ${week.total}`,
              bar: [{ value: week.week, tone: 'primary' }],
              max: week.total,
              barLabel: `Week ${week.week} of ${week.total}`,
            },
            {
              label: 'Offerings published',
              value: publishedCount,
              unit: `of ${totalOfferings}`,
              bar: [
                { value: publishedCount, tone: 'primary' },
                { value: draftCount, tone: 'warning' },
              ],
              max: totalOfferings,
              barLabel: `${publishedCount} published, ${draftCount} drafts`,
            },
            deadline
              ? { label: 'Next deadline', value: deadline.days === 0 ? 'Today' : deadline.days, unit: deadline.days === 0 ? '' : deadline.days === 1 ? 'day' : 'days', note: deadline.note }
              : { label: 'Next deadline', value: '—', note: deadlinesSet ? 'Both deadlines have passed' : 'No deadlines set yet' },
          ]}
        />

        {next ? (
          <StatusRow
            title={left === 1 ? 'One step left to open this term' : `${left} steps left to open this term`}
            pill={<Pill tone="warning">{`${done} of ${steps.length} done`}</Pill>}
            text={next.explain}
            action={
              <Button variant="secondary" as={Link} to={next.action.to}>
                {next.action.label}
              </Button>
            }
          >
            <Stepper steps={steps} />
          </StatusRow>
        ) : (
          <StatusRow
            title="This term is ready for scheduling"
            pill={<Pill tone="success">{`${done} of ${steps.length} done`}</Pill>}
            text="Nothing is waiting on you."
            action={
              <Button variant="secondary" as={Link} to="/offerings">
                View offerings
              </Button>
            }
          >
            <Stepper steps={steps} />
          </StatusRow>
        )}

        <HomeColumns
          left={
            <AttentionList
              groups={[
                {
                  id: 'drafts',
                  title: 'Draft offerings',
                  hint: 'Not visible for scheduling yet',
                  tone: 'warning',
                  rows: draftRows,
                  more: draftCount > draftRows.length ? { label: `+${draftCount - draftRows.length} more drafts ›`, to: '/offerings?status=draft' } : null,
                },
                { id: 'full', title: 'Full groups', hint: 'No seats left for new students', tone: 'danger', rows: fullRows },
              ]}
              empty={<AllClear text="Nothing needs your attention" />}
            />
          }
          right={
            <KeyDates
              edit={{ to: '/terms' }}
              items={[
                { label: 'Advising deadline', date: deadlines.advisingDeadline },
                { label: 'Swap deadline', date: deadlines.swapDeadline },
                { label: 'Teaching ends', date: term.teachingEnd },
              ]}
            />
          }
        />
      </>
    );
  }

  return <HomeCard busy={loading}>{body}</HomeCard>;
}
