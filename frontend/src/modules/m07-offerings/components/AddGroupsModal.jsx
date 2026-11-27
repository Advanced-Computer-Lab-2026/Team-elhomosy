import { useEffect, useState } from 'react';
import { Button, Alert, useToast } from '../../../components/ui';
import { errorMessage } from '../../../api/client';
import { addGroups } from '../api';
import M7Modal from './M7Modal';
import GroupCardsEditor, { makeRow, validateRows, rowsToGroups, problemsToErrors } from './GroupCardsEditor';

/**
 * MODULE 7, req 22: add SEVERAL groups to an existing offering in one save (all or nothing on the server).
 *   <AddGroupsModal open offering={offering} type="tutorial" onClose={close} onSaved={(updatedOffering) => ...} />
 *   type (optional): the first card's group type (e.g. the tab the admin is on)
 * A problem found by the server (e.g. a room clash) is shown on the card it belongs to.
 */
export default function AddGroupsModal({ open, onClose, offering, onSaved, type = null }) {
  const toast = useToast();
  const [rows, setRows] = useState([]);
  const [errors, setErrors] = useState({});
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  // Every time it opens: one card to start with (a lecture if there is none yet, else a tutorial).
  useEffect(() => {
    if (!open) return;
    setErrors({});
    setError('');
    const first = type ?? ((offering?.groups ?? []).some((g) => g.type === 'lecture') ? 'tutorial' : 'lecture');
    setRows([makeRow(offering, first, [])]);
  }, [open, offering, type]);

  const save = async () => {
    const found = validateRows(rows, offering);
    setErrors(found);
    if (Object.keys(found).length) return;
    setSaving(true);
    setError('');
    try {
      const updated = await addGroups(offering._id, rowsToGroups(rows));
      toast(`${rows.length} group${rows.length === 1 ? '' : 's'} added`);
      onSaved?.(updated);
      onClose?.();
    } catch (err) {
      const problems = err?.response?.data?.details;
      if (Array.isArray(problems) && problems.some((p) => Number.isInteger(p.index))) {
        setErrors(problemsToErrors(problems, rows)); // shown on each card, under the field it is about: no red box
        setError(problems.filter((p) => !Number.isInteger(p.index)).map((p) => p.message).join(' ')); // the rest, if any
      } else setError(errorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <M7Modal
      open={open}
      onClose={onClose}
      width={860}
      title={`Add groups · ${offering?.course.code ?? ''}`}
      description={offering ? `${offering.course.name}. Add as many lectures, tutorials and labs as you need, then save once.` : undefined}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="primary" icon="check" loading={saving} disabled={rows.length === 0} onClick={save}>
            {`Add ${rows.length} group${rows.length === 1 ? '' : 's'}`}
          </Button>
        </>
      }
    >
      {error && <Alert tone="danger">{error}</Alert>}
      <GroupCardsEditor offering={offering} rows={rows} onChange={setRows} errors={errors} />
    </M7Modal>
  );
}
