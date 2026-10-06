import { useEffect, useState } from 'react';
import { Drawer, Button, IconButton, Select, TextField, SegmentedControl, Alert, Note, useToast } from '../../../components/ui';
import { errorMessage } from '../../../api/client';
import { DAYS, GUC_SLOTS } from '../../../constants/enums';
import { addGroup, updateGroup } from '../api';

/**
 * MODULE 7, req 22 (add) and req 25 (edit): the drawer for ONE lecture / tutorial / lab group.
 * The same form is used for both; pass `group` to edit it, or leave it out to add a new one.
 *
 *   <GroupFormDrawer open={open} onClose={close} offering={offering} group={groupOrNull} onSaved={(updatedOffering) => ...} />
 *
 * A group can meet more than once a week ("2 hours = 1 session"), so it has a list of sessions.
 * The form checks the obvious things; the server checks clashes with the rest of the term and
 * answers with a clear message, which is shown at the top of the drawer.
 */

const TYPES = [
  { value: 'lecture', label: 'Lecture' },
  { value: 'tutorial', label: 'Tutorial' },
  { value: 'lab', label: 'Lab' },
];
const TYPE_LABEL = { lecture: 'Lecture', tutorial: 'Tutorial', lab: 'Lab' };
const DEFAULT_CAPACITY = { lecture: 300, tutorial: 25, lab: 20 };
const SLOT_OPTIONS = GUC_SLOTS.map((s) => ({ value: `${s.start}-${s.end}`, label: `Slot ${s.slot} · ${s.start} – ${s.end}` }));
const DAY_OPTIONS = DAYS.map((d) => ({ value: d, label: d }));

const emptySession = () => ({ day: '', time: '', room: '' });
/** The next free group number for a type, e.g. tutorials 1-4 exist -> 5. */
const nextNumber = (groups, type) => Math.max(0, ...groups.filter((g) => g.type === type).map((g) => g.groupNumber)) + 1;

export default function GroupFormDrawer({ open, onClose, offering, group, onSaved }) {
  const toast = useToast();
  const editing = Boolean(group);

  const [type, setType] = useState('lecture');
  const [groupNumber, setGroupNumber] = useState('');
  const [maxCapacity, setMaxCapacity] = useState('');
  const [sessions, setSessions] = useState([emptySession()]);
  const [errors, setErrors] = useState({});
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  // Every time the drawer opens: fill the form from the group being edited, or with sensible defaults.
  useEffect(() => {
    if (!open) return;
    setErrors({});
    setError('');
    if (group) {
      setType(group.type);
      setGroupNumber(String(group.groupNumber));
      setMaxCapacity(String(group.maxCapacity));
      setSessions(group.sessions.map((s) => ({ day: s.day, time: `${s.startTime}-${s.endTime}`, room: s.room })));
    } else {
      const groups = offering?.groups ?? [];
      const first = groups.some((g) => g.type === 'lecture') ? 'tutorial' : 'lecture';
      setType(first);
      setGroupNumber(String(nextNumber(groups, first)));
      setMaxCapacity(String(DEFAULT_CAPACITY[first]));
      setSessions([emptySession()]);
    }
  }, [open, group, offering]);

  // When adding, switching the type also suggests the next number and a usual capacity.
  const changeType = (value) => {
    setType(value);
    if (!editing) {
      setGroupNumber(String(nextNumber(offering?.groups ?? [], value)));
      setMaxCapacity(String(DEFAULT_CAPACITY[value]));
    }
  };

  const setSession = (index, changes) => setSessions(sessions.map((s, i) => (i === index ? { ...s, ...changes } : s)));
  const removeSession = (index) => setSessions(sessions.filter((_, i) => i !== index));

  // An existing session at a non-standard time still needs to show up in the dropdown.
  const timeOptions = [...SLOT_OPTIONS];
  for (const s of sessions) {
    if (s.time && !timeOptions.some((o) => o.value === s.time)) timeOptions.push({ value: s.time, label: s.time.replace('-', ' – ') });
  }

  const validate = () => {
    const found = {};
    const number = Number(groupNumber);
    const capacity = Number(maxCapacity);
    if (!Number.isInteger(number) || number < 1) found.groupNumber = 'Enter a whole number, 1 or more';
    if (!Number.isInteger(capacity) || capacity < 1) found.maxCapacity = 'Enter a whole number, 1 or more';
    else if (editing && capacity < group.assignedCount) found.maxCapacity = `At least ${group.assignedCount}: that many students are already assigned`;

    const seen = new Set();
    sessions.forEach((s, i) => {
      const missing = [!s.day && 'a day', !s.time && 'a time', !s.room.trim() && 'a room'].filter(Boolean);
      if (missing.length) found[`session${i}`] = `Choose ${missing.join(', ')}`;
      else if (seen.has(`${s.day}|${s.time}`)) found[`session${i}`] = 'This group already meets at this day and time';
      seen.add(`${s.day}|${s.time}`);
    });
    setErrors(found);
    return Object.keys(found).length === 0;
  };

  const save = async () => {
    if (!validate()) return;
    const body = {
      type,
      groupNumber: Number(groupNumber),
      maxCapacity: Number(maxCapacity),
      sessions: sessions.map((s) => {
        const [startTime, endTime] = s.time.split('-');
        return { day: s.day, startTime, endTime, room: s.room.trim() };
      }),
    };

    setSaving(true);
    setError('');
    try {
      const updated = editing ? await updateGroup(offering._id, group._id, body) : await addGroup(offering._id, body);
      toast(`${TYPE_LABEL[type]} ${body.groupNumber} ${editing ? 'saved' : 'added'}`);
      onSaved?.(updated);
      onClose?.();
    } catch (err) {
      setError(errorMessage(err)); // e.g. "Timetable conflict: Room H1 is already used on ..."
    } finally {
      setSaving(false);
    }
  };

  return (
    <Drawer
      open={open}
      onClose={onClose}
      title={editing ? `Edit ${TYPE_LABEL[group.type].toLowerCase()} ${group.groupNumber}` : 'Add group'}
      description={offering ? `${offering.course.code} · ${offering.course.name}` : undefined}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="primary" icon="check" loading={saving} onClick={save}>
            {editing ? 'Save changes' : 'Add group'}
          </Button>
        </>
      }
    >
      {error && <Alert tone="danger">{error}</Alert>}

      <SegmentedControl label="Group type" options={TYPES} value={type} onChange={changeType} />

      <div className="ot-row" style={{ alignItems: 'flex-start' }}>
        <TextField
          label="Group number"
          type="number"
          min={1}
          value={groupNumber}
          onChange={(e) => setGroupNumber(e.target.value)}
          error={errors.groupNumber}
        />
        <TextField
          label="Maximum capacity"
          type="number"
          min={1}
          value={maxCapacity}
          onChange={(e) => setMaxCapacity(e.target.value)}
          error={errors.maxCapacity}
          hint={editing && group.assignedCount > 0 ? `${group.assignedCount} students are already assigned` : undefined}
        />
      </div>

      {sessions.map((s, i) => (
        <div key={i} className="ot-col" style={{ gap: 4 }}>
          <div className="ot-row" style={{ alignItems: 'flex-end' }}>
            <Select label={`Day (session ${i + 1})`} options={DAY_OPTIONS} value={s.day} onChange={(day) => setSession(i, { day })} placeholder="Day" width={140} />
            <Select label="Time" options={timeOptions} value={s.time} onChange={(time) => setSession(i, { time })} placeholder="Time" />
            <TextField label="Room" placeholder="C7.201" value={s.room} onChange={(e) => setSession(i, { room: e.target.value })} width={110} />
            {sessions.length > 1 && <IconButton icon="trash" tone="danger" label={`Remove session ${i + 1}`} onClick={() => removeSession(i)} />}
          </div>
          {errors[`session${i}`] && (
            <div className="ot-field ot-field--error">
              <span className="ot-field__hint" role="alert">
                {errors[`session${i}`]}
              </span>
            </div>
          )}
        </div>
      ))}

      <div>
        <Button size="sm" variant="ghost" icon="plus" onClick={() => setSessions([...sessions, emptySession()])}>
          Add another session
        </Button>
      </div>
      <Note>Add a second session when the group meets twice a week (2 hours = 1 session).</Note>
    </Drawer>
  );
}
