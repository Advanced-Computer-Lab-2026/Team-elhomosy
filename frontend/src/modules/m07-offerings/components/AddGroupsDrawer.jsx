import { useEffect, useRef, useState } from 'react';
import { Drawer, Button, IconButton, Select, TextField, Alert, Note, useToast } from '../../../components/ui';
import { errorMessage } from '../../../api/client';
import { DAYS, GUC_SLOTS } from '../../../constants/enums';
import { addGroups } from '../api';
import { expectedSessions } from '../sessionRules';

/**
 * MODULE 7, req 22: add SEVERAL lecture / tutorial / lab groups to an offering in one go.
 * Each card is one group. "+ Lecture / + Tutorial / + Lab" adds another card with the next free number,
 * a usual capacity and the right number of session rows (see sessionRules.js).
 * Saving is all or nothing; if the server refuses one group, its message names the group.
 *
 *   <AddGroupsDrawer open={open} onClose={close} offering={offering} onSaved={(updatedOffering) => ...} />
 */

const TYPE_LABEL = { lecture: 'Lecture', tutorial: 'Tutorial', lab: 'Lab' };
const DEFAULT_CAPACITY = { lecture: 300, tutorial: 25, lab: 20 };
const SLOT_OPTIONS = GUC_SLOTS.map((s) => ({ value: `${s.start}-${s.end}`, label: `Slot ${s.slot} · ${s.start} – ${s.end}` }));
const DAY_OPTIONS = DAYS.map((d) => ({ value: d, label: d }));
const emptySession = () => ({ day: '', time: '', room: '' });

/** Next free number for a type, counting the offering's groups AND the cards already in this form. */
const nextNumber = (existing, rows, type) =>
  Math.max(0, ...existing.filter((g) => g.type === type).map((g) => g.groupNumber), ...rows.filter((r) => r.type === type).map((r) => Number(r.groupNumber) || 0)) + 1;

export default function AddGroupsDrawer({ open, onClose, offering, onSaved }) {
  const toast = useToast();
  const [rows, setRows] = useState([]);
  const [errors, setErrors] = useState({});
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const keyRef = useRef(0);

  const makeRow = (type, current) => ({
    key: ++keyRef.current,
    type,
    groupNumber: String(nextNumber(offering?.groups ?? [], current, type)),
    maxCapacity: String(DEFAULT_CAPACITY[type]),
    // the course decides how often a group meets; with no rule yet, 1 session (edit the group later to change it)
    sessions: Array.from({ length: expectedSessions(offering, type)?.count ?? 1 }, emptySession),
  });

  // Every time the drawer opens: one card to start with (a lecture if there is none yet, else a tutorial).
  useEffect(() => {
    if (!open) return;
    setErrors({});
    setError('');
    const first = (offering?.groups ?? []).some((g) => g.type === 'lecture') ? 'tutorial' : 'lecture';
    setRows([makeRow(first, [])]);
  }, [open, offering]); // eslint-disable-line react-hooks/exhaustive-deps

  const addRow = (type) => setRows((current) => [...current, makeRow(type, current)]);
  const removeRow = (key) => setRows((current) => current.filter((r) => r.key !== key));
  const setRow = (key, changes) => setRows((current) => current.map((r) => (r.key === key ? { ...r, ...changes } : r)));
  const setSession = (key, index, changes) =>
    setRows((current) => current.map((r) => (r.key === key ? { ...r, sessions: r.sessions.map((s, i) => (i === index ? { ...s, ...changes } : s)) } : r)));

  const validate = () => {
    const found = {};
    const taken = new Set((offering?.groups ?? []).map((g) => `${g.type}-${g.groupNumber}`));
    for (const r of rows) {
      const number = Number(r.groupNumber);
      const capacity = Number(r.maxCapacity);
      const problems = [];
      if (!Number.isInteger(number) || number < 1) problems.push('group number must be 1 or more');
      else if (taken.has(`${r.type}-${number}`)) problems.push(`${TYPE_LABEL[r.type].toLowerCase()} ${number} already exists`);
      if (!Number.isInteger(capacity) || capacity < 1) problems.push('capacity must be 1 or more');
      const seen = new Set();
      r.sessions.forEach((s, i) => {
        const missing = [!s.day && 'day', !s.time && 'time', !s.room.trim() && 'room'].filter(Boolean);
        if (missing.length) problems.push(`session ${i + 1}: choose a ${missing.join(', ')}`);
        else if (seen.has(`${s.day}|${s.time}`)) problems.push(`session ${i + 1} repeats the same day and time`);
        seen.add(`${s.day}|${s.time}`);
      });
      if (Number.isInteger(number)) taken.add(`${r.type}-${number}`);
      if (problems.length) found[r.key] = problems.join(' · ');
    }
    setErrors(found);
    return Object.keys(found).length === 0;
  };

  const save = async () => {
    if (!validate()) return;
    const groups = rows.map((r) => ({
      type: r.type,
      groupNumber: Number(r.groupNumber),
      maxCapacity: Number(r.maxCapacity),
      sessions: r.sessions.map((s) => {
        const [startTime, endTime] = s.time.split('-');
        return { day: s.day, startTime, endTime, room: s.room.trim() };
      }),
    }));
    setSaving(true);
    setError('');
    try {
      const updated = await addGroups(offering._id, groups);
      toast(`${groups.length} group${groups.length === 1 ? '' : 's'} added`);
      onSaved?.(updated);
      onClose?.();
    } catch (err) {
      setError(errorMessage(err)); // e.g. "Tutorial 4: Timetable conflict: Room C7.201 is already used on ..."
    } finally {
      setSaving(false);
    }
  };

  return (
    <Drawer
      open={open}
      onClose={onClose}
      title="Add groups"
      description={offering ? `${offering.course.code} · ${offering.course.name}. Add as many lectures, tutorials and labs as you need, then save once.` : undefined}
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

      {rows.map((r) => {
        const name = `${TYPE_LABEL[r.type]} ${r.groupNumber || '?'}`;
        return (
          <section
            key={r.key}
            aria-label={name}
            className="ot-col"
            style={{ gap: 8, padding: 'var(--space-3)', border: '1px solid var(--border)', borderRadius: 'var(--radius-list)' }}
          >
            <div className="ot-row" style={{ justifyContent: 'space-between' }}>
              <strong>{name}</strong>
              {rows.length > 1 && <IconButton icon="trash" tone="danger" label={`Remove ${name.toLowerCase()}`} onClick={() => removeRow(r.key)} />}
            </div>
            <div className="ot-row" style={{ alignItems: 'flex-start' }}>
              <TextField label="Group number" type="number" min={1} value={r.groupNumber} onChange={(e) => setRow(r.key, { groupNumber: e.target.value })} width={130} />
              <TextField label="Maximum capacity" type="number" min={1} value={r.maxCapacity} onChange={(e) => setRow(r.key, { maxCapacity: e.target.value })} width={150} />
            </div>
            {r.sessions.map((s, i) => (
              <div key={i} className="ot-row" style={{ alignItems: 'flex-end' }}>
                <Select label={r.sessions.length > 1 ? `Day ${i + 1}` : 'Day'} options={DAY_OPTIONS} value={s.day} onChange={(day) => setSession(r.key, i, { day })} placeholder="Day" width={140} />
                <Select label="Time" options={SLOT_OPTIONS} value={s.time} onChange={(time) => setSession(r.key, i, { time })} placeholder="Time" />
                <TextField label="Room" placeholder="C7.201" value={s.room} onChange={(e) => setSession(r.key, i, { room: e.target.value })} width={110} />
              </div>
            ))}
            {errors[r.key] && (
              <div className="ot-field ot-field--error">
                <span className="ot-field__hint" role="alert">
                  {errors[r.key]}
                </span>
              </div>
            )}
          </section>
        );
      })}

      <div className="ot-row" style={{ flexWrap: 'wrap' }}>
        <span className="ot-muted">Add another:</span>
        <Button size="sm" variant="ghost" icon="plus" onClick={() => addRow('lecture')}>
          Lecture
        </Button>
        <Button size="sm" variant="ghost" icon="plus" onClick={() => addRow('tutorial')}>
          Tutorial
        </Button>
        <Button size="sm" variant="ghost" icon="plus" onClick={() => addRow('lab')}>
          Lab
        </Button>
      </div>
      <Note>Each group gets the number of weekly sessions the course needs (2 hours = 1 session). To change one group later, use its pencil.</Note>
    </Drawer>
  );
}