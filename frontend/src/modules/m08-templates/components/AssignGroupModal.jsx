import { useEffect, useMemo, useState } from 'react';
import { Alert, Button, Modal, Select, Spinner, useToast } from '../../../components/ui';
import { errorMessage } from '../../../api/client';
import { assignStudents, fetchTemplates } from '../api';

const students = (n) => `${n} student${n === 1 ? '' : 's'}`;

/**
 * Req 30: assign the selected normal students to one study group (a published template of their major and semester).
 * Moving students out of another group is spelled out before saving. All or nothing: if a group is full, nobody moves.
 * picked: [{ _id, fullName, major, semester, currentGroup }]   termId: the term shown on the page
 * onDone() runs after a successful assignment.
 */
export default function AssignGroupModal({ open, onClose, picked, termId, onDone }) {
  const toast = useToast();
  const [groups, setGroups] = useState([]);
  const [groupId, setGroupId] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  // Students can only join a group of their own major and semester, so the selection must share both
  const kinds = useMemo(() => [...new Set(picked.map((s) => `${s.major} semester ${s.semester}`))], [picked]);
  const mixed = kinds.length > 1;
  const { major, semester } = picked[0] ?? {};

  useEffect(() => {
    if (!open) return undefined;
    setGroupId('');
    setError('');
    if (mixed || !major) {
      setGroups([]);
      return undefined;
    }
    let cancelled = false;
    setLoading(true);
    fetchTemplates({ term: termId || undefined, major, semester, status: 'published', limit: 100 })
      .then((d) => !cancelled && setGroups(d.items))
      .catch((err) => !cancelled && setError(errorMessage(err)))
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, [open, mixed, major, semester, termId]);

  const target = groups.find((g) => g._id === groupId);
  const leaving = target ? picked.filter((s) => s.currentGroup && s.currentGroup !== target.studyGroup) : [];
  const already = target ? picked.filter((s) => s.currentGroup === target.studyGroup) : [];

  const save = async () => {
    setSaving(true);
    setError('');
    try {
      const res = await assignStudents(target._id, picked.map((s) => s._id));
      toast(`${students(res.assigned)} assigned to ${target.studyGroup}`);
      onDone();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      icon="users"
      title={`Assign ${students(picked.length)} to a group`}
      description="Each student's schedule becomes the group's timetable, and their seats move with them."
      width={560}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="primary" icon="check" onClick={save} loading={saving} disabled={!target || mixed}>
            {target ? `Assign to ${target.studyGroup}` : 'Assign'}
          </Button>
        </>
      }
    >
      <div className="ot-col" style={{ gap: 'var(--space-3)' }}>
        {mixed ? (
          <Alert tone="danger" title="Pick students of one major and semester">
            The selection mixes {kinds.join(' and ')}. A study group is for one major and semester, so assign them separately.
          </Alert>
        ) : loading ? (
          <Spinner />
        ) : groups.length === 0 && !error ? (
          <Alert tone="info" title={`No published groups for ${major} semester ${semester}`}>
            Create or publish one on the Schedule Templates page first.
          </Alert>
        ) : (
          <Select
            label={`Study group (${major} semester ${semester})`}
            placeholder="Choose a group…"
            options={groups.map((g) => ({ value: g._id, label: `${g.studyGroup} · ${students(g.studentCount)}` }))}
            value={groupId}
            onChange={setGroupId}
          />
        )}

        {target && leaving.length > 0 && (
          <Alert tone="info" title={`${students(leaving.length)} will change group`}>
            {leaving.map((s) => `${s.fullName} leaves ${s.currentGroup}`).join('. ')}. Their seats in the old groups are given back.
          </Alert>
        )}
        {target && already.length > 0 && (
          <span className="ot-muted" style={{ fontSize: 13 }}>
            {already.map((s) => s.fullName).join(', ')} {already.length === 1 ? 'is' : 'are'} already in {target.studyGroup} and will be skipped.
          </span>
        )}
        {error && <Alert tone="danger" title="Could not assign the students">{error}</Alert>}
      </div>
    </Modal>
  );
}
