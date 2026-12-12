import { Link } from 'react-router-dom';
import { Button, EmptyState, PageState } from '../../components/ui';
import { parallel, useApi } from '../../hooks';
import { HomeSkeleton, teachingWeek } from './HomeParts';
import { get, readCurrentTerm, readUnread, soft } from './homeData';
import { AttentionSection, HomeBand, SummaryStrip, keyDatePoints } from './AttentionHome';

/**
 * Administrator Home (journey 18 "Prepare a new term"), on the shared parts (AttentionHome.jsx):
 *   1. The teal band: welcome, the term, the bell, the key dates (Today -> advising deadline -> teaching ends).
 *   2. Summary: offerings published (published / draft) · teaching term (weeks done / weeks left).
 *   3. Needs your attention, laid out like the Coordinator Home: one row per CATEGORY (count, what), each a link to the page that lists them.
 *        Left column   Set up: draft offerings · published offerings missing a group type their course needs
 *        Right column  Out of seats: courses where EVERY group of a type is full (lectures, tutorials, labs),
 *                      then Students and accounts: advising students without an advisor · students on probation.
 */

const TYPES = [
  { id: 'lecture', hours: 'lectureHours', full: 'Lectures all full' },
  { id: 'tutorial', hours: 'tutorialHours', full: 'Tutorials all full' },
  { id: 'lab', hours: 'labHours', full: 'Labs all full' },
];

/* ------------------------------------------------------------------ data */

/**
 * Everything the Admin Home needs, started together (one skeleton, one retry): the current term + deadlines, the published and
 * draft offerings, the advising students without an advisor, the students on probation and the unread count for the bell.
 * The last three are optional: if one fails, its row is left out.
 * The published offerings are then opened (all in parallel) because the list has no groups' seats and no course hours, and the
 * two attention groups "Missing groups" and "Out of seats" need both. A list that carried them would remove this second step
 * (and one request per offering): that needs a backend change.
 */
function loadHome(signal) {
  const noTerm = (p) =>
    p.catch((err) => {
      if (err?.response?.status === 404) return null; // no current term: the Home only offers to create one
      throw err;
    });
  const published = noTerm(get('/offerings', { status: 'published', limit: 100 }, signal));
  published.catch(() => {}); // its failure is reported through `parallel` below
  return parallel({
    current: () => readCurrentTerm(),
    published: () => published,
    drafts: () => noTerm(get('/offerings', { status: 'draft', limit: 1 }, signal)),
    noAdvisor: () => soft(get('/students', { type: 'advising', advisor: 'none', limit: 1 }, signal).then((r) => r.total ?? 0)),
    probation: () => soft(get('/notifications/probation-warnings', { limit: 1 }, signal).then((r) => r.total ?? 0)),
    unread: () => readUnread(),
    forecast: () => soft(get('/offerings/forecast', undefined, signal)), // Demand Forecast: optional, the Home works without it
    details: () => published.then((p) => (p ? Promise.all(p.items.map((o) => get(`/offerings/${o._id}`, undefined, signal).then((r) => r.offering))) : [])),
  }).then((r) => {
    if (r.current?.term && (!r.published || !r.drafts)) throw new Error('Could not load the offerings');
    return { ...r, term: r.current?.term ?? null, deadlines: r.current };
  });
}

/* ------------------------------------------------------------------ helpers */

const pick = (n, one, many) => (n === 1 ? one : many);
const byCode = (a, b) => a.course.code.localeCompare(b.course.code, undefined, { numeric: true });
const addGroupLink = (offering, type) => `/offerings?${new URLSearchParams({ open: offering._id, add: 'groups', type })}`;
/** "lab" / "tutorial or lab" / "lecture, tutorial or lab" */
const orList = (words) => (words.length > 1 ? `${words.slice(0, -1).join(', ')} or ${words[words.length - 1]}` : words[0]);

/* ------------------------------------------------------------------ page */

export default function AdminDashboard({ user }) {
  const q = useApi(loadHome, [], { cache: 'home:admin', ttl: 20000 });
  return (
    <PageState request={q} skeleton={<HomeSkeleton left={2} right={3} />} errorTitle="Could not load your Home">
      {(data) => <AdminHome user={user} data={data} />}
    </PageState>
  );
}

function AdminHome({ user, data }) {
  const { term, unread } = data;

  // ---- no current term: only the band and the way to create one
  if (!term) {
    return (
      <div className="cd">
        <HomeBand user={user} term={null} unread={unread} />
        <section className="cd-attn" aria-labelledby="cd-attn-title">
          <div className="cd-attn__head">
            <h2 id="cd-attn-title">Needs your attention</h2>
          </div>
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

  const { deadlines, published, drafts, details, noAdvisor, probation, forecast } = data;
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
      action: 'Review',
      to: '/offerings?status=draft',
    },
    missing.length > 0 && {
      key: 'missing',
      n: missing.length,
      title: 'Missing groups',
      sub: `${pick(missing.length, 'published course', 'published courses')} with no ${orList(missingTypes)} group yet`,
      action: 'Add a group',
      // the offerings list has no "missing groups" filter: the first such offering, with "Add groups" open
      to: addGroupLink(missing[0].o, missing[0].types[0]),
    },
    // Demand Forecast: courses of the term being prepared whose expected students are over, or close to, their seats
    forecast &&
      forecast.totals.short + forecast.totals.tight > 0 && {
        key: 'seat-outlook',
        n: forecast.totals.short + forecast.totals.tight,
        title: forecast.totals.short > 0 ? 'Courses that need more seats' : 'Courses nearly full',
        sub: `${forecast.courses
          .filter((c) => c.outlook?.status === 'short' || c.outlook?.status === 'tight')
          .sort((a, b) => (a.outlook.status === b.outlook.status ? b.expected - a.expected : a.outlook.status === 'short' ? -1 : 1))
          .slice(0, 2)
          .map((c) => c.code)
          .join(', ')}${forecast.totals.short + forecast.totals.tight > 2 ? ` + ${forecast.totals.short + forecast.totals.tight - 2} more` : ''} · ${forecast.term.name} · an estimate`,
        action: 'Review',
        to: `/offerings?${new URLSearchParams({ term: forecast.term._id, seats: 'short,tight' })}`,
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
      action: 'Add a group',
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
      action: 'Assign',
      to: '/students?type=advising&advisor=none',
    },
    probation > 0 && {
      key: 'probation',
      n: probation,
      title: 'Probation warnings',
      sub: pick(probation, 'student who dropped below the required GPA', 'students who dropped below the required GPA'),
      action: 'Review',
      to: '/probation-warnings',
    },
  ].filter(Boolean);
  const sum = (rows) => rows.reduce((t, r) => t + r.n, 0);

  return (
    <div className="cd">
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

      <AttentionSection
        columns={[
          [{ id: 'setup', title: 'Set up', chip: pick(sum(setupRows), '1 offering', `${sum(setupRows)} offerings`), rows: setupRows, empty: 'Nothing to set up' }],
          [
            { id: 'seats', title: 'Out of seats', chip: pick(sum(seatRows), '1 course', `${sum(seatRows)} courses`), rows: seatRows, empty: 'No courses out of seats' },
            { id: 'people', title: 'Students and accounts', rows: peopleRows },
          ],
        ]}
      />
    </div>
  );
}
