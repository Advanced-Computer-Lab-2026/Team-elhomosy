import { useEffect, useState } from 'react';
import { Badge, Button, Alert, useToast } from '../../../components/ui';
import { errorMessage } from '../../../api/client';
import { addGroups } from '../api';
import M7Modal from './M7Modal';
import GroupCardsEditor, { makeRow, validateRows, rowsToGroups, problemsToErrors } from './GroupCardsEditor';
import SeatGauge from './SeatGauge';
import { STATUS_LABEL, STATUS_TONE, TYPE_LABEL, previewOutlook } from '../seatOutlook';

/**
 * MODULE 7, req 22: add SEVERAL groups to an existing offering in one save (all or nothing on the server).
 *   <AddGroupsModal open offering={offering} type="tutorial" onClose={close} onSaved={(updatedOffering) => ...} />
 *   type (optional): the first card's group type (e.g. the tab the admin is on)
 *   suggest (optional): the Demand Forecast's { type, groups, capacity }: opens with that many cards of that size filled in
 * While the cards change, a live Seat Gauge shows what the seats would look like after saving (offering.outlook).
 * A problem found by the server (e.g. a room clash) is shown on the card it belongs to.
 */
export default function AddGroupsModal({ open, onClose, offering, onSaved, type = null, suggest = null }) {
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
    if (suggest?.type && suggest.groups > 0) {
      // the forecast's suggestion: that many groups of that type, each already the suggested size
      let list = [];
      for (let i = 0; i < suggest.groups; i += 1) list = [...list, { ...makeRow(offering, suggest.type, list), maxCapacity: String(suggest.capacity) }];
      setRows(list);
    } else setRows([makeRow(offering, first, [])]);
  }, [open, offering, type, suggest]);

  // Seats the cards add, by type: { tutorial: 25 }. The gauge below shows the seats AFTER saving.
  const extra = {};
  for (const r of rows) extra[r.type] = (extra[r.type] ?? 0) + (Number(r.maxCapacity) > 0 ? Number(r.maxCapacity) : 0);
  const before = offering?.outlook;
  const after = before?.types && before.expected > 0 ? previewOutlook(before, extra) : null;
  const shown = after?.types?.[after.binding];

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
      title={`Add Groups · ${offering?.course.code ?? ''}`}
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
      {after && shown && (
        // Demand Forecast: the seats after saving, updated as you change the cards
        <div className="m07-preview" aria-live="polite">
          <div className="m07-preview__head">
            <span>{`${TYPE_LABEL[after.binding]} seats after saving`}</span>
            <span className="m07-preview__change">
              {before.status === after.status ? STATUS_LABEL[after.status] : `${STATUS_LABEL[before.status]} → ${STATUS_LABEL[after.status]}`}
              {after.shortBy > 0 ? ` · ${after.shortBy} more seats still needed` : ''}
            </span>
            <Badge tone={STATUS_TONE[after.status]}>{STATUS_LABEL[after.status]}</Badge>
          </div>
          <SeatGauge seats={shown.seats} taken={shown.taken} expected={after.expected} low={after.low} high={after.high} status={shown.status} label={TYPE_LABEL[after.binding]} />
        </div>
      )}
      <GroupCardsEditor offering={offering} rows={rows} onChange={setRows} errors={errors} />
    </M7Modal>
  );
}
