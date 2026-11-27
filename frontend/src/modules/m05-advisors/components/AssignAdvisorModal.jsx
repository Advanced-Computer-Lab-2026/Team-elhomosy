import { useEffect, useState } from 'react';
import { Modal, Button, Select, TextField, Alert, useToast } from '../../../components/ui';
import { errorMessage } from '../../../api/client';
import { assignAdvisor, fetchAdvisors } from '../api';
import AdvisorHistoryTimeline from './AdvisorHistoryTimeline';
import '../assign-advisor.css';

/**
 * Req 14: assign (no advisor yet) or reassign an advisor to one advising student.
 * Only advisors IN the advising system can be chosen. The backend keeps the student's schedule, requests,
 * plans and every earlier assignment (history rows are only ever added).
 * student = { _id, fullName, studentId, advisor: { _id, fullName } | null }
 * history (optional) = the student's advisor history rows [{ createdAt, action, advisor, previousAdvisor, reason,
 *   performedBy }], newest first: shown as a short timeline, since this is when the previous advisors matter.
 */
export default function AssignAdvisorModal({ student, open, onClose, onDone, history }) {
  const toast = useToast();
  const [advisors, setAdvisors] = useState([]);
  const [advisorId, setAdvisorId] = useState();
  const [reason, setReason] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const current = student?.advisor ?? null;

  useEffect(() => {
    if (!open) return;
    setAdvisorId(undefined);
    setReason('');
    setError('');
    setSaving(false);
    fetchAdvisors({ inSystem: 'true', limit: 100 })
      .then(({ items }) => setAdvisors(items))
      .catch((err) => setError(errorMessage(err)));
  }, [open]);

  const options = advisors
    .filter((a) => a._id !== current?._id)
    .map((a) => ({ value: a._id, label: `${a.fullName} (${a.assignedCount} student${a.assignedCount === 1 ? '' : 's'})` }));

  const submit = async () => {
    if (!advisorId) return;
    setSaving(true);
    try {
      const { student: updated } = await assignAdvisor(student._id, advisorId, reason.trim());
      toast(`${updated.student.assignedAdvisor.fullName} is now ${student.fullName.split(' ')[0]}'s advisor`);
      onDone?.();
      onClose();
    } catch (err) {
      setError(errorMessage(err));
      setSaving(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={current ? 'Reassign Advisor' : 'Assign Advisor'}
      description={student ? `${student.fullName} · ${student.studentId}` : undefined}
      className="m05-pop"
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="primary" icon="check" disabled={!advisorId} loading={saving} onClick={submit}>
            {current ? 'Reassign' : 'Assign'}
          </Button>
        </>
      }
    >
      <div className="m05-pop__body">
        <dl className="m05-pop__rows">
          <div className="m05-pop__row">
            <dt>Current advisor</dt>
            <dd>{current?.fullName ?? 'Unassigned'}</dd>
          </div>
        </dl>
        <Select label="New advisor" options={options} value={advisorId} onChange={setAdvisorId} placeholder="Choose an advisor…" />
        {current && (
          <TextField
            label="Reason (optional)"
            placeholder="e.g. Balancing advisor workload"
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            maxLength={200}
          />
        )}
        <AdvisorHistoryTimeline history={history ?? []} />
        {error && <Alert tone="danger">{error}</Alert>}
        <p className="m05-pop__fine">The student's schedule, requests, plans and advisor history are kept. The new advisor gets a notification.</p>
      </div>
    </Modal>
  );
}
