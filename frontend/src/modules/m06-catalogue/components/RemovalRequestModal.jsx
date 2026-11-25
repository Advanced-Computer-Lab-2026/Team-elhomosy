import { useEffect, useState } from 'react';
import { Alert, Button, Modal, useToast } from '../../../components/ui';
import { errorMessage } from '../../../api/client';
import { requestMandatoryRemoval } from '../../m10-academic/api';

/**
 * Req 64 (Advisor): ask the coordinator to remove a mandatory course from an advising student's schedule, with the
 * existing POST /academic/:studentId/mandatory-removal. Only the valid cases can be picked; the note is required.
 *   course { code, name } · studentId · onSent() after the request is created
 */
const REASONS = [
  { value: 'wrong_designation_makeup', label: 'Wrong makeup designation' },
  { value: 'deferral_over_157_hours', label: 'Deferral: student completed more than 157 hours' },
  { value: 'deferral_restricted_pair', label: 'Deferral: restricted CS/Math/Physics pair this term' },
];

export default function RemovalRequestModal({ open, onClose, course, studentId, onSent }) {
  const toast = useToast();
  const [reasonType, setReasonType] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [tried, setTried] = useState(false);

  useEffect(() => {
    if (!open) return;
    setReasonType('');
    setNote('');
    setError('');
    setTried(false);
  }, [open]);

  const missing = !reasonType ? 'Choose why the course should be removed.' : !note.trim() ? 'Write a short note for the coordinator.' : '';
  const send = async () => {
    setTried(true);
    if (missing) return;
    setBusy(true);
    setError('');
    try {
      await requestMandatoryRemoval(studentId, { courseCode: course.code, reasonType, reason: note.trim() });
      toast('Removal request sent to the coordinator');
      onSent?.();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={() => !busy && onClose()}
      icon="outArrow"
      title={course ? `Request removal of ${course.code}` : 'Request removal'}
      description={course?.name}
      width={520}
      footer={
        <>
          <Button variant="ghost" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button variant="primary" icon="send" loading={busy} onClick={send}>
            Send request
          </Button>
        </>
      }
    >
      <div className="m06-rr">
        {error && (
          <Alert tone="danger" title="Not sent">
            {error}
          </Alert>
        )}
        <fieldset className="m06-rr__reasons">
          <legend>Reason</legend>
          {REASONS.map((r) => (
            <label key={r.value} className={`m06-rr__opt${reasonType === r.value ? ' is-on' : ''}`}>
              <input type="radio" name="m06-rr-reason" value={r.value} checked={reasonType === r.value} onChange={() => setReasonType(r.value)} />
              {r.label}
            </label>
          ))}
        </fieldset>
        <label className="m06-rr__note">
          <span>Note for the coordinator</span>
          <textarea rows={3} value={note} maxLength={1000} onChange={(e) => setNote(e.target.value)} placeholder="e.g. The makeup grade was recorded under the wrong term." />
        </label>
        {tried && missing && <span className="m06-rr__err" role="alert">{missing}</span>}
      </div>
    </Modal>
  );
}
