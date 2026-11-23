import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Alert, Badge, Button, Card, Checkbox, ConfirmDialog, EmptyState, Icon, Modal, PageHeader, Spinner, useToast } from '../../../components/ui';
import { useDismiss } from '../../../hooks';
import { errorMessage } from '../../../api/client';
import { DAYS } from '../../../constants/enums';
import { completeSwapRequest, fetchAvailableSwapRequests, fetchMySwapRequests, fetchSwapDestinations, submitSwapRequest, withdrawSwapRequest } from '../api';
import { slotIndexOf, toCalendarSessions } from '../schedule';
import WeekGrid from '../components/WeekGrid';
import SwapWeekThumb from '../components/SwapWeekThumb';
import '../swap-groups.css';

/**
 * Swap groups (Module 8, normal students), one page:
 *  - Your request      my open request (req 38) with "Withdraw request" (req 39); "Show past requests" opens my
 *                      completed / withdrawn / expired ones
 *  - For you           every open request that names MY group (req 36; who sent it is never shown): my week now vs
 *                      my week after, what changes, and "Take group" (req 37: both students exchange groups and every
 *                      slot; if someone else was faster the card says so and nothing changes)
 *  - Your current group
 *  - Eligible groups   req 34: groups with exactly the same courses (same term, major, semester), sortable; req 35: tick
 *                      every group you'd accept and send ONE request (one open request at a time)
 * Old links with ?tab=open scroll to the requests for my group (then the param is removed).
 * After the swap deadline the groups can still be compared, but no request can be sent or taken.
 */

const DAY = 24 * 60 * 60 * 1000;
const formatDate = (d) => new Date(d).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
const formatDeadline = (d) =>
  new Date(d).toLocaleString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
const shortDate = (d) => new Date(d).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
const groupsText = (groups, sep = ', ') => groups.map((g) => g.studyGroup).join(sep);
const daysLeft = (d) => Math.max(0, Math.ceil((new Date(d).getTime() - Date.now()) / DAY));

// Swap request statuses (req 38) -> badge colour
const STATUS_TONE = { Open: 'purple', Completed: 'success', Withdrawn: 'neutral', Expired: 'danger' };

/** When a past request changed: "Completed 21 Oct", "Withdrawn 4 Nov", "Expired at the deadline". */
function pastStatusText(r) {
  if (r.status === 'Completed') return r.completedAt ? `Completed ${shortDate(r.completedAt)}` : 'Completed';
  if (r.status === 'Withdrawn') return r.withdrawnAt ? `Withdrawn ${shortDate(r.withdrawnAt)}` : 'Withdrawn';
  if (r.status === 'Expired') return r.expiredAt ? `Expired ${shortDate(r.expiredAt)}` : 'Expired at the deadline';
  return r.status;
}

/** Days off, earliest start, latest end (with its day) and gaps of a group's week, to compare groups at a glance. */
function weekSummary(entries) {
  const sessions = toCalendarSessions(entries);
  const daysOff = DAYS.filter((d) => !sessions.some((s) => s.day === d));
  const starts = sessions.map((s) => s.startTime).sort();
  const last = [...sessions].sort((a, b) => a.endTime.localeCompare(b.endTime)).at(-1);
  // Gaps: free slots between a day's first and last class
  const gaps = DAYS.reduce((sum, d) => {
    const cols = sessions.filter((s) => s.day === d).map(slotIndexOf).filter((c) => c >= 0);
    return cols.length ? sum + (Math.max(...cols) - Math.min(...cols) + 1 - new Set(cols).size) : sum;
  }, 0);
  return { sessions, daysOff, earliest: starts[0] ?? null, latestEnd: last ? `${last.endTime} ${last.day.slice(0, 3)}` : null, gaps };
}
const short = (days) => days.map((d) => d.slice(0, 3)).join(', ');
const daysOffText = (summary) => (summary.daysOff.length ? short(summary.daysOff) : 'None');
const dayOffChip = (summary) => (summary.daysOff.length ? `${short(summary.daysOff)} off` : 'No day off');
const weekChips = (summary) => [dayOffChip(summary), summary.earliest && `Starts ${summary.earliest}`, summary.latestEnd && `Ends ${summary.latestEnd}`].filter(Boolean);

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

export default function SwapGroupsPage() {
  const toast = useToast();
  const [params, setParams] = useSearchParams();
  const requestsRef = useRef(null);
  const [data, setData] = useState(null); // swap destinations (req 34)
  const [requests, setRequests] = useState(null); // my swap requests (req 38)
  const [available, setAvailable] = useState(null); // requests I can take (req 36)
  const [error, setError] = useState('');
  const [sort, setSort] = useState('dayoff');
  const [chosen, setChosen] = useState(() => new Set()); // desired group ids for a new request
  const [fullWeek, setFullWeek] = useState(null); // { title, description, sessions } shown in a modal
  const [pastOpen, setPastOpen] = useState(false);
  const [confirmSend, setConfirmSend] = useState(false);
  const [toAccept, setToAccept] = useState(null);
  const [toWithdraw, setToWithdraw] = useState(null);
  const [gone, setGone] = useState({}); // request id -> why taking it failed ("no longer available")
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState('');

  const load = useCallback(
    () =>
      Promise.all([fetchSwapDestinations(), fetchMySwapRequests(), fetchAvailableSwapRequests()])
        .then(([d, r, a]) => {
          setData(d);
          setRequests(r);
          setAvailable(a.items);
          setGone({});
        })
        .catch((err) => setError(errorMessage(err))),
    []
  );
  useEffect(() => {
    load();
  }, [load]);

  // Old links (?tab=open, e.g. from Home or a notification): go to the requests for my group, then clean the URL.
  useEffect(() => {
    if (params.get('tab') !== 'open' || !data) return;
    requestsRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    setParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        next.delete('tab');
        return next;
      },
      { replace: true }
    );
  }, [params, data, setParams]);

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
      description: `${dayOffChip(summary)} · Earliest start ${summary.earliest ?? '—'} · Latest end ${summary.latestEnd ?? '—'}`,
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
      await load();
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
      // e.g. another student took it first: the card says so; nothing changed in this student's schedule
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

  const deadline = data?.term.swapDeadline;
  const deadlinePill = deadline ? (
    <span className={`m08-deadline${closed ? ' is-closed' : ''}`}>
      <Icon name="clock" size={15} />
      {closed ? (
        <>Closed {formatDeadline(deadline)}</>
      ) : (
        <>
          <strong>Closes {formatDeadline(deadline)}</strong> · {daysLeft(deadline)} days left
        </>
      )}
    </span>
  ) : null;

  return (
    <div className="m08-swap">
      <PageHeader
        title="Swap groups"
        subtitle={`Move your whole schedule to another group with exactly the same ${courses.length ? `${courses.length} ` : ''}courses.`}
        breadcrumbs={[{ label: 'My schedule', to: '/my-schedule' }, { label: 'Swap group' }]}
        actions={deadlinePill}
      />

      {error && <Alert tone="danger" title="Could not load the groups">{error}</Alert>}
      {!data && !error && <Spinner />}

      {data && !current && (
        <Card>
          <EmptyState
            icon="users"
            title="You're not in a study group yet"
            description="Once the coordinator assigns you to a group, the groups you could swap into appear here."
          />
        </Card>
      )}

      {current && (
        <>
          {closed && (
            <Alert tone="warning" title="The swap deadline has passed">
              You can still compare the groups, but you can no longer send or take a swap request.
            </Alert>
          )}

          {/* Your request (req 38-39) + past requests */}
          {(openRequest || pastRequests.length > 0) && (
            <div className="m08-reqbar">
              <div className="m08-reqbar__row">
                <span className="m08-reqbar__label">Your request</span>
                {openRequest ? (
                  <>
                    <span className="m08-gchip">{openRequest.currentGroup.studyGroup}</span>
                    <Icon name="arrowRight" size={14} />
                    {openRequest.desiredGroups.map((g) => (
                      <span key={g.studyGroup} className="m08-gchip is-target">
                        {g.studyGroup}
                      </span>
                    ))}
                    <Badge tone="purple">Open · waiting for a match</Badge>
                    <span className="m08-hint">Sent {shortDate(openRequest.submittedAt)}</span>
                  </>
                ) : (
                  <span className="m08-hint">None open. Tick the groups you'd accept below to send one.</span>
                )}
                <span className="m08-reqbar__spacer" />
                {pastRequests.length > 0 && (
                  <button type="button" className="m08-reqbar__past" aria-expanded={pastOpen} onClick={() => setPastOpen((v) => !v)}>
                    {pastOpen ? 'Hide' : 'Show'} past requests <span className="m08-count">{pastRequests.length}</span>
                  </button>
                )}
                {openRequest && openRequest.canWithdraw !== false && (
                  <Button size="sm" variant="secondary" className="m08-btn-danger" onClick={() => setToWithdraw(openRequest)}>
                    Withdraw request
                  </Button>
                )}
              </div>
              {pastOpen && (
                <ul className="m08-past">
                  {pastRequests.map((r) => (
                    <li key={r._id} className="m08-past__row">
                      <span className="m08-past__groups">
                        {r.currentGroup.studyGroup} → {groupsText(r.desiredGroups, ' or ')}
                      </span>
                      <span className="m08-hint">Sent {formatDate(r.submittedAt)}</span>
                      <Badge tone={STATUS_TONE[r.status] ?? 'neutral'}>{pastStatusText(r)}</Badge>
                      <button
                        type="button"
                        className="m08-link"
                        onClick={() =>
                          setFullWeek({
                            title: `Your ${r.currentGroup.studyGroup} schedule when you sent the request`,
                            description: `Sent ${formatDate(r.submittedAt)} · groups you accepted: ${groupsText(r.desiredGroups)}`,
                            sessions: toCalendarSessions(r.currentSchedule),
                          })
                        }
                      >
                        View
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}

          {/* Matches (req 36-37): only requests that want my group AND come from a group I asked for */}
          {!closed && available && available.length === 0 && (
            <p className="m08-foryou__none">
              <Icon name="info" size={15} />
              {openRequest
                ? `No match yet. When a student in ${groupsText(openRequest.desiredGroups, ' or ')} asks for your group, their request appears here.`
                : "Send a swap request with the groups you want. Only requests from those groups that want your group appear here."}
            </p>
          )}
          <div ref={requestsRef} className="m08-foryou">
            {(available ?? []).map((a) => (
              <ForYouCard
                key={a._id}
                request={a}
                count={available.length}
                current={current}
                currentSummary={currentSummary}
                toneOf={toneOf}
                failed={gone[a._id]}
                closed={closed}
                onTake={() => setToAccept(a)}
                onRefresh={load}
                onFullWeek={(summary) => showWeek(`Group ${a.fromGroup.studyGroup}`, summary)}
              />
            ))}
          </div>

          {/* Your current group */}
          <section className="m08-section">
            <div className="m08-section__head">
              <h2 className="m08-section__title">Your current group</h2>
              <span className="m08-hint">Filled in from your processed schedule. It can't be edited.</span>
            </div>
            <div className="m08-current">
              <div className="m08-current__group">
                <span className="m08-eyebrow">Group</span>
                <span className="m08-current__name">{current.studyGroup}</span>
                <span className="m08-hint">
                  {courses.length} courses · {totalHours} h
                </span>
              </div>
              <div className="m08-current__week">
                <SwapWeekThumb sessions={currentSummary.sessions} toneOf={toneOf} />
              </div>
              <Fact label="Days off" value={daysOffText(currentSummary)} />
              <Fact label="Starts" value={currentSummary.earliest ?? '—'} />
              <Fact label="Ends" value={currentSummary.latestEnd ?? '—'} />
              <Button variant="secondary" onClick={() => showWeek(`Your group · ${current.studyGroup}`, currentSummary)}>
                See full schedule
              </Button>
            </div>
          </section>

          {/* Eligible groups (req 34-35) */}
          <section className="m08-section">
            <div className="m08-section__head">
              <div className="m08-section__titles">
                <h2 className="m08-section__title">
                  Eligible groups <span className="m08-section__count">· {groups.length} with the same courses</span>
                </h2>
                <span className="m08-hint">
                  {openRequest
                    ? 'You have an open request. Withdraw it to choose other groups; open requests expire at the swap deadline.'
                    : "Tick every group you'd accept. One request can name several groups."}
                </span>
              </div>
              {groups.length > 1 && <SortMenu value={sort} onChange={setSort} />}
            </div>

            {groups.length === 0 ? (
              <p className="m08-hint">No other group has exactly your courses this term, so there is no group to swap into.</p>
            ) : (
              <div className="m08-groups">
                {groups.map((g) => {
                  const isChosen = chosen.has(g._id);
                  return (
                    <div key={g._id} className={`m08-gcard${isChosen ? ' is-chosen' : ''}`}>
                      <div className="m08-gcard__head">
                        <div className="m08-gcard__titles">
                          <span className="m08-gcard__name">{g.studyGroup}</span>
                          {wantsMine.has(g.studyGroup) && <Badge tone="purple">Matches your request</Badge>}
                        </div>
                        <Checkbox
                          checked={isChosen}
                          disabled={!canChoose}
                          onChange={() => toggle(g._id)}
                          aria-label={`Accept group ${g.studyGroup}`}
                          title={canChoose ? undefined : closed ? 'The swap deadline has passed' : 'Withdraw your open request to choose again'}
                        />
                      </div>
                      <SwapWeekThumb sessions={g.summary.sessions} toneOf={toneOf} />
                      <div className="m08-chips">
                        {weekChips(g.summary).map((c) => (
                          <span key={c} className="m08-chip">
                            {c}
                          </span>
                        ))}
                      </div>
                      <div className="m08-gcard__foot">
                        <button type="button" className="m08-link" onClick={() => showWeek(`Group ${g.studyGroup}`, g.summary)}>
                          See full schedule
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {/* Legend: course colours, day off, what the columns are */}
            <div className="m08-legend">
              {courses.map((c) => (
                <span key={c.code} className="m08-legend__item">
                  <span className="m08-legend__swatch" style={{ '--m08-fg': `var(--course-${toneOf(c.code)}-fg)` }} />
                  {c.code} {c.name}
                </span>
              ))}
              <span className="m08-legend__item">
                <span className="m08-legend__swatch is-off" />
                Day off
              </span>
              <span className="m08-legend__item">Columns 1–5 are the day's slots, 08:15 to 17:15</span>
            </div>
          </section>

          {/* Req 35: send the request for the ticked groups */}
          {canChoose && chosenGroups.length > 0 && (
            <div className="m08-sendbar" role="region" aria-label="Your selection">
              <span>
                <strong>{groupsText(chosenGroups)}</strong> selected as {chosenGroups.length === 1 ? 'a group' : 'groups'} you would accept
              </span>
              <div className="m08-sendbar__actions">
                <button type="button" className="m08-sendbar__clear" onClick={() => setChosen(new Set())}>
                  Clear
                </button>
                <button type="button" className="m08-sendbar__send" onClick={() => setConfirmSend(true)}>
                  Send swap request
                </button>
              </div>
            </div>
          )}
        </>
      )}

      {/* A full week (a group, my group, or the schedule saved with a request) */}
      <Modal open={Boolean(fullWeek)} onClose={() => setFullWeek(null)} icon="calendar" title={fullWeek?.title ?? ''} description={fullWeek?.description} width={1080}>
        {/* the same course colours as the small weeks (WeekGrid's color is 0-based) */}
        {fullWeek && <WeekGrid sessions={fullWeek.sessions.map((s) => ({ ...s, color: toneOf(s.code) - 1 }))} showRooms />}
      </Modal>

      <ConfirmDialog open={confirmSend} onClose={closeDialogs} onConfirm={send} loading={busy} tone="primary" title="Send swap request?" confirmLabel="Send request">
        <div className="ot-col" style={{ gap: 'var(--space-2)' }}>
          <span>
            Move from <strong>{current?.studyGroup}</strong> to <strong>{groupsText(chosenGroups, ' or ')}</strong>. Anyone in those groups who
            wants yours can complete the swap.
          </span>
          {actionError && <Alert tone="danger">{actionError}</Alert>}
        </div>
      </ConfirmDialog>

      <ConfirmDialog open={Boolean(toAccept)} onClose={closeDialogs} onConfirm={accept} loading={busy} tone="primary" title="Take this group?" confirmLabel={`Take group ${toAccept?.fromGroup.studyGroup ?? ''}`}>
        <span>
          You move from <strong>{current?.studyGroup}</strong> to <strong>{toAccept?.fromGroup.studyGroup}</strong>, with every slot of that
          group. The other student moves into {current?.studyGroup}.
        </span>
      </ConfirmDialog>

      <ConfirmDialog open={Boolean(toWithdraw)} onClose={closeDialogs} onConfirm={withdraw} loading={busy} title="Withdraw swap request?" confirmLabel="Withdraw">
        <div className="ot-col" style={{ gap: 'var(--space-2)' }}>
          <span>
            This cancels your whole request to move to <strong>{toWithdraw && groupsText(toWithdraw.desiredGroups, ' or ')}</strong>
            {toWithdraw?.desiredGroups.length > 1 ? ', for every group it names' : ''}. You can then choose groups again.
          </span>
          {actionError && <Alert tone="danger">{actionError}</Alert>}
        </div>
      </ConfirmDialog>
    </div>
  );
}

/** "Sort by Most days off ▾": a small dropdown at the top right of Eligible groups. */
function SortMenu({ value, onChange }) {
  const [open, setOpen] = useState(false);
  const ref = useRef(null);
  const close = useCallback(() => setOpen(false), []);
  useDismiss(ref, open, close);
  const label = SORTS.find((s) => s.value === value)?.label;
  return (
    <div className="m08-sort" ref={ref}>
      <button type="button" className="m08-sort__btn" aria-haspopup="listbox" aria-expanded={open} onClick={() => setOpen((v) => !v)}>
        <span className="m08-hint">Sort by</span> <strong>{label}</strong>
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

/** Reqs 36-37: a request that names my group: my week now → my week after, what changes, and "Take group". */
function ForYouCard({ request: a, count, current, currentSummary, toneOf, failed, closed, onTake, onRefresh, onFullWeek }) {
  const theirs = useMemo(() => weekSummary(a.schedule), [a.schedule]);
  return (
    <div className="m08-foryou__card">
      <div className="m08-foryou__head">
        <div>
          <span className="m08-foryou__eyebrow">
            Matches your request · {count} match{count === 1 ? '' : 'es'}
          </span>
          <h2 className="m08-foryou__title">Swap with a student in {a.fromGroup.studyGroup}</h2>
          <span className="m08-hint">
            They want your group {current.studyGroup}, and {a.fromGroup.studyGroup} is one of the groups you asked for. Posted{' '}
            {shortDate(a.submittedAt)}. You won't see who they are.
          </span>
        </div>
        {failed ? <Badge tone="neutral">No longer available</Badge> : <Badge tone="purple">Open</Badge>}
      </div>

      {failed ? (
        <div className="m08-foryou__gone">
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
          <div className="m08-foryou__body">
            <div className="m08-foryou__week">
              <span className="m08-foryou__weeklabel">Your week now · {current.studyGroup}</span>
              <SwapWeekThumb sessions={currentSummary.sessions} toneOf={toneOf} />
            </div>
            <span className="m08-foryou__arrow" aria-hidden="true">
              <Icon name="arrowRight" size={20} />
            </span>
            <div className="m08-foryou__week">
              <span className="m08-foryou__weeklabel is-after">Your week after · {a.fromGroup.studyGroup}</span>
              <SwapWeekThumb sessions={theirs.sessions} toneOf={toneOf} />
            </div>
            <div className="m08-foryou__changes">
              <span className="m08-foryou__weeklabel">What changes</span>
              <Change label="Days off" before={daysOffShort(currentSummary)} after={daysOffShort(theirs)} />
              <Change label="First class" before={currentSummary.earliest ?? '—'} after={theirs.earliest ?? '—'} />
              <Change label="Last class" before={currentSummary.latestEnd ?? '—'} after={theirs.latestEnd ?? '—'} />
            </div>
          </div>
          <div className="m08-foryou__foot">
            <Button variant="secondary" onClick={() => onFullWeek(theirs)}>
              See their full schedule
            </Button>
            <span className="m08-foryou__note">
              They move into {current.studyGroup}. Your courses stay the same.
            </span>
            {!closed && (
              <Button variant="primary" onClick={onTake}>
                Take group {a.fromGroup.studyGroup}
              </Button>
            )}
          </div>
        </>
      )}
    </div>
  );
}

/** One fact of the current-group card: small label above, value below. */
function Fact({ label, value }) {
  return (
    <div className="m08-fact">
      <span className="m08-fact__label">{label}</span>
      <span className="m08-fact__value">{value}</span>
    </div>
  );
}
