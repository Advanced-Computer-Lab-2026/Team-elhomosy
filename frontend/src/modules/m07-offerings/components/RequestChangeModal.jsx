import { useEffect, useState } from 'react';
import { Button, Alert, useToast } from '../../../components/ui';
import { errorMessage } from '../../../api/client';
import { requestSlotChange } from '../api';
import { TYPE_LABEL } from '../groupText';
import GroupWhen from './GroupWhen';
import M7Modal from './M7Modal';

const NOTE_MAX = 500;

/**
 * MODULE 7, req 40: the pop-up where an advising student asks to change ONE assigned group.
 *   <RequestChangeModal open group={item} onClose={close} onSent={reload} />
 * `group` is one item of GET /api/offerings/my-slot-changes -> groups:
 *   { course: { _id, code, name }, slotType, group: { groupNumber, sessions }, ... }
 * Reusable: Module 9's My Schedule page can open it too. The student only asks; the advisor picks the new group.
 */
export default function RequestChangeModal({ open, onClose, group, onSent }) {
  const toast = useToast();
  const [note, setNote] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (open) {
      setNote('');
      setError('');
    }
  }, [open, group]);

  if (!group) return null;
  const type = TYPE_LABEL[group.slotType];

  const send = async () => {
    setSending(true);
    setError('');
    try {
      await requestSlotChange({ courseId: group.course._id, slotType: group.slotType, note });
      toast(`Your request to change ${group.course.code} ${type.toLowerCase()} was sent to your advisor.`);
      onClose();
      onSent?.();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setSending(false);
    }
  };

  return (
    <M7Modal parent="Schedule changes"
      open={open}
      onClose={onClose}
      title="Request a group change"
      description={`${group.course.code} · ${group.course.name}`}
      icon="swap"
      width={560}
      footer={
        <>
          <Button variant="ghost" onClick={onClose} disabled={sending}>
            Cancel
          </Button>
          <Button variant="primary" icon="check" loading={sending} onClick={send}>
            Send request
          </Button>
        </>
      }
    >
      <div className="ot-col ot-gap-4 ot-narrow">
        <div className="ot-col ot-gap-2">
          <span className="ot-muted ot-text-xs ot-semibold">{`Your ${type.toLowerCase()} now: group ${group.group.groupNumber}`}</span>
          <GroupWhen sessions={group.group.sessions} />
        </div>

        <div className="ot-field">
          <label htmlFor="slot-change-note">Note to your advisor (optional)</label>
          <textarea
            id="slot-change-note"
            rows={3}
            maxLength={NOTE_MAX}
            value={note}
            onChange={(e) => setNote(e.target.value)}
            className="ot-textarea"
            placeholder="Why do you need a different group? e.g. it clashes with my job on Sunday."
          />
          <span className="ot-field__hint ot-field__count">
            {note.length}/{NOTE_MAX}
          </span>
        </div>

        <span className="ot-muted">Your advisor reviews your request and picks the new group. You can’t change it yourself.</span>
        {error && <Alert tone="danger" title="Could not send your request">{error}</Alert>}
      </div>
    </M7Modal>
  );
}
