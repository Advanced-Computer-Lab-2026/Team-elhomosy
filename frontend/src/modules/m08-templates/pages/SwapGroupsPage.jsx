import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { toneForStatus } from '../../../config/statusTones';
import { Alert, Badge, Tabs, Button, Checkbox, ConfirmDialog, DataTable, EmptyState, Icon, Modal, PageHeader, PageState, Skeleton, useToast } from '../../../components/ui';
import { parallel, useApi } from '../../../hooks';
import { useDismiss } from '../../../hooks';
import { errorMessage } from '../../../api/client';
import { DAYS } from '../../../constants/enums';
import { acceptSwapChain, declineSwapChain, fetchMySwapChains, fetchMySwapRequests, fetchSwapDestinations, submitSwapRequest, withdrawChainAccept, withdrawSwapRequest } from '../api';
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
 *  Tabs     (?tab=find|chains|mine; default: My requests while I have an open request, else Find a group; old links
 *           with ?tab=open or ?tab=requests land on Chains when there is one, else on My requests)
 *   - Find a group (req 34): the groups with exactly my courses, each with its complete week, sortable. Req 35: tick
 *     every group I'd accept and send ONE request (one open request at a time; the groups are hidden while one is open).
 *   - Chains (reqs 36-37, and loops of 3 or 4): every loop of students who can trade groups with me, 2-person swaps and
 *     longer loops in one list. Each card shows who moves where (groups only, never names), my week now and after, and who
 *     has accepted. I Accept or Decline; when EVERY student in the loop has accepted, the swap runs by itself (one
 *     transaction, everyone moves or nobody). Declining cancels the loop for everybody; my request stays open for others.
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
  { value: 'chains', label: 'Chains' },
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
  const [toAccept, setToAccept] = useState(null); // the chain I am about to accept
  const [toDecline, setToDecline] = useState(null);
  const [toWithdraw, setToWithdraw] = useState(null);
  const [gone, setGone] = useState({}); // chain key -> why accepting it failed ("no longer works")
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState('');
  const [findMotion, setFindMotion] = useState(null); // 'leaving' | 'entering' | null: the Withdraw transition

  // The three reads start together and the page appears once all three have answered; each one that failed is reported where
  // it is used (not the whole page): the groups (Find a group), my requests (My requests), my chains (Chains).
  const settled = (p) => p.then((value) => ({ value }), (err) => ({ error: errorMessage(err) }));
  const readAll = useCallback(
    () =>
      parallel({
        dest: () => settled(fetchSwapDestinations()), // swap destinations (req 34)
        requests: () => settled(fetchMySwapRequests()), // my swap requests (req 38)
        chains: () => settled(fetchMySwapChains()), // the swap chains I can accept (reqs 36-37)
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
  const chains = src?.chains.value?.items ?? null;
  const destError = src?.dest.error ?? '';
  const requestsError = src?.requests.error ?? '';
  const chainsError = src?.chains.error ?? '';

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
  const wantsMine = new Set((chains ?? []).map((c) => c.myTo)); // groups I would move into through a chain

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
    raw === 'open' || raw === 'requests'
      ? chains?.length
        ? 'chains'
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
  const counts = { find: canChoose ? groups.length : null, chains: chains ? chains.length : null, mine: requests ? requests.items.length : null };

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
      const res = await acceptSwapChain(toAccept.key);
      setToAccept(null);
      if (res.completed) {
        setChosen(new Set());
        toast(`Swap completed: you are now in ${res.myGroup}`);
      } else {
        toast(`You accepted. ${res.acceptedCount} of ${res.size} students have accepted so far`);
      }
      await load();
    } catch (err) {
      // e.g. a student withdrew their request meanwhile: the chain no longer works and nothing changed in this schedule
      setGone((g) => ({ ...g, [toAccept.key]: errorMessage(err) }));
      setToAccept(null);
    } finally {
      setBusy(false);
    }
  };

  const undoAccept = async (chain) => {
    try {
      await withdrawChainAccept(chain.key);
      toast('You took your answer back');
      await load();
    } catch (err) {
      toast(errorMessage(err), { tone: 'danger' });
    }
  };

  const decline = async () => {
    setBusy(true);
    try {
      await declineSwapChain(toDecline.key);
      toast('Chain declined. Your swap request is still open');
      setToDecline(null);
      await load();
    } catch (err) {
      setGone((g) => ({ ...g, [toDecline.key]: errorMessage(err) }));
      setToDecline(null);
    } finally {
      setBusy(false);
    }
  };

  const closeDialogs = () => {
    setConfirmSend(false);
    setToAccept(null);
    setToDecline(null);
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

            {/* ---------- Chains (reqs 36-37): every loop of students who can trade groups with me ---------- */}
            {tab === 'chains' && (
              <section id="m08-panel-chains" role="tabpanel" aria-label="Chains" className="m08-reqs">
                {chainsError && (
                  <Alert tone="danger" title="Could not load your chains">
                    {chainsError}{' '}
                    <Button size="sm" variant="secondary" onClick={load}>
                      Try again
                    </Button>
                  </Alert>
                )}
                {chains && chains.length > 0 ? (
                  chains.map((c) => (
                    <ChainCard
                      key={c.key}
                      chain={c}
                      currentSummary={currentSummary}
                      failed={gone[c.key]}
                      closed={closed}
                      onAccept={() => setToAccept(c)}
                      onDecline={() => setToDecline(c)}
                      onUndo={() => undoAccept(c)}
                      onRefresh={load}
                      onFullWeek={(summary) => showWeek(`Group ${c.myTo}`, summary)}
                    />
                  ))
                ) : chainsError ? null : (
                  <p className="m08-x-muted">
                    {closed
                      ? 'No chains.'
                      : openRequest
                        ? `No chain yet. When students in other groups want to trade places with you and ${groupsText(openRequest.desiredGroups, ' or ')}, the loop appears here for everyone in it to accept.`
                        : 'Send a swap request with the groups you want. When a loop of students can trade places, it appears here.'}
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

      <ConfirmDialog open={Boolean(toAccept)} onClose={closeDialogs} onConfirm={accept} loading={busy} tone="primary" title="Accept This Chain?" confirmLabel="Accept chain">
        <span>
          You'll move from <strong>{toAccept?.myFrom}</strong> to <strong>{toAccept?.myTo}</strong> with all its slots.{' '}
          {toAccept && toAccept.acceptedCount === toAccept.size - 1
            ? 'You are the last one: the swap runs as soon as you accept.'
            : 'The swap runs when every student in the chain has accepted.'}
        </span>
      </ConfirmDialog>

      <ConfirmDialog open={Boolean(toDecline)} onClose={closeDialogs} onConfirm={decline} loading={busy} title="Decline This Chain?" confirmLabel="Decline chain">
        <span>The chain is cancelled for everyone in it. Your swap request stays open, so other chains can still form.</span>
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
 * The chain drawn as a loop: one circle per student (their current group), an arrow from each to the group they move into.
 * A filled circle has accepted, a dashed empty one is still waiting; "YOU" marks me. The middle says how many have accepted.
 */
function ChainLoop({ chain: c }) {
  const n = c.size;
  const W = 420;
  const H = 320;
  const cx = W / 2;
  const cy = H / 2;
  const R = 112;
  const NODE = 40;
  const angle = (i) => (n === 2 ? [Math.PI, 0][i] : (2 * Math.PI * i) / n - Math.PI / 2);
  const at = (i) => ({ x: cx + (n === 2 ? 150 : R) * Math.cos(angle(i)), y: cy + (n === 2 ? 150 : R) * Math.sin(angle(i)) });
  const bend = n === 2 ? 38 : 20; // arrows curve the same way round, so two students swapping get two separate arrows
  return (
    <svg className="m08-loop" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`Chain of ${n} students, ${c.acceptedCount} accepted`}>
      <defs>
        <marker id={`m08-head-${c.key}`} viewBox="0 0 10 10" refX="8" refY="5" markerWidth="7" markerHeight="7" orient="auto">
          <path d="M0 0 L10 5 L0 10 z" fill="var(--primary)" />
        </marker>
      </defs>
      {c.members.map((_, i) => {
        const a = at(i);
        const b = at((i + 1) % n);
        const len = Math.hypot(b.x - a.x, b.y - a.y);
        const ux = (b.x - a.x) / len;
        const uy = (b.y - a.y) / len;
        const pad = NODE + 5;
        const p1 = { x: a.x + ux * pad, y: a.y + uy * pad };
        const p2 = { x: b.x - ux * (pad + 3), y: b.y - uy * (pad + 3) };
        const ctrl = { x: (p1.x + p2.x) / 2 - uy * bend, y: (p1.y + p2.y) / 2 + ux * bend };
        const d = `M ${p1.x} ${p1.y} Q ${ctrl.x} ${ctrl.y} ${p2.x} ${p2.y}`;
        return (
          <g key={`e${i}`}>
            <path className="m08-loop__arrow" d={d} markerEnd={`url(#m08-head-${c.key})`} />
            <circle className="m08-loop__dot" r="3.2" aria-hidden="true">
              <animateMotion dur="2.6s" begin={`${i * 0.5}s`} path={d} repeatCount="indefinite" />
            </circle>
          </g>
        );
      })}
      {c.members.map((m, i) => {
        const p = at(i);
        return (
          <g key={`n${i}`} className={`m08-loop__node${m.accepted ? ' is-accepted' : ''}${m.isMe ? ' is-me' : ''}`}>
            {m.isMe && <circle className="m08-loop__me" cx={p.x} cy={p.y} r={NODE + 6} />}
            <circle className="m08-loop__circle" cx={p.x} cy={p.y} r={NODE} />
            <text x={p.x} y={p.y} textAnchor="middle" dominantBaseline="central">{m.from}</text>
            {m.accepted && (
              <g transform={`translate(${p.x + NODE * 0.72} ${p.y - NODE * 0.72})`}>
                <circle className="m08-loop__tick" r="9" />
                <path d="M-4 0.5 L-1 3.5 L4.5 -3" className="m08-loop__tickmark" />
              </g>
            )}
            <text className="m08-loop__who" x={p.x} y={p.y + NODE + 15} textAnchor="middle">{m.isMe ? 'YOU' : m.accepted ? 'ACCEPTED' : 'WAITING'}</text>
          </g>
        );
      })}
    </svg>
  );
}

/**
 * Reqs 36-37, and loops of 3 or 4: one swap chain, drawn as a loop (see ChainLoop). Groups only, never names. Next to it:
 * where I move, what my new week looks like in one line, "See my new schedule", and Accept / Decline (or Undo once I accepted).
 */
function ChainCard({ chain: c, currentSummary, failed, closed, onAccept, onDecline, onUndo, onRefresh, onFullWeek }) {
  const after = useMemo(() => weekSummary(c.schedule), [c.schedule]);
  const waiting = c.size - c.acceptedCount;
  return (
    <article className="m08-req m08-chain" aria-label={`A swap chain of ${c.size} students`} {...assistTarget('swap.offer', c.myTo)}>
      <ChainLoop chain={c} />
      <div className="m08-chain__side">
        <div className="m08-chain__titles">
          <div className="m08-chain__titlerow">
            <h2 className="m08-req__title">{c.size === 2 ? 'A swap with another student' : `A chain of ${c.size} students`}</h2>
            <span className={`m08-x-status ${failed ? 'is-neutral' : 'is-open'}`}>{failed ? 'No longer available' : `${c.acceptedCount} of ${c.size} accepted`}</span>
          </div>
          <p className="m08-chain__move">
            You move from <strong>{c.myFrom}</strong> <span aria-hidden="true">→</span> <strong className="m08-req__group">{c.myTo}</strong>
          </p>
        </div>

        {failed ? (
          <div className="m08-req__gone">
            <Alert tone="danger" title="This chain no longer works.">
              {failed} Nothing changed in your schedule.
            </Alert>
            <div>
              <Button size="sm" icon="upDown" onClick={onRefresh}>
                Refresh chains
              </Button>
            </div>
          </div>
        ) : (
          <>
            <p className="m08-x-muted m08-chain__facts">
              Your new week: {factsLine(after)}
            </p>
            <p className="m08-chain__status">
              <span className="m08-chain__legend"><i className="is-on" /> Accepted</span>
              <span className="m08-chain__legend"><i /> Waiting</span>
              <span className="m08-x-muted">
                {c.iAccepted ? `You accepted. Waiting for ${waiting} more.` : waiting === 1 ? 'You are the last one: it runs when you accept.' : 'It runs when everyone accepts.'}
              </span>
            </p>
            <div className="m08-chain__actions">
              <Button variant="secondary" icon="calendar" onClick={() => onFullWeek(after)}>
                See my new schedule
              </Button>
              {!closed &&
                (c.iAccepted ? (
                  <Button variant="secondary" onClick={onUndo}>
                    Undo
                  </Button>
                ) : (
                  <>
                    <Button variant="secondary" onClick={onDecline}>
                      Decline
                    </Button>
                    <Button variant="primary" icon="check" onClick={onAccept} {...assistTarget('swap.accept', c.myTo)}>
                      Accept chain
                    </Button>
                  </>
                ))}
            </div>
          </>
        )}
      </div>
    </article>
  );
}
