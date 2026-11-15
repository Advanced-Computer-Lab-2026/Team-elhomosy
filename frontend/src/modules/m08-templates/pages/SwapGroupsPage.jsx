import { useCallback, useEffect, useMemo, useState } from 'react';
import { Alert, Badge, Button, Card, CardHeader, ConfirmDialog, DataTable, EmptyState, KeyValue, Modal, PageHeader, Section, Spinner, Tag, useToast } from '../../../components/ui';
import { errorMessage } from '../../../api/client';
import { DAYS } from '../../../constants/enums';
import { completeSwapRequest, fetchAvailableSwapRequests, fetchMySwapRequests, fetchSwapDestinations, submitSwapRequest, withdrawSwapRequest } from '../api';
import { shortDay, toCalendarSessions } from '../schedule';
import WeekGrid from '../components/WeekGrid';
import MiniWeek from '../components/MiniWeek';

/** Days off, earliest start and latest end of a group's week, to compare groups at a glance. */
function weekSummary(entries) {
  const sessions = toCalendarSessions(entries);
  const busy = new Set(sessions.map((s) => s.day));
  const starts = sessions.map((s) => s.startTime).sort();
  const ends = sessions.map((s) => s.endTime).sort();
  return {
    sessions,
    daysOff: DAYS.filter((d) => !busy.has(d)).map(shortDay),
    earliest: starts[0] ?? '—',
    latest: ends.at(-1) ?? '—',
  };
}

const formatDate = (d) => new Date(d).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
const daysOffText = (s) => (s.daysOff.length ? s.daysOff.join(', ') : 'None');
const groupsText = (groups) => groups.map((g) => g.studyGroup).join(', ');
const weekText = (s) => `Days off: ${daysOffText(s)}. Earliest start ${s.earliest}, latest end ${s.latest}.`;

// Swap request statuses (req 38) -> badge colour
const STATUS_TONE = { Open: 'purple', Completed: 'success', Withdrawn: 'neutral', Expired: 'danger' };

/** The date and reason of a request's last change, for the history table. */
function lastChange(r) {
  if (r.status === 'Withdrawn') return `${formatDate(r.withdrawnAt)}${r.withdrawnReason ? `: ${r.withdrawnReason}` : ''}`;
  if (r.status === 'Expired') return r.expiredAt ? `${formatDate(r.expiredAt)}: the swap deadline passed` : 'The swap deadline passed';
  if (r.status === 'Completed') return formatDate(r.completedAt);
  return 'Waiting for a student in a desired group';
}

/**
 * Swap groups (Module 8, normal students).
 * Req 34: every study group the student could move to in a whole-schedule swap (same term, major and semester,
 * exactly the same courses), each with its week at a glance and a full schedule.
 * Req 35: choose one or more of them and send ONE swap request; the current group and schedule are added by the server.
 * Req 38: the student's swap requests with their groups and statuses (Open, Completed, Withdrawn, Expired).
 * Req 39: withdraw the open request.
 * Req 36: open requests from other groups that want MY group (who sent them is never shown); "mutual" ones first.
 * Req 37: accept one: the two students exchange groups and every slot.
 * After the swap deadline the groups can still be compared, but no request can be sent.
 * Layout: the groups are compared side by side, so they are the only cards on the page.
 */
export default function SwapGroupsPage() {
  const toast = useToast();
  const [data, setData] = useState(null); // swap destinations (req 34)
  const [requests, setRequests] = useState(null); // my swap requests (req 38)
  const [available, setAvailable] = useState(null); // requests I can accept (req 36)
  const [toAccept, setToAccept] = useState(null);
  const [theirSchedule, setTheirSchedule] = useState(null); // a request whose group's week is shown
  const [error, setError] = useState('');
  const [open, setOpen] = useState(null); // a group shown in full
  const [chosen, setChosen] = useState(() => new Set()); // desired group ids for a new request
  const [confirmSend, setConfirmSend] = useState(false);
  const [toWithdraw, setToWithdraw] = useState(null);
  const [scheduleOf, setScheduleOf] = useState(null); // a request whose saved schedule is shown
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState('');

  const load = useCallback(
    () =>
      Promise.all([fetchSwapDestinations(), fetchMySwapRequests(), fetchAvailableSwapRequests()])
        .then(([d, r, a]) => {
          setData(d);
          setRequests(r);
          setAvailable(a.items);
        })
        .catch((err) => setError(errorMessage(err))),
    []
  );
  useEffect(() => {
    load();
  }, [load]);

  const current = data?.current;
  const groups = useMemo(() => (data?.groups ?? []).map((g) => ({ ...g, summary: weekSummary(g.entries) })), [data]);
  const courses = current?.entries.map((e) => e.course) ?? [];
  const closed = data ? data.term.swapOpen === false : false;
  const openRequest = requests?.items.find((r) => r.status === 'Open');
  const canChoose = !closed && !openRequest;
  const chosenGroups = groups.filter((g) => chosen.has(g._id));

  const toggle = (id) =>
    setChosen((cur) => {
      const next = new Set(cur);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const run = async (action, onDone) => {
    setBusy(true);
    setActionError('');
    try {
      await action();
      onDone?.();
      await load();
    } catch (err) {
      setActionError(errorMessage(err));
      await load(); // e.g. someone else accepted it first: refresh the list
    } finally {
      setBusy(false);
    }
  };

  const send = () =>
    run(async () => {
      const request = await submitSwapRequest(chosenGroups.map((g) => g._id));
      toast(`Swap request sent for ${groupsText(request.desiredGroups)}`);
      setConfirmSend(false);
      setChosen(new Set());
    });

  const withdraw = () =>
    run(async () => {
      await withdrawSwapRequest(toWithdraw._id);
      toast('Swap request withdrawn');
      setToWithdraw(null);
    });

  const accept = () =>
    run(async () => {
      const res = await completeSwapRequest(toAccept._id);
      toast(`Swap completed: you are now in ${res.studyGroup}`);
      setToAccept(null);
      setChosen(new Set());
    });

  const closeDialogs = () => {
    setConfirmSend(false);
    setToAccept(null);
    setToWithdraw(null);
    setActionError('');
  };

  return (
    <>
      <PageHeader title="Swap groups" subtitle="Groups with exactly your courses that you can swap into." />

      {error && <Alert tone="danger" title="Could not load the groups">{error} Refresh the page to try again.</Alert>}
      {!data && !error && <Spinner />}

      {data && !current && (
        <EmptyState
          icon="users"
          title="You're not in a study group yet"
          description="Once the coordinator assigns you to a group, the groups you could swap into appear here."
        />
      )}

      {current && (
        <>
          <div className="ot-row ot-gap-2">
            <span className="ot-strong">Your group: {current.studyGroup}</span>
            {courses.map((c) => (
              <Tag key={c.code}>{c.code}</Tag>
            ))}
            {data.term.swapDeadline &&
              (closed ? (
                <Badge tone="danger">Swap closed {formatDate(data.term.swapDeadline)}</Badge>
              ) : (
                <span className="ot-muted ot-text-sm ot-push">Swap deadline {formatDate(data.term.swapDeadline)}</span>
              ))}
          </div>

          {closed && (
            <Alert tone="warning" title="The swap deadline has passed">
              You can still compare the groups, but you can no longer send or accept a swap request.
            </Alert>
          )}

          {/* Req 39: the one open request, with its withdraw button */}
          {openRequest && (
            <Alert tone="info" icon="swap" title={`Your request to move to ${groupsText(openRequest.desiredGroups)} is open`}>
              <span className="ot-row ot-gap-2">
                Sent {formatDate(openRequest.submittedAt)}. A student in one of these groups can accept it.
                <Button size="sm" variant="danger" icon="x" onClick={() => setToWithdraw(openRequest)}>
                  Withdraw
                </Button>
              </span>
            </Alert>
          )}

          {/* Req 36: requests from other groups that want my group */}
          {available?.length > 0 && (
            <Section title="Swap requests you can accept" description="Who sent them is not shown.">
              <div className="ot-grid ot-grid--2 ot-gap-4 ot-start">
                {available.map((a) => {
                  const summary = weekSummary(a.schedule);
                  return (
                    <Card key={a._id} className={a.mutual ? 'ot-card--attention' : undefined}>
                      <CardHeader title={`Move to ${a.fromGroup.studyGroup}`} action={a.mutual ? <Badge tone="purple">Mutual match</Badge> : null} />
                      <div className="ot-grid ot-grid--3">
                        <KeyValue label="Days off" value={daysOffText(summary)} />
                        <KeyValue label="Earliest start" value={summary.earliest} />
                        <KeyValue label="Sent" value={formatDate(a.submittedAt)} />
                      </div>
                      <MiniWeek sessions={summary.sessions} courses={courses} />
                      <div className="ot-row ot-end ot-gap-2">
                        <Button size="sm" icon="eye" onClick={() => setTheirSchedule({ ...a, summary })}>
                          View full schedule
                        </Button>
                        {!closed && (
                          <Button size="sm" variant="primary" icon="check" onClick={() => setToAccept(a)}>
                            Accept swap
                          </Button>
                        )}
                      </div>
                    </Card>
                  );
                })}
              </div>
            </Section>
          )}

          <Section title="Groups you can move to" description={canChoose && groups.length > 0 ? 'Choose one or more, then send one request.' : undefined}>
            {groups.length === 0 ? (
              <EmptyState icon="swap" title="No other group has exactly your courses" description="There is no group you could swap into this term." />
            ) : (
              <div className="ot-grid ot-grid--2 ot-gap-4 ot-start">
                {groups.map((g) => {
                  const isChosen = canChoose && chosen.has(g._id);
                  const requested = openRequest?.desiredGroups.some((d) => d.studyGroup === g.studyGroup);
                  return (
                    <Card key={g._id} className={isChosen ? 'ot-card--selected' : undefined}>
                      <CardHeader
                        title={`Group ${g.groupNumber} · ${g.studyGroup}`}
                        action={
                          requested ? (
                            <Badge tone="purple">Requested</Badge>
                          ) : canChoose ? (
                            <Button size="sm" variant={isChosen ? 'primary' : 'secondary'} icon={isChosen ? 'check' : 'plus'} onClick={() => toggle(g._id)} aria-pressed={isChosen}>
                              {isChosen ? 'Chosen' : 'Choose'}
                            </Button>
                          ) : null
                        }
                      />
                      <div className="ot-grid ot-grid--3">
                        <KeyValue label="Days off" value={daysOffText(g.summary)} />
                        <KeyValue label="Earliest start" value={g.summary.earliest} />
                        <KeyValue label="Latest end" value={g.summary.latest} />
                      </div>
                      <MiniWeek sessions={g.summary.sessions} courses={courses} />
                      <div className="ot-row ot-end">
                        <Button size="sm" variant="ghost" icon="eye" onClick={() => setOpen(g)}>
                          View full schedule
                        </Button>
                      </div>
                    </Card>
                  );
                })}
              </div>
            )}
          </Section>

          {/* Req 35: send the request for the chosen groups */}
          {canChoose && chosenGroups.length > 0 && (
            <div className="ot-actionbar">
              <span>
                <strong>{chosenGroups.length === 1 ? '1 group chosen' : `${chosenGroups.length} groups chosen`}:</strong> {groupsText(chosenGroups)}
              </span>
              <div className="ot-row ot-gap-2">
                <Button variant="ghost" onClick={() => setChosen(new Set())}>
                  Clear
                </Button>
                <Button variant="primary" icon="send" onClick={() => setConfirmSend(true)}>
                  Send swap request
                </Button>
              </div>
            </div>
          )}
        </>
      )}

      {/* Req 38: every request this term */}
      {requests && current && (
        <Section title="My swap requests">
          <DataTable
            caption="My swap requests"
            rows={requests.items}
            empty={<EmptyState icon="swap" title="No swap requests yet" description="Choose the groups you would like and send a request." />}
            columns={[
              { key: 'submittedAt', header: 'Sent', render: (r) => formatDate(r.submittedAt) },
              { key: 'to', header: 'Desired groups', render: (r) => groupsText(r.desiredGroups) },
              { key: 'status', header: 'Status', render: (r) => <Badge tone={STATUS_TONE[r.status] ?? 'neutral'}>{r.status}</Badge> },
              { key: 'change', header: 'Details', render: (r) => <span className="ot-muted ot-wrap">{lastChange(r)}</span> },
              {
                key: 'actions',
                header: '',
                align: 'right',
                render: (r) => (
                  <div className="ot-row ot-gap-2 ot-end ot-nowrap-row">
                    <Button size="sm" icon="eye" onClick={() => setScheduleOf(r)}>
                      View
                    </Button>
                    {r.canWithdraw && (
                      <Button size="sm" variant="danger" icon="x" onClick={() => setToWithdraw(r)}>
                        Withdraw
                      </Button>
                    )}
                  </div>
                ),
              },
            ]}
          />
        </Section>
      )}

      {/* A group's full week */}
      <Modal open={Boolean(open)} onClose={() => setOpen(null)} title={open ? `Group ${open.groupNumber} · ${open.studyGroup}` : ''} description={open ? weekText(open.summary) : ''} width={1080}>
        {open && <WeekGrid sessions={open.summary.sessions} showRooms />}
      </Modal>

      {/* The schedule saved with a request (the student's schedule when they sent it) */}
      <Modal
        open={Boolean(scheduleOf)}
        onClose={() => setScheduleOf(null)}
        title={scheduleOf ? `Your ${scheduleOf.currentGroup.studyGroup} schedule when you sent the request` : ''}
        description={scheduleOf ? `Sent ${formatDate(scheduleOf.submittedAt)}. Desired groups: ${groupsText(scheduleOf.desiredGroups)}.` : ''}
        width={1080}
      >
        {scheduleOf && <WeekGrid sessions={toCalendarSessions(scheduleOf.currentSchedule)} showRooms />}
      </Modal>

      {/* The week of the group a request comes from */}
      <Modal
        open={Boolean(theirSchedule)}
        onClose={() => setTheirSchedule(null)}
        title={theirSchedule ? `${theirSchedule.fromGroup.studyGroup} schedule` : ''}
        description={theirSchedule ? weekText(theirSchedule.summary) : ''}
        width={1080}
      >
        {theirSchedule && <WeekGrid sessions={theirSchedule.summary.sessions} showRooms />}
      </Modal>

      <ConfirmDialog open={confirmSend} onClose={closeDialogs} onConfirm={send} loading={busy} tone="primary" title="Send swap request?" confirmLabel="Send request">
        <div className="ot-col ot-gap-2">
          <span>
            Move from <strong>{current?.studyGroup}</strong> to <strong>{groupsText(chosenGroups)}</strong>.
          </span>
          {actionError && <Alert tone="danger">{actionError}</Alert>}
        </div>
      </ConfirmDialog>

      <ConfirmDialog open={Boolean(toAccept)} onClose={closeDialogs} onConfirm={accept} loading={busy} tone="primary" title="Accept swap?" confirmLabel="Accept swap">
        <div className="ot-col ot-gap-2">
          <span>
            Move from <strong>{current?.studyGroup}</strong> to <strong>{toAccept?.fromGroup.studyGroup}</strong>.
          </span>
          {actionError && <Alert tone="danger">{actionError}</Alert>}
        </div>
      </ConfirmDialog>

      <ConfirmDialog open={Boolean(toWithdraw)} onClose={closeDialogs} onConfirm={withdraw} loading={busy} title="Withdraw swap request?" confirmLabel="Withdraw">
        <div className="ot-col ot-gap-2">
          <span>
            Your request to move to <strong>{toWithdraw && groupsText(toWithdraw.desiredGroups)}</strong> will be withdrawn.
          </span>
          {actionError && <Alert tone="danger">{actionError}</Alert>}
        </div>
      </ConfirmDialog>
    </>
  );
}
