import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { toneForStatus } from '../../../config/statusTones';
import { Alert, Badge, Tabs, Button, Checkbox, ConfirmDialog, DataTable, EmptyState, Icon, Modal, PageHeader, PageState, Skeleton, useToast } from '../../../components/ui';
import { parallel, useApi } from '../../../hooks';
import { useDismiss } from '../../../hooks';
import { errorMessage } from '../../../api/client';
import { DAYS } from '../../../constants/enums';
import { completeSwapRequest, fetchAvailableSwapRequests, fetchMySwapRequests, fetchSwapDestinations, submitSwapRequest, withdrawSwapRequest } from '../api';
import { GROUP_FIELDS, slotIndexOf } from '../schedule';
import WeekGrid from '../components/WeekGrid';
import SwapWeekThumb from '../components/SwapWeekThumb';
import { assistTarget } from '../../../assistant/driver/assistId';
import useAssistDirty from '../../../assistant/driver/useAssistDirty';
import useAssistFill from '../../../assistant/driver/fill';
import useAssistEvents from '../../../assistant/driver/events';
import SuggestedTag from '../../../assistant/driver/SuggestedTag';
import '../swap-groups.css';

/**
 * Swap groups (Module 8, normal students, reqs 34-39), in the house style of Academic history / My extra hours.
 *  Header   "Swap groups" (the bell only). The swap deadline sits on the tabs row: "Swaps close 15 Dec 2026 · 20 days left".
 *  Find a group: a slim "Your group: 7DMET1 · … · See my schedule" line (req 35: filled in from the processed schedule,
 *           can't be edited; the confirm pop-up repeats it), then ONLY the groups I can move to. With an open request,
 *           or after the deadline, a centred message instead (View request / Withdraw, or View requests).
 *  Tabs     (?tab=find|requests|mine; default: My requests while I have an open request, else Find a group; old links
 *           with ?tab=open land on Requests for my group when there is a match, else on My requests)
 *   - Find a group (req 34): the groups with exactly my courses, each with its complete week, sortable. Req 35: tick
 *     every group I'd accept and send ONE request (one open request at a time; the groups are hidden while one is open).
 *   - Requests for my group (reqs 36-37): open requests that want my group and come from a group I asked for. Their
 *     current group, complete schedule and the groups they'd accept, never who they are. "Take group" exchanges both
 *     students' groups and every slot; if someone else was faster it says so and nothing changes.
 *   - My requests (reqs 38-39): my open request (Withdraw), then my completed / withdrawn / expired ones, each as a
 *     table like Financial records: Request · Sent · Status (a badge) · Date (when the status changed).
 * After the swap deadline the groups can still be compared, but no request can be sent or taken.
 */

const DAY = 24 * 60 * 60 * 1000;
const formatDate = (d) => new Date(d).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' , timeZone: 'Africa/Cairo' });
const formatDeadline = (d) =>
  new Date(d).toLocaleString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' , timeZone: 'Africa/Cairo' });
const shortDate = (d) => new Date(d).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Africa/Cairo' });
const groupsText = (groups, sep = ', ') => groups.map((g) => g.studyGroup).join(sep);
const daysLeft = (d) => Math.max(0, Math.ceil((new Date(d).getTime() - Date.now()) / DAY));
const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

const TABS = [
  { value: 'find', label: 'Find a Group' },
  { value: 'requests', label: 'Requests for My Group' },
  { value: 'mine', label: 'My Requests' },
];

// Swap request statuses (req 38) -> badge colour, the same colours as config/statusTones.js gives
// "Swap Request Open" / "Swap Completed" / "Swap Withdrawn" / "Swap Expired".
const STATUS_TONE = { Open: toneForStatus('Swap Request Open'), Completed: toneForStatus('Swap Completed'), Withdrawn: toneForStatus('Swap Withdrawn'), Expired: toneForStatus('Swap Expired') };

/** When a past request changed status (its own Date column): "26 Nov 2026", or "At the deadline" for an expiry with no date. */
function statusDate(r) {
  const at = { Completed: r.completedAt, Withdrawn: r.withdrawnAt, Expired: r.expiredAt }[r.status];
  if (at) return formatDate(at);
  return r.status === 'Expired' ? 'At the deadline' : '—';
}

/** The columns both My requests tables share (req 38): the groups, when it was sent and its status. */
const requestColumns = [
  {
    key: 'groups',
    header: 'Request',
    render: (r) => (
      <span className="m08-reqcell">
        {r.currentGroup.studyGroup} <span aria-hidden="true">→</span> {groupsText(r.desiredGroups, ' or ')}
      </span>
    ),
  },
  { key: 'sent', header: 'Sent', width: 150, render: (r) => <span className="m08-x-muted">{formatDate(r.submittedAt)}</span> },
  { key: 'status', header: 'Status', width: 140, render: (r) => <Badge tone={STATUS_TONE[r.status] ?? 'neutral'}>{r.status}</Badge> },
];

/** Every session of a schedule's entries, with its group number (for the "701 L1" labels). */
const sessionsOf = (rows = []) =>
  rows.flatMap((row) =>
    GROUP_FIELDS.flatMap(([, field]) => {
      const group = row[field];
      if (!group) return [];
      return group.sessions.map((s) => ({ ...s, code: row.course.code, name: row.course.name, type: group.type, groupNumber: group.groupNumber }));
    })
  );

/** Days off, earliest start, latest end (with its day) and gaps of a group's week, to compare groups at a glance. */
function weekSummary(entries) {
  const sessions = sessionsOf(entries);
  const daysOff = DAYS.filter((d) => !sessions.some((s) => s.day === d));
  const firstSession = [...sessions].sort((a, b) => a.startTime.localeCompare(b.startTime))[0];
  const last = [...sessions].sort((a, b) => a.endTime.localeCompare(b.endTime)).at(-1);
  // Gaps: free slots between a day's first and last class
  const gaps = DAYS.reduce((sum, d) => {
    const cols = sessions.filter((s) => s.day === d).map(slotIndexOf).filter((c) => c >= 0);
    return cols.length ? sum + (Math.max(...cols) - Math.min(...cols) + 1 - new Set(cols).size) : sum;
  }, 0);
  return {
    sessions,
    daysOff,
    earliest: firstSession?.startTime ?? null,
    earliestText: firstSession ? `${firstSession.startTime} ${firstSession.day.slice(0, 3)}` : null,
    latestEnd: last ? `${last.endTime} ${last.day.slice(0, 3)}` : null,
    gaps,
  };
}
const short = (days) => days.map((d) => d.slice(0, 3)).join(', ');
const dayOffLine = (summary) => (summary.daysOff.length ? `${short(summary.daysOff)} off` : 'No day off');
/** Facts that hold for the whole week (a single start / end time can't, since every day differs). */
const factsLine = (summary) => {
  const onCampus = DAYS.length - summary.daysOff.length;
  const classes = summary.sessions.length;
  return `${dayOffLine(summary)} · ${onCampus} ${onCampus === 1 ? 'day' : 'days'} on campus · ${classes} ${classes === 1 ? 'class' : 'classes'}`;
};

const SORTS = [
  { value: 'dayoff', label: 'Most days off' },
  { value: 'start', label: 'Latest start' },
  { value: 'gaps', label: 'Fewest gaps' },
];
const sorters = {
  dayoff: (a, b) => b.summary.daysOff.length - a.summary.daysOff.length || DAYS.indexOf(a.summary.daysOff[0]) - DAYS.indexOf(b.summary.daysOff[0]),
  start: (a, b) => String(b.summary.earliest).localeCompare(String(a.summary.earliest)),
  gaps: (a, b) => a.summary.gaps - b.summary.gaps,
};

/** The page's shape while it loads: the tabs, the groups to swap into as cards with a week each. */
function SwapSkeleton() {
  return (
    <div className="m08-x" role="status" aria-busy="true" aria-label="Loading">
      <div className="ot-row" aria-hidden="true">
        {[150, 190, 130].map((w, i) => (
          <Skeleton key={i} width={w} height={36} />
        ))}
      </div>
      <div className="ot-grid ot-grid--3" aria-hidden="true">
        {[0, 1, 2].map((i) => (
          <Skeleton key={i} width="100%" height={240} />
        ))}
      </div>
    </div>
  );
}

export default function SwapGroupsPage() {
  const toast = useToast();
  const [params, setParams] = useSearchParams();
  const [sort, setSort] = useState('dayoff');
  const [chosen, setChosen] = useState(() => new Set()); // desired group ids for a new request
  const [fullWeek, setFullWeek] = useState(null); // { title, description, sessions } shown in a modal
  const [confirmSend, setConfirmSend] = useState(false);
  const [toAccept, setToAccept] = useState(null);
  const [toWithdraw, setToWithdraw] = useState(null);
  const [gone, setGone] = useState({}); // request id -> why taking it failed ("no longer available")
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState('');
  const [findMotion, setFindMotion] = useState(null); // 'leaving' | 'entering' | null: the Withdraw transition

  // The three reads start together and the page appears once all three have answered; each one that failed is reported where
  // it is used (not the whole page): the groups (Find a group), my requests (My requests), the requests for my group.
  const settled = (p) => p.then((value) => ({ value }), (err) => ({ error: errorMessage(err) }));
  const readAll = useCallback(
    () =>
      parallel({
        dest: () => settled(fetchSwapDestinations()), // swap destinations (req 34)
        requests: () => settled(fetchMySwapRequests()), // my swap requests (req 38)
        available: () => settled(fetchAvailableSwapRequests()), // requests I can take (req 36)
      }),
    []
  );
  const q = useApi(readAll, []);
  const [live, setLive] = useState(null); // after an action: the newer answers, shown over the first ones
  const src = live ?? q.data;
  const load = useCallback(async () => {
    setLive(await readAll());
    setGone({});
  }, [readAll]);
  const retry = () => {
    setLive(null);
    q.retry();
  };
  const data = src?.dest.value ?? null;
  const requests = src?.requests.value ?? null;
  const available = src?.available.value?.items ?? null;
  const destError = src?.dest.error ?? '';
  const requestsError = src?.requests.error ?? '';
  const availableError = src?.available.error ?? '';

  const current = data?.current;
  const courses = useMemo(() => current?.entries.map((e) => e.course) ?? [], [current]);
  // One colour per course, the same on every week and in the full-week modal (from the student's own course order)
  const toneOf = useCallback((code) => (Math.max(0, courses.findIndex((c) => c.code === code)) % 5) + 1, [courses]);
  const currentSummary = useMemo(() => (current ? weekSummary(current.entries) : null), [current]);
  const totalHours = courses.reduce((sum, c) => sum + (c.creditHours ?? 0), 0);
  const groups = useMemo(
    () => (data?.groups ?? []).map((g) => ({ ...g, summary: weekSummary(g.entries) })).sort(sorters[sort]),
    [data, sort]
  );
  const closed = data ? data.term.swapOpen === false : false;
  const openRequest = requests?.items.find((r) => r.status === 'Open');
  const pastRequests = requests?.items.filter((r) => r.status !== 'Open') ?? [];
  const canChoose = !closed && !openRequest;
  const chosenGroups = groups.filter((g) => chosen.has(g._id));
  const wantsMine = new Set((available ?? []).map((a) => a.fromGroup.studyGroup)); // groups with a two-way matching request

  // Hey Slotify, "watch it fill it in" (frontend/src/assistant/targets.md): it ticks the proposed groups in THIS selection only;
  // nothing is sent from here (a request is sent only through the assistant's confirm-by-yes, or Send swap request).
  const [suggestedIds, setSuggestedIds] = useState(null); // the ids it ticked, until sent or reset
  const [before, setBefore] = useState(null); // the selection before it ticked them
  const sameIds = (set, ids) => Boolean(ids) && set.size === ids.length && ids.every((id) => set.has(id));
  useAssistFill(
    'swap.desired',
    groups.length && canChoose
      ? (labels) => {
          const ids = groups.filter((g) => labels.includes(g.studyGroup)).map((g) => g._id);
          setBefore((b) => b ?? new Set(chosen));
          setChosen(new Set(ids));
          setSuggestedIds(ids);
        }
      : null
  );
  // groups the user ticked themselves (not exactly what Hey Slotify ticked) are their own unsaved choice
  useAssistDirty(chosen.size > 0 && !sameIds(chosen, suggestedIds));
  const isSuggested = (id) => Boolean(suggestedIds?.includes(id)) && chosen.has(id);
  useAssistEvents({
    // sent by confirm-by-yes: reload (shows the open request)
    onRefresh: () => {
      setChosen(new Set());
      setSuggestedIds(null);
      setBefore(null);
      load();
    },
    // cancelled / refused: back to the selection before, unless the user changed the ticks since
    onReset: () => {
      if (sameIds(chosen, suggestedIds)) setChosen(before ?? new Set());
      setSuggestedIds(null);
      setBefore(null);
    },
  });

  // The tab (?tab=). Default: My requests while I have an open request, else Find a group.
  // Old links (?tab=open, from Home or a notification): Requests for my group when there is a match, else My requests.
  const raw = params.get('tab');
  const tab =
    raw === 'open'
      ? available?.length
        ? 'requests'
        : 'mine'
      : TABS.some((t) => t.value === raw)
        ? raw
        : openRequest
          ? 'mine'
          : 'find';
  const setTab = (value) =>
    setParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        next.set('tab', value);
        return next;
      },
      { replace: true }
    );
  // With an open request or after the deadline Find a group lists no groups (only a message), so its tab has no count
  const counts = { find: canChoose ? groups.length : null, requests: available ? available.length : null, mine: requests ? requests.items.length : null };

  const toggle = (id) =>
    setChosen((cur) => {
      const next = new Set(cur);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const showWeek = (title, summary) =>
    setFullWeek({
      title,
      description: `${dayOffLine(summary)} · Earliest start ${summary.earliest ?? '—'} · Latest end ${summary.latestEnd ?? '—'}`,
      sessions: summary.sessions,
    });

  const send = async () => {
    setBusy(true);
    setActionError('');
    try {
      const request = await submitSwapRequest(chosenGroups.map((g) => g._id));
      toast(`Swap request sent for ${groupsText(request.desiredGroups)}`);
      setConfirmSend(false);
      setChosen(new Set());
      await load();
    } catch (err) {
      setActionError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const withdraw = async () => {
    setBusy(true);
    setActionError('');
    try {
      await withdrawSwapRequest(toWithdraw._id);
      toast('Swap request withdrawn');
      setToWithdraw(null);
      // On Find a group: the message fades out, then the groups come in one after another (swap-groups.css)
      if (tab === 'find') {
        setFindMotion('leaving');
        await new Promise((r) => setTimeout(r, 220));
      }
      await load();
      if (tab === 'find') {
        setFindMotion('entering');
        setTimeout(() => setFindMotion(null), 900);
      }
    } catch (err) {
      setActionError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const accept = async () => {
    setBusy(true);
    try {
      const res = await completeSwapRequest(toAccept._id);
      toast(`Swap completed: you are now in ${res.studyGroup}`);
      setToAccept(null);
      setChosen(new Set());
      await load();
    } catch (err) {
      // e.g. another student took it first: the request says so; nothing changed in this student's schedule
      setGone((g) => ({ ...g, [toAccept._id]: errorMessage(err) }));
      setToAccept(null);
    } finally {
      setBusy(false);
    }
  };

  const closeDialogs = () => {
    setConfirmSend(false);
    setToAccept(null);
    setToWithdraw(null);
    setActionError('');
  };

  // The swap deadline, on the tabs row: "Swaps close 15 Dec 2026 · 20 days left" (or, muted, "Swaps closed on 15 Dec 2026")
  const deadline = data?.term.swapDeadline;
  const left = deadline ? daysLeft(deadline) : null;
  const deadlineFact = deadline ? (
    <p className={`m08-close${closed ? ' is-closed' : left <= 3 ? ' is-soon' : ''}`} title={formatDeadline(deadline)}>
      {closed ? 'Swaps closed on' : 'Swaps close'} <b>{formatDate(deadline)}</b>
      {!closed && (
        <>
          {' · '}
          <em>{plural(left, 'day')} left</em>
        </>
      )}
    </p>
  ) : null;

  // Req 35: my current group is filled in automatically and can't be edited: one slim line above the groups, with my
  // week in the full-week pop-up
  const myGroupLine = current ? (
    <p className="m08-mygroup">
      <span className="m08-x-muted">Your group:</span> <strong>{current.studyGroup}</strong>
      <span className="m08-x-muted">
        {' · '}
        {dayOffLine(currentSummary)} · {plural(DAYS.length - currentSummary.daysOff.length, 'day')} on campus ·{' '}
      </span>
      <button type="button" className="m08-link m08-link--inline" onClick={() => showWeek(`Your group · ${current.studyGroup}`, currentSummary)}>
        See my schedule
      </button>
    </p>
  ) : null;

  // Find a group while a request is open, or after the deadline: one centred message instead of the groups
  const findMessage = closed ? (
    <EmptyState
      icon="lock"
      title={`Swaps closed on ${deadline ? formatDate(deadline) : 'the deadline'}`}
      description="You can still see your past requests in My requests."
      action={
        <div className="m08-findmsg__actions">
          <Button variant="secondary" onClick={() => setTab('mine')}>
            View requests
          </Button>
        </div>
      }
    />
  ) : openRequest ? (
    <EmptyState
      icon="clock"
      title="You already have a swap request"
      description={
        <span className="m08-findmsg__lines">
          {/* the request drawn as a route: my group ┈┈→ the group(s) I asked for */}
          <span
            className="m08-route"
            role="img"
            aria-label={`From ${openRequest.currentGroup.studyGroup} to ${groupsText(openRequest.desiredGroups, ' or ')}`}
          >
            <span className="m08-route__group">
              <span className="m08-route__label">Your group</span>
              {openRequest.currentGroup.studyGroup}
            </span>
            <span className="m08-route__line" aria-hidden="true">
              <Icon name="arrowRight" size={16} />
            </span>
            <span className="m08-route__targets">
              {openRequest.desiredGroups.map((g, i) => (
                <Fragment key={g.studyGroup}>
                  {i > 0 && <span className="m08-route__or">or</span>}
                  <span className="m08-route__group is-to">
                    <span className="m08-route__label">Wants</span>
                    {g.studyGroup}
                  </span>
                </Fragment>
              ))}
            </span>
          </span>
          <span className="m08-findmsg__status">
            <span className="m08-pulse" aria-hidden="true" />
            Waiting for a swap · Sent {formatDate(openRequest.submittedAt)}
          </span>
          <span>You can only have one request at a time. To pick different groups, withdraw this one first.</span>
        </span>
      }
      action={
        <div className="m08-findmsg__actions">
          <Button variant="secondary" onClick={() => setTab('mine')}>
            View request
          </Button>
          {openRequest.canWithdraw !== false && (
            <Button variant="secondary" onClick={() => setToWithdraw(openRequest)}>
              Withdraw
            </Button>
          )}
        </div>
      }
    />
  ) : null;

  return (
    <div className="m08-swap">
      <PageHeader title="Swap Groups" />

      <PageState request={q} skeleton={<SwapSkeleton />} errorTitle="Could not load the groups">
      {() => (
      <>
      {destError && (
        <Alert tone="danger" title="Could not load the groups">
          {destError}{' '}
          <Button size="sm" variant="secondary" onClick={retry}>
            Try again
          </Button>
        </Alert>
      )}

      {/* not in a group: the card fills the page down to the bottom, the message centred in it */}
      {data && !current && (
        <div className="m08-x m08-x--center">
          <EmptyState
            icon="users"
            title="You're not in a study group yet"
            description="Once the coordinator assigns you to a group, the groups you could swap into appear here."
          />
        </div>
      )}

      {current && (
        <>
          {/* After the deadline the closed state shows on the tabs row ("Swaps closed on …", every tab) and in the
              notice bar on Find a group; no separate banner */}
          <div className="m08-x">
            <div className="m08-tabrow">
            {/* the shared underlined tabs, exactly as on Academic history and My wallet (count in a chip) */}
            <Tabs label="Swap groups" tabs={TABS.map((t) => ({ id: t.value, label: t.label, count: counts[t.value] ?? undefined }))} value={tab} onChange={setTab} />
            {deadlineFact}
            </div>

            {/* ---------- Find a group (reqs 34-35) ---------- */}
            {tab === 'find' && (
              <section
                id="m08-panel-find"
                role="tabpanel"
                aria-label="Find a group"
                className={`m08-find${findMessage ? ' m08-find--message' : ''}${findMotion ? ` is-${findMotion}` : ''}`}
              >
                {/* An open request, or the deadline passed: only the centred message (no groups, sort or send bar) */}
                {findMessage ?? (
                <>
                {myGroupLine}
                <div className="m08-find__head">
                  <div className="m08-find__titles">
                    <p className="m08-find__count">
                      {groups.length === 1 ? '1 group' : `${groups.length} groups`} with exactly your {plural(courses.length, 'course')}
                    </p>
                    <p className="m08-x-muted">Tick every group you'd accept; one request can name several.</p>
                  </div>
                  {groups.length > 1 && <SortMenu value={sort} onChange={setSort} />}
                </div>

                {groups.length === 0 ? (
                  <p className="m08-x-muted">No other group has exactly your courses this term, so there is no group to swap into.</p>
                ) : (
                  <ul className="m08-grps">
                    {groups.map((g, i) => {
                      const isChosen = chosen.has(g._id);
                      return (
                        <li key={g._id} className={`m08-grp${isChosen ? ' is-chosen' : ''}${isSuggested(g._id) ? ' hs-suggested' : ''}`} style={{ '--m08-i': i }} {...assistTarget('swap.group', g.studyGroup)}>
                          <div className="m08-grp__head">
                            <span className="m08-grp__who">
                              <span className="m08-grp__label">Swap to</span>
                              <span className="m08-grp__name">{g.studyGroup}</span>
                              {isSuggested(g._id) && <SuggestedTag />}
                            </span>
                            {wantsMine.has(g.studyGroup) && <span className="m08-grp__match">Matches your request</span>}
                            <Checkbox checked={isChosen} onChange={() => toggle(g._id)} aria-label={`Accept group ${g.studyGroup}`} />
                          </div>
                          <SwapWeekThumb sessions={g.summary.sessions} toneOf={toneOf} label={`Week of group ${g.studyGroup}`} />
                          <div className="m08-grp__foot">
                            {g.isFull && <Badge tone="neutral">Full · you'll move if a swap is found</Badge>}
                            <span className="m08-x-muted">{factsLine(g.summary)}</span>
                            <button type="button" className="m08-link" onClick={() => showWeek(`Group ${g.studyGroup}`, g.summary)}>
                              See full schedule
                            </button>
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                )}

                {/* Req 35: send the request for the ticked groups */}
                {groups.length > 0 && (
                  <div className="m08-sendbar" role="region" aria-label="Your selection" {...assistTarget('swap.send')}>
                    {chosenGroups.length ? (
                      <span>
                        <strong>{groupsText(chosenGroups)}</strong> selected as {chosenGroups.length === 1 ? 'a group' : 'groups'} you would accept
                      </span>
                    ) : (
                      <span className="m08-x-muted">No group ticked yet</span>
                    )}
                    <div className="m08-sendbar__actions">
                      {chosenGroups.length > 0 && (
                        <button type="button" className="m08-link" onClick={() => setChosen(new Set())}>
                          Clear
                        </button>
                      )}
                      <Button variant="primary" icon="send" disabled={!chosenGroups.length} onClick={() => setConfirmSend(true)}>
                        Send swap request
                      </Button>
                    </div>
                  </div>
                )}
                </>
                )}
              </section>
            )}

            {/* ---------- Requests for my group (reqs 36-37): only two-way matches ---------- */}
            {tab === 'requests' && (
              <section id="m08-panel-requests" role="tabpanel" aria-label="Requests for my group" className="m08-reqs">
                {availableError && (
                  <Alert tone="danger" title="Could not load the requests for your group">
                    {availableError}{' '}
                    <Button size="sm" variant="secondary" onClick={load}>
                      Try again
                    </Button>
                  </Alert>
                )}
                {available && available.length > 0 ? (
                  available.map((a) => (
                    <RequestForMe
                      key={a._id}
                      request={a}
                      current={current}
                      currentSummary={currentSummary}
                      toneOf={toneOf}
                      failed={gone[a._id]}
                      closed={closed}
                      onTake={() => setToAccept(a)}
                      onRefresh={load}
                      onFullWeek={(summary) => showWeek(`Group ${a.fromGroup.studyGroup}`, summary)}
                    />
                  ))
                ) : availableError ? null : (
                  <p className="m08-x-muted">
                    {closed
                      ? 'No open requests for your group.'
                      : openRequest
                        ? `No match yet. When a student in ${groupsText(openRequest.desiredGroups, ' or ')} asks for your group, their request appears here.`
                        : 'Send a swap request with the groups you want. Only requests from those groups that want your group appear here.'}
                  </p>
                )}
              </section>
            )}

            {/* ---------- My requests (reqs 38-39) ---------- */}
            {tab === 'mine' && (
              <section id="m08-panel-mine" role="tabpanel" aria-label="My requests" className="m08-mine">
                {requestsError && (
                  <Alert tone="danger" title="Could not load your requests">
                    {requestsError}{' '}
                    <Button size="sm" variant="secondary" onClick={load}>
                      Try again
                    </Button>
                  </Alert>
                )}
                {requestsError ? null : !openRequest && pastRequests.length === 0 ? (
                  <p className="m08-x-muted">
                    No swap requests yet.{' '}
                    <button type="button" className="m08-link m08-link--inline" onClick={() => setTab('find')}>
                      Find a group
                    </button>{' '}
                    to send one.
                  </p>
                ) : (
                  <>
                    <div className="m08-mine__open" {...assistTarget('swap.myrequest')}>
                      <h2 className="m08-x-h3">Open request</h2>
                      {openRequest ? (
                        <DataTable
                          caption="Open swap request"
                          roomy
                          rows={[openRequest]}
                          columns={[
                            ...requestColumns,
                            { key: 'date', header: 'Date', width: 170, render: () => <span className="m08-x-muted">Waiting for a match</span> },
                            {
                              key: 'action',
                              width: 110,
                              header: <span className="ot-sr-only">Action</span>,
                              align: 'right',
                              render: (r) =>
                                r.canWithdraw !== false ? (
                                  <Button size="sm" variant="secondary" className="m08-openreq__withdraw" onClick={() => setToWithdraw(r)} {...assistTarget('swap.withdraw')}>
                                    Withdraw
                                  </Button>
                                ) : null,
                            },
                          ]}
                        />
                      ) : (
                        <p className="m08-x-muted">None open. Tick the groups you'd accept in Find a group to send one.</p>
                      )}
                    </div>

                    {pastRequests.length > 0 && (
                      <div className="m08-mine__past">
                        <h2 className="m08-x-h3">Past requests</h2>
                        <DataTable
                          caption="Past swap requests"
                          roomy
                          rows={pastRequests}
                          columns={[
                            ...requestColumns,
                            { key: 'date', header: 'Date', width: 170, render: (r) => statusDate(r) },
                          ]}
                        />
                      </div>
                    )}
                  </>
                )}
              </section>
            )}
          </div>
        </>
      )}

      </>
      )}
      </PageState>

      {/* A full week (a group, my group, or the schedule saved with a request) */}
      <Modal open={Boolean(fullWeek)} onClose={() => setFullWeek(null)} icon="calendar" title={fullWeek?.title ?? ''} description={fullWeek?.description} width={1080}>
        {/* the same course colours as the small weeks (WeekGrid's color is 0-based) */}
        {fullWeek && <WeekGrid sessions={fullWeek.sessions.map((s) => ({ ...s, color: toneOf(s.code) - 1 }))} showRooms />}
      </Modal>

      <ConfirmDialog open={confirmSend} onClose={closeDialogs} onConfirm={send} loading={busy} tone="primary" title="Send Swap Request?" confirmLabel="Send request">
        <div className="ot-col" style={{ gap: 'var(--space-2)' }}>
          {/* req 35: the current group is filled in automatically and can't be changed */}
          <span>
            You'll move from <strong>{current?.studyGroup}</strong> to <strong>{groupsText(chosenGroups)}</strong>. Any student in{' '}
            {chosenGroups.length > 1 ? 'those groups' : groupsText(chosenGroups)} who wants your group can accept it.
          </span>
          {actionError && <Alert tone="danger">{actionError}</Alert>}
        </div>
      </ConfirmDialog>

      <ConfirmDialog open={Boolean(toAccept)} onClose={closeDialogs} onConfirm={accept} loading={busy} tone="primary" title="Take This Group?" confirmLabel={`Take group ${toAccept?.fromGroup.studyGroup ?? ''}`}>
        <span>
          You'll move to <strong>{toAccept?.fromGroup.studyGroup}</strong> with all its slots, and the other student moves to {current?.studyGroup}.
        </span>
      </ConfirmDialog>

      <ConfirmDialog open={Boolean(toWithdraw)} onClose={closeDialogs} onConfirm={withdraw} loading={busy} title="Withdraw Swap Request?" confirmLabel="Withdraw">
        <div className="ot-col" style={{ gap: 'var(--space-2)' }}>
          <span>You can choose groups and send a new request later.</span>
          {actionError && <Alert tone="danger">{actionError}</Alert>}
        </div>
      </ConfirmDialog>
    </div>
  );
}

/** "Sort by Most days off ▾": a small dropdown at the top right of Find a group. */
function SortMenu({ value, onChange }) {
  const [open, setOpen] = useState(false);
  const ref = useRef(null);
  const close = useCallback(() => setOpen(false), []);
  useDismiss(ref, open, close);
  const label = SORTS.find((s) => s.value === value)?.label;
  return (
    <div className="m08-sort" ref={ref}>
      <button type="button" className="m08-sort__btn" aria-haspopup="listbox" aria-expanded={open} onClick={() => setOpen((v) => !v)}>
        <span className="m08-x-muted">Sort by</span> <strong>{label}</strong>
        <Icon name="chevDown" size={14} />
      </button>
      {open && (
        <ul className="ot-menu m08-sort__menu" role="listbox" aria-label="Sort groups by">
          {SORTS.map((s) => (
            <li
              key={s.value}
              role="option"
              aria-selected={s.value === value}
              tabIndex={0}
              className="ot-menu__item"
              onClick={() => {
                onChange(s.value);
                close();
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  onChange(s.value);
                  close();
                }
              }}
            >
              {s.label}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** "Wed only", "Sun, Tue, Wed", "None" */
const daysOffShort = (summary) =>
  summary.daysOff.length === 0 ? 'None' : summary.daysOff.length === 1 ? `${summary.daysOff[0].slice(0, 3)} only` : short(summary.daysOff);

const onCampus = (summary) => {
  const n = DAYS.length - summary.daysOff.length;
  return `${n} ${n === 1 ? 'day' : 'days'}`;
};
const classCount = (summary) => `${summary.sessions.length} ${summary.sessions.length === 1 ? 'class' : 'classes'}`;

/** One "what changes" line: old value struck through → new value (just the value when it stays the same). */
function Change({ label, before, after }) {
  return (
    <div className="m08-change">
      <span className="m08-change__label">{label}</span>
      <span className="m08-change__value">
        {before === after ? (
          <strong>{after}</strong>
        ) : (
          <>
            <s>{before}</s> → <strong>{after}</strong>
          </>
        )}
      </span>
    </div>
  );
}

/**
 * Reqs 36-37: a request that wants my group. Their current group, the groups they'd accept, their complete schedule
 * (= my week after), what changes for me, and "Take group". Who sent it is never shown.
 */
function RequestForMe({ request: a, current, currentSummary, toneOf, failed, closed, onTake, onRefresh, onFullWeek }) {
  const theirs = useMemo(() => weekSummary(a.schedule), [a.schedule]);
  const others = (a.desiredGroups ?? []).filter((g) => g.studyGroup !== current.studyGroup);
  return (
    <article className="m08-req" aria-label={`A request from a student in ${a.fromGroup.studyGroup}`} {...assistTarget('swap.offer', a.fromGroup.studyGroup)}>
      <div className="m08-req__head">
        <h2 className="m08-req__title">
          A student in <span className="m08-req__group">{a.fromGroup.studyGroup}</span> wants to swap
        </h2>
        <span className={`m08-x-status ${failed ? 'is-neutral' : 'is-open'}`}>{failed ? 'No longer available' : 'Open'}</span>
      </div>
      <p className="m08-req__meta">
        <span className="m08-x-muted">They'd accept:</span> <strong>{current.studyGroup}</strong> <span className="m08-x-muted">(your group)</span>
        {others.map((g) => (
          <span key={g.studyGroup}>
            <span className="m08-x-muted"> · </span>
            {g.studyGroup}
          </span>
        ))}
        <span className="m08-x-muted"> · sent {shortDate(a.submittedAt)} · you won't see who they are</span>
      </p>

      {failed ? (
        <div className="m08-req__gone">
          <Alert tone="danger" title="Another student already took this swap.">
            {failed} Nothing changed in your schedule.
          </Alert>
          <div>
            <Button size="sm" icon="upDown" onClick={onRefresh}>
              Refresh requests
            </Button>
          </div>
        </div>
      ) : (
        <>
          <div className="m08-req__weeks">
            <div className="m08-req__week">
              <span className="m08-req__weeklabel">Your week now · {current.studyGroup}</span>
              <SwapWeekThumb sessions={currentSummary.sessions} toneOf={toneOf} label={`Your week now · ${current.studyGroup}`} />
            </div>
            <span className="m08-req__arrow" aria-hidden="true">
              <Icon name="arrowRight" size={18} />
            </span>
            <div className="m08-req__week is-after">
              <span className="m08-req__weeklabel">Your week after · {a.fromGroup.studyGroup} (their schedule)</span>
              <SwapWeekThumb sessions={theirs.sessions} toneOf={toneOf} label={`Week of group ${a.fromGroup.studyGroup}`} />
            </div>
            <div className="m08-req__changes">
              <span className="m08-req__weeklabel">What changes</span>
              <Change label="Days off" before={daysOffShort(currentSummary)} after={daysOffShort(theirs)} />
              <Change label="On campus" before={onCampus(currentSummary)} after={onCampus(theirs)} />
              <Change label="Classes" before={classCount(currentSummary)} after={classCount(theirs)} />
            </div>
          </div>
          <div className="m08-req__foot">
            <button type="button" className="m08-link" onClick={() => onFullWeek(theirs)}>
              See their full schedule
            </button>
            <span className="m08-x-muted m08-req__note">They move into {current.studyGroup}. Your courses stay the same.</span>
            {!closed && (
              <Button variant="primary" onClick={onTake} {...assistTarget('swap.accept', a.fromGroup.studyGroup)}>
                Take group {a.fromGroup.studyGroup}
              </Button>
            )}
          </div>
        </>
      )}
    </article>
  );
}
