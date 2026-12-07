import { useCallback, useEffect, useState } from 'react';
import { PageHeader, Card, Button, Badge, StatusBadge, Alert, Spinner, EmptyState, ConfirmDialog, useToast } from '../../../components/ui';
import { errorMessage } from '../../../api/client';
import { fetchMySlotChanges, withdrawSlotChange } from '../api';
import { TYPE_LABEL } from '../groupText';
import GroupWhen from '../components/GroupWhen';
import RequestChangeModal from '../components/RequestChangeModal';

/**
 * MODULE 7, reqs 40-42 (Advising Student): ask for a change to one assigned group, follow the answer, withdraw.
 *   Your groups     each course's lecture / tutorial / lab, with "Request a change" (req 40)
 *   Your requests   status, the advisor's answer and any new group (req 41), "Withdraw" on pending ones (req 42)
 * The student only asks; an Advisor or the Coordinator decides (Module 5).
 */

const STATUS_LABEL = { pending: 'Pending', approved: 'Approved', rejected: 'Rejected', withdrawn: 'Withdrawn' };
const ROLE_LABEL = { advisor: 'Advisor', coordinator: 'Coordinator' };
const TYPES = ['lecture', 'tutorial', 'lab'];

const dateText = (date) => new Date(date).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' , timeZone: 'Africa/Cairo' });

const box = { padding: '14px 16px', border: '1px solid var(--border)', borderRadius: 'var(--radius-list)' };

export default function ScheduleChangesPage() {
  const toast = useToast();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [requesting, setRequesting] = useState(null); // the group item being changed
  const [withdrawing, setWithdrawing] = useState(null); // the request being withdrawn
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => {
    fetchMySlotChanges()
      .then((res) => {
        setData(res);
        setError('');
      })
      .catch((err) => setError(errorMessage(err)))
      .finally(() => setLoading(false));
  }, []);

  useEffect(load, [load]);

  const withdraw = async () => {
    setBusy(true);
    try {
      await withdrawSlotChange(withdrawing._id);
      toast('Your request was withdrawn.');
      setWithdrawing(null);
      load();
    } catch (err) {
      toast(errorMessage(err), { tone: 'danger' });
      setWithdrawing(null);
      load();
    } finally {
      setBusy(false);
    }
  };

  const schedule = data?.schedule;
  const canRequest = Boolean(schedule?.canRequest);

  // one card per course, listing its lecture / tutorial / lab
  const courses = [];
  for (const item of data?.groups ?? []) {
    let course = courses.find((c) => c.course._id === item.course._id);
    if (!course) courses.push((course = { course: item.course, items: [] }));
    course.items.push(item);
  }

  return (
    <>
      <PageHeader title="Schedule Changes" subtitle="Ask for a different lecture, tutorial or lab group. You ask, and your advisor decides." />
      {error && <Alert tone="danger">{error}</Alert>}

      {loading ? (
        <Spinner />
      ) : (
        <div className="ot-col" style={{ gap: 'var(--space-4)' }}>
          {schedule?.canRequest ? (
            <Alert tone="info">{`You can ask for changes until ${dateText(schedule.term.advisingDeadline)}.`}</Alert>
          ) : (
            <Alert tone="warning">{schedule?.reason ?? 'You do not have an advising schedule for this term yet.'}</Alert>
          )}

          {courses.length > 0 && (
            <Card>
              <div className="ot-col" style={{ gap: 12 }}>
                <strong>Your groups</strong>
                {courses.map(({ course, items }) => (
                  <div key={course._id} className="ot-col" style={{ ...box, gap: 12 }}>
                    <span>
                      <strong className="ot-mono">{course.code}</strong>
                      {` · ${course.name}`}
                    </span>
                    {TYPES.map((t) => items.find((i) => i.slotType === t)).filter(Boolean).map((item) => (
                      <div key={item.slotType} className="ot-row" style={{ justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: 12 }}>
                        <div className="ot-col" style={{ gap: 4 }}>
                          <strong style={{ fontSize: 14 }}>{`${TYPE_LABEL[item.slotType]} · group ${item.group.groupNumber}`}</strong>
                          <GroupWhen sessions={item.group.sessions} />
                        </div>
                        {item.pendingRequestId ? (
                          <Badge tone="warning">Change requested</Badge>
                        ) : (
                          canRequest && (
                            <Button size="sm" variant="ghost" icon="swap" onClick={() => setRequesting(item)}>
                              Request a change
                            </Button>
                          )
                        )}
                      </div>
                    ))}
                  </div>
                ))}
              </div>
            </Card>
          )}

          <Card>
            <div className="ot-col" style={{ gap: 12 }}>
              <strong>Your requests</strong>
              {data?.requests.length ? (
                data.requests.map((r) => (
                  <div key={r._id} className="ot-col" style={{ ...box, gap: 12 }}>
                    <div className="ot-row" style={{ justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: 12 }}>
                      <div className="ot-col" style={{ gap: 2 }}>
                        <span>
                          <strong className="ot-mono">{r.course.code}</strong>
                          {` · ${r.course.name}`}
                        </span>
                        <span className="ot-muted">{`${TYPE_LABEL[r.slotType]} · sent on ${dateText(r.createdAt)}`}</span>
                      </div>
                      <div className="ot-row" style={{ gap: 10 }}>
                        <StatusBadge status={STATUS_LABEL[r.status]} />
                        {r.status === 'pending' && (
                          <Button size="sm" variant="ghost" onClick={() => setWithdrawing(r)}>
                            Withdraw
                          </Button>
                        )}
                      </div>
                    </div>

                    {r.currentGroup && (
                      <div className="ot-col" style={{ gap: 4 }}>
                        <span className="ot-muted" style={{ fontSize: 12, fontWeight: 600 }}>{`Current group: ${r.currentGroup.groupNumber}`}</span>
                        <GroupWhen sessions={r.currentGroup.sessions} />
                      </div>
                    )}
                    {r.status === 'pending' && r.wantedGroup && (
                      <div className="ot-col" style={{ gap: 4 }}>
                        <span className="ot-muted" style={{ fontSize: 12, fontWeight: 600 }}>{`Wanted group: ${r.wantedGroup.groupNumber}`}</span>
                        <GroupWhen sessions={r.wantedGroup.sessions} />
                      </div>
                    )}
                    {r.status === 'approved' && r.replacementGroup && (
                      <div className="ot-col" style={{ gap: 4 }}>
                        <span style={{ fontSize: 12, fontWeight: 600, color: 'var(--success)' }}>{`Your new group: ${r.replacementGroup.groupNumber}`}</span>
                        <GroupWhen sessions={r.replacementGroup.sessions} />
                      </div>
                    )}
                    {r.note && (
                      <div className="ot-col" style={{ gap: 4 }}>
                        <span className="ot-muted" style={{ fontSize: 12, fontWeight: 600 }}>Your note</span>
                        <span style={{ fontSize: 14, whiteSpace: 'pre-wrap' }}>{r.note}</span>
                      </div>
                    )}
                    {(r.status === 'approved' || r.status === 'rejected') && (
                      <div className="ot-col" style={{ gap: 4, padding: '10px 12px', borderRadius: 'var(--radius-list)', background: 'var(--surface-alt)' }}>
                        <span className="ot-muted" style={{ fontSize: 12, fontWeight: 600 }}>
                          {`Response${r.reviewedBy ? ` from ${r.reviewedBy.fullName} (${ROLE_LABEL[r.reviewedBy.role] ?? r.reviewedBy.role})` : ''}${r.reviewedAt ? ` · ${dateText(r.reviewedAt)}` : ''}`}
                        </span>
                        <span style={{ fontSize: 14, whiteSpace: 'pre-wrap' }}>{r.responseNote || 'No message was added.'}</span>
                      </div>
                    )}
                    {r.status === 'withdrawn' && r.withdrawnAt && <span className="ot-muted">{`You withdrew this request on ${dateText(r.withdrawnAt)}.`}</span>}
                  </div>
                ))
              ) : (
                <EmptyState icon="swap" title="No requests yet" description="When you ask for a group change, you can follow its answer here." />
              )}
            </div>
          </Card>
        </div>
      )}

      <RequestChangeModal open={Boolean(requesting)} group={requesting} onClose={() => setRequesting(null)} onSent={load} />
      <ConfirmDialog
        open={Boolean(withdrawing)}
        onClose={() => setWithdrawing(null)}
        onConfirm={withdraw}
        loading={busy}
        tone="info"
        title="Withdraw This Request?"
        confirmLabel="Withdraw request"
      >
        {withdrawing && `Your ${withdrawing.course.code} ${withdrawing.slotType} stays as it is. You can send a new request later.`}
      </ConfirmDialog>
    </>
  );
}
