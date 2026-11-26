import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Alert, Button, EmptyState } from '../../components/ui';
import api, { errorMessage } from '../../api/client';
import { HomeCard, HomeSkeleton, teachingWeek } from './HomeParts';
import { AttentionColumns, HomeBand, SectionHead, SummaryStrip, keyDatePoints } from './AttentionHome';

/**
 * Administrator Home (journey 18 "Prepare a new term"), on the shared parts (AttentionHome.jsx):
 *   1. The teal band: welcome, the term, the bell, the key dates (Today -> advising deadline -> teaching ends).
 *   2. Summary: offerings published (published / draft) · teaching term (weeks done / weeks left).
 *   3. Needs your attention: one row per CATEGORY (count, what, next step), each a link to the page that lists them.
 *        Set up        draft offerings · published offerings missing a group type their course needs
 *        Out of seats  courses where EVERY group of a type is full (lectures, tutorials, labs)
 *   4. Students and accounts: advising students without an advisor · students on probation.
 */

const TYPES = [
  { id: 'lecture', hours: 'lectureHours', full: 'Lectures all full' },
  { id: 'tutorial', hours: 'tutorialHours', full: 'Tutorials all full' },
  { id: 'lab', hours: 'labHours', full: 'Labs all full' },
];

/* ------------------------------------------------------------------ data */

/**
 * Everything the Admin Home needs, in one go (one skeleton, one retry): the current term + deadlines, the published and
 * draft offerings, each published offering opened (its groups' seats and its course's lecture / tutorial / lab hours),
 * the advising students without an advisor, the students on probation, and the unread count for the bell.
 * The last three are optional: if one fails, its row is left out.
 */
async function loadHome() {
  const soft = (p, fallback = null) => p.catch(() => fallback);
  const unread = soft(api.get('/notifications/unread-count').then((r) => r.data.unreadCount ?? 0), 0);
  let current;
  try {
    current = (await api.get('/catalogue/terms/current')).data;
  } catch (err) {
    if (err?.response?.status === 404) return { term: null, unread: await unread };
    throw err;
  }
  const [published, drafts, noAdvisor, probation] = await Promise.all([
    api.get('/offerings', { params: { status: 'published', limit: 100 } }).then((r) => r.data),
    api.get('/offerings', { params: { status: 'draft', limit: 1 } }).then((r) => r.data),
    soft(api.get('/students', { params: { type: 'advising', advisor: 'none', limit: 1 } }).then((r) => r.data.total ?? 0)),
    soft(api.get('/notifications/probation-warnings', { params: { limit: 1 } }).then((r) => r.data.total ?? 0)),
  ]);
  const details = await Promise.all(published.items.map((o) => api.get(`/offerings/${o._id}`).then((r) => r.data.offering)));
  return { term: current.term, deadlines: current, published, drafts, details, noAdvisor, probation, unread: await unread };
}

/* ------------------------------------------------------------------ helpers */

const pick = (n, one, many) => (n === 1 ? one : many);
const byCode = (a, b) => a.course.code.localeCompare(b.course.code, undefined, { numeric: true });
const addGroupLink = (offering, type) => `/offerings?${new URLSearchParams({ open: offering._id, add: 'groups', type })}`;
/** "lab" / "tutorial or lab" / "lecture, tutorial or lab" */
const orList = (words) => (words.length > 1 ? `${words.slice(0, -1).join(', ')} or ${words[words.length - 1]}` : words[0]);

/* ------------------------------------------------------------------ page */

export default function AdminDashboard({ user }) {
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

  if (error) {
    return (
      <HomeCard>
        <Alert tone="danger" title="Could not load your Home">
          {error}{' '}
          <Button size="sm" variant="secondary" onClick={load}>
            Try again
          </Button>
        </Alert>
      </HomeCard>
    );
  }
  if (loading && !data) {
    return (
      <HomeCard busy>
        <HomeSkeleton />
      </HomeCard>
    );
  }

  const { term, unread } = data;

  // ---- no current term: only the band and the way to create one
  if (!term) {
    return (
      <div className="ah">
        <HomeBand user={user} term={null} unread={unread} />
        <section className="ah-attn" aria-labelledby="ah-attn-title">
          <SectionHead id="ah-attn-title" title="Needs your attention" />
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
        </section>
      </div>
    );
  }

  const { deadlines, published, drafts, details, noAdvisor, probation } = data;
  const termName = term.name ?? `${term.season} ${term.academicYear}`;
  const draftCount = drafts.total ?? 0;
  const publishedCount = published.total ?? 0;
  const totalOfferings = publishedCount + draftCount;
  const week = teachingWeek(term.teachingStart, term.teachingEnd);
  const offerings = [...details].sort(byCode);
  const groupsOf = (o, type) => (o.groups ?? []).filter((g) => g.type === type);

  // ---- Set up
  // Missing groups: a published offering whose course has hours of a type (lecture / tutorial / lab) but no group of it
  const missing = offerings
    .map((o) => ({ o, types: TYPES.filter((t) => (o.course?.[t.hours] ?? 0) > 0 && groupsOf(o, t.id).length === 0).map((t) => t.id) }))
    .filter((m) => m.types.length);
  const missingTypes = TYPES.map((t) => t.id).filter((t) => missing.some((m) => m.types.includes(t)));
  const setupRows = [
    draftCount > 0 && {
      key: 'drafts',
      n: draftCount,
      title: 'Draft offerings',
      sub: pick(draftCount, "not published, so students can't see it", "not published, so students can't see them"),
      right: { text: 'Review', tone: 'plain' },
      to: '/offerings?status=draft',
    },
    missing.length > 0 && {
      key: 'missing',
      n: missing.length,
      title: 'Missing groups',
      sub: `${pick(missing.length, 'published course', 'published courses')} with no ${orList(missingTypes)} group yet`,
      right: { text: 'Add a group', tone: 'plain' },
      // the offerings list has no "missing groups" filter: the first such offering, with "Add groups" open
      to: addGroupLink(missing[0].o, missing[0].types[0]),
    },
  ].filter(Boolean);

  // ---- Out of seats: courses where every (capped) group of a type has no seat left
  const seatRows = TYPES.map((t) => {
    const courses = offerings
      .map((o) => ({ o, groups: groupsOf(o, t.id).filter((g) => g.maxCapacity > 0) }))
      .filter(({ groups }) => groups.length && groups.every((g) => (g.remainingCapacity ?? g.maxCapacity - (g.assignedCount ?? 0)) <= 0));
    if (!courses.length) return null;
    const seats = courses.reduce((sum, c) => sum + c.groups.reduce((s, g) => s + g.maxCapacity, 0), 0);
    const first = courses[0].o;
    return {
      key: t.id,
      n: courses.length,
      title: t.full,
      sub: `${first.course.code}${courses.length > 1 ? ` + ${courses.length - 1} more` : ''} · 0 of ${seats} seats left`,
      right: { text: 'Add a group', tone: 'late' },
      // the offerings list has no "full" filter: the first such course, with "Add groups" open for that type
      to: addGroupLink(first, t.id),
    };
  }).filter(Boolean);

  // ---- Students and accounts: a row only when its count is known and above 0; one row each column, filled from the left
  const peopleRows = [
    noAdvisor > 0 && {
      key: 'no-advisor',
      n: noAdvisor,
      title: 'Students without an advisor',
      sub: 'assign one so they can start advising',
      to: '/students?type=advising&advisor=none',
    },
    probation > 0 && {
      key: 'probation',
      n: probation,
      title: 'Probation warnings',
      sub: pick(probation, 'student who dropped below the required GPA', 'students who dropped below the required GPA'),
      to: '/probation-warnings',
    },
  ].filter(Boolean);
  const peopleColumns = [0, 1].map((i) => ({ id: `people-${i}`, rows: peopleRows[i] ? [peopleRows[i]] : [] }));
  const hasPeople = peopleRows.length > 0;

  return (
    <div className="ah">
      <HomeBand
        user={user}
        term={termName}
        unread={unread}
        points={keyDatePoints({ advisingDate: deadlines.advisingDeadline, swapDate: deadlines.swapDeadline, teachingEnd: term.teachingEnd })}
      />

      <SummaryStrip
        stats={[
          {
            label: 'Offerings',
            value: publishedCount,
            words: `of ${totalOfferings} published`,
            bar: [
              { key: 'done', n: publishedCount, label: 'Published' },
              { key: 'mid', n: draftCount, label: 'Draft' },
            ],
          },
          {
            label: 'Teaching term',
            value: week.week,
            words: `of ${week.total} weeks`,
            bar: [
              { key: 'done', n: week.week, label: 'done' },
              { key: 'none', n: Math.max(0, week.total - week.week), label: 'weeks left' },
            ],
          },
        ]}
      />

      <section className="ah-attn" aria-labelledby="ah-attn-title">
        <SectionHead id="ah-attn-title" title="Needs your attention" link={{ label: 'All offerings ›', to: '/offerings' }} />
        <AttentionColumns
          columns={[
            {
              id: 'setup',
              title: 'Set up',
              desc: "Offerings students can't use yet",
              rows: setupRows,
              empty: { title: 'Nothing to set up', text: 'Every offering is published.' },
            },
            {
              id: 'seats',
              title: 'Out of seats',
              desc: 'Courses where every group of a type is full',
              rows: seatRows,
              empty: { title: 'No courses out of seats', text: 'Every course still has seats.' },
            },
          ]}
        />
      </section>

      {hasPeople && (
        <section className="ah-attn" aria-labelledby="ah-people-title">
          <SectionHead id="ah-people-title" title="Students and accounts" note="People who need an administrator" />
          <AttentionColumns columns={peopleColumns} />
        </section>
      )}
    </div>
  );
}
