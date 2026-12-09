import { useEffect, useId, useState } from 'react';
import { Alert, Button, Modal } from '../../../components/ui';
import { requestMandatoryRemoval } from '../meetingsApi';

const MIN_NOTE = 10; // Module 10's endpoint asks for a reason of at least 10 characters

/**
 * "Request removal of CSEN 401" during a meeting (req 64), sent through Module 10's existing endpoint.
 * course: { code, reasons: [{ key, label, allowed, why }] } from the plan; only the reasons that apply can be picked.
 * onSent(code) after the Coordinator got the request.
 */
export default function RemovalRequestModal({ course, studentId, onClose, onSent }) {
  const [reason, setReason] = useState(null);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const noteId = useId();
  const groupId = useId();

  useEffect(() => {
    setReason(course?.reasons.find((r) => r.allowed && r.key !== 'other')?.key ?? null);
    setNote('');
    setError('');
  }, [course]);

  const send = async () => {
    setBusy(true);
    setError('');
    try {
      await requestMandatoryRemoval(studentId, { courseCode: course.code, reasonType: reason, reason: note.trim() });
      onSent(course.code);
    } catch (err) {
      const extra = err?.response?.data?.errors;
      setError([err?.response?.data?.message ?? err.message, ...(Array.isArray(extra) ? extra : [])].join(' '));
    } finally {
      setBusy(false);
    }
  };

  const short = note.trim().length < MIN_NOTE;
  return (
    <Modal
      open={Boolean(course)}
      onClose={onClose}
      title={course ? `Request removal of ${course.code}` : 'Request removal'}
      description="The Coordinator decides. The course stays in the term until then."
      width={560}
      className="pl-removal"
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="primary" icon="send" loading={busy} disabled={!reason || short} onClick={send}>
            Send request
          </Button>
        </>
      }
    >
      {course && (
        <>
          <div className="ot-field">
            <span id={groupId}>Reason</span>
            <div className="pl-reasons" role="radiogroup" aria-labelledby={groupId}>
              {course.reasons.map((r) => (
                <label key={r.key} className={`pl-reason${r.allowed ? '' : ' is-off'}${reason === r.key ? ' is-on' : ''}`}>
                  <input type="radio" name="removal-reason" value={r.key} checked={reason === r.key} disabled={!r.allowed} onChange={() => setReason(r.key)} />
                  <span>
                    <span className="pl-reason__label">{r.label}</span>
                    {r.why && <span className="pl-reason__why">{r.why}</span>}
                  </span>
                </label>
              ))}
            </div>
          </div>
          <div className="ot-field">
            <label htmlFor={noteId}>Note for the Coordinator</label>
            <textarea id={noteId} className="pl-textarea" rows={3} maxLength={1000} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Why this course should come out of the term" />
            <span className="pl-hint">{short ? `At least ${MIN_NOTE} characters` : `${note.length}/1000`}</span>
          </div>
          {error && <Alert tone="danger" title="Could not send the request">{error}</Alert>}
        </>
      )}
    </Modal>
  );
}
