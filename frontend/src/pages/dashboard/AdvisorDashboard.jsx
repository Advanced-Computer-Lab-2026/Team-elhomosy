import { PageState } from '../../components/ui';
import { parallel, useApi } from '../../hooks';
import api from '../../api/client';
import { allPages, buildQueue, fetchAdvisingData } from '../../modules/m05-advisors/journey/queue';
import { HomeSkeleton } from './HomeParts';
import { readCurrentTerm, readUnread, soft } from './homeData';
import { AttentionSection, HomeBand, SummaryStrip, countWords, fetchInbox, keyDatePoints, waitOf } from './AttentionHome';

/**
 * Advisor Home (AttentionHome.jsx). Only the advisor's OWN students count: buildQueue keeps them, the request lists
 * are scoped to them by the API, and the probation list is narrowed to them here.
 *   1. The teal band: welcome, the term, the bell, the key dates (Today -> advising deadline -> teaching ends).
 *   2. Summary: advising progress (processed / in progress / not started) · waiting on you (need you / does not).
 *   3. Needs your attention, laid out like the Coordinator Home: one row per CATEGORY (count, what, how long the oldest has waited),
 *      each a link to the page with the names. Left column: Your turn (Choose courses, Assign groups, Review & process).
 *      Right column: Requests (slot changes, mandatory-course removals), then Students at risk (on probation).
 * A removed advisor keeps the account but loses advisor features (req 12): the API's message shows instead.
 */

// The request lists an advisor sees (their own students only) and the pages that list them (as the old buttons)
const INBOXES = [
  { id: 'slot', title: 'Slot changes', sub: ['request to move to another group', 'requests to move to another group'], url: '/advisors/slot-change-requests', params: { status: 'pending' }, to: '/slot-change-requests?status=pending' },
  { id: 'removals', title: 'Mandatory-course removals', sub: ['request waiting', 'requests waiting'], url: '/schedules/removal-requests', params: { status: 'Pending' }, to: '/removal-requests' },
];

// The Advising scheduling queue's to-do groups, as the rows of "Your turn"
const TURN = [
  { id: 'courses', title: 'Choose courses', sub: ['student waiting for their courses', 'students waiting for their courses'] },
  { id: 'groups', title: 'Assign groups', sub: ['student waiting for their groups', 'students waiting for their groups'] },
  { id: 'review', title: 'Review & process', sub: ['student ready to be processed', 'students ready to be processed'] },
];

/** The term, the queue's three lists, the two inboxes, the bell and the probation list all start together. */
function loadHome(signal) {
  return parallel({
    current: () => readCurrentTerm(),
    advising: () => fetchAdvisingData(), // the same loader as Advising scheduling: students, this term's schedules, the drafts
    inbox: () => Promise.all(INBOXES.map(fetchInbox)),
    unread: () => readUnread(), // the bell still works without the dot
    // every advising student on probation (the API lists all of them; narrowed to mine below). Optional.
    probation: () => soft(allPages((page) => api.get('/notifications/probation-warnings', { params: { page, limit: 100 }, signal }).then((r) => r.data))),
  });
}

const pick = (n, [one, many]) => (n === 1 ? one : many);
const oldestFirst = (a, b) => new Date(a.student.workflow?.updatedAt ?? 8.64e15) - new Date(b.student.workflow?.updatedAt ?? 8.64e15);

export default function AdvisorDashboard({ user }) {
  const q = useApi(loadHome, [], { cache: 'home:advisor', ttl: 20000 });
  return (
    <PageState request={q} skeleton={<HomeSkeleton left={3} right={2} />} errorTitle="Could not load your Home">
      {(data) => <AdvisorHome user={user} data={data} />}
    </PageState>
  );
}

function AdvisorHome({ user, data }) {
  const { current, advising, inbox, unread, probation } = data;
  const term = current?.term ?? null;
  const advisingDate = current?.advisingDeadline ?? term?.advisingDeadline ?? null;
  const swapDate = current?.swapDeadline ?? term?.swapDeadline ?? null;

  // ---- my students only (the queue drops everyone else's)
  const queue = buildQueue({ ...advising, user });
  const mine = queue.groups.flatMap((g) => g.rows).map((r) => r.student);
  const mineIds = new Set(mine.map((s) => String(s._id)));
  const n = mine.length;
  const statusOf = (s) => s.workflow?.status ?? 'Not Started';
  const processed = mine.filter((s) => statusOf(s) === 'Processed').length;
  const notStarted = mine.filter((s) => statusOf(s) === 'Not Started').length;
  const inProgress = Math.max(0, n - processed - notStarted);

  // ---- Your turn: one row per step. The wait is the date the student's advising workflow last changed (the closest
  // date we have for "since this step"). A pending slot change is counted under Requests, not here again.
  const turn = TURN.map((t) => ({
    ...t,
    list: (queue.groups.find((g) => g.id === t.id)?.rows ?? []).filter((r) => r.meta !== 'slot-change request').sort(oldestFirst),
  })).filter((t) => t.list.length);
  const turnRows = turn.map((t) => ({
    key: t.id,
    n: t.list.length,
    title: t.title,
    sub: pick(t.list.length, t.sub),
    age: waitOf(t.list.map((r) => r.student.workflow?.updatedAt)),
    // Advising students has no "step" filter: the longest-waiting student's workspace at this step, where the
    // queue on the left lists every student of the step
    to: t.list[0].to,
  }));

  // ---- Requests: one row per kind, the wait from the requests' own dates
  const requestRows = inbox
    .filter((q) => q.n > 0)
    .map((q) => ({
      key: q.id,
      n: q.n,
      title: q.title,
      sub: pick(q.n, q.sub),
      age: waitOf(q.items.map((it) => it.createdAt)),
      to: q.to,
    }));

  // ---- "need you now": the students behind either column (my students only), so the strip and the rows agree
  const needMe = new Set(
    [...turn.flatMap((t) => t.list.map((r) => String(r.student._id))), ...inbox.flatMap((q) => q.items.map((it) => String(it.student?._id)))].filter((id) =>
      mineIds.has(id)
    )
  ).size;

  // ---- Students at risk: my students on probation (the list has no advisor filter, so it is narrowed here)
  const onProbation = probation ? probation.filter((s) => mineIds.has(String(s._id))).length : 0;
  const riskRows = onProbation
    ? [{ key: 'probation', n: onProbation, title: 'On probation', sub: pick(onProbation, ['student on academic probation', 'students on academic probation']), to: '/probation-warnings' }]
    : [];

  const sum = (rows) => rows.reduce((t, r) => t + r.n, 0);
  return (
    <div className="cd">
      <HomeBand
        user={user}
        term={term ? term.name ?? `${term.season} ${term.academicYear}` : null}
        unread={unread}
        points={term ? keyDatePoints({ advisingDate, swapDate, teachingEnd: term.teachingEnd }) : null}
      />

      <SummaryStrip
        stats={[
          {
            label: 'Advising progress',
            value: processed,
            words: `of ${countWords(n, 'student')} processed`,
            bar: [
              { key: 'done', n: processed, label: 'processed' },
              { key: 'mid', n: inProgress, label: 'in progress' },
              { key: 'none', n: notStarted, label: 'not started' },
            ],
          },
          {
            label: 'Waiting on you',
            value: needMe,
            words: `of ${countWords(n, 'student')} ${needMe === 1 ? 'needs' : 'need'} you now`,
            bar: [
              { key: 'done', n: needMe, label: 'need you' },
              { key: 'none', n: Math.max(0, n - needMe), label: 'does not' },
            ],
          },
        ]}
      />

      <AttentionSection
        columns={[
          [{ id: 'turn', title: 'Your turn', chip: countWords(sum(turnRows), 'student'), rows: turnRows, empty: 'No students waiting for you' }],
          [
            { id: 'requests', title: 'Requests', chip: countWords(sum(requestRows), 'open request'), rows: requestRows, empty: 'No open requests' },
            { id: 'risk', title: 'Students at risk', rows: riskRows },
          ],
        ]}
      />
    </div>
  );
}
