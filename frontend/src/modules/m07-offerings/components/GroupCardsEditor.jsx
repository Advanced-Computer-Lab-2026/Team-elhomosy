import { Button, Select, TextField, Icon } from '../../../components/ui';
import { DAYS, GUC_SLOTS } from '../../../constants/enums';
import { expectedSessions } from '../sessionRules';
import { TYPE_LABEL } from '../groupText';

/**
 * MODULE 7: edit several new groups as cards (used by "Add groups" and step 2 of "New offering").
 * Each card: type + number, capacity, and exactly the number of weekly sessions the course needs (sessionRules.js).
 * A problem is shown ON the card that caused it (red border + message), not at the top of the form.
 *
 *   <GroupCardsEditor offering={{ course: { code, lectureHours, ... }, groups: [...] }} rows={rows} onChange={setRows} errors={{ [row.key]: 'message' }} />
 *   helpers: makeRow(offering, type, rows), validateRows(rows, offering), rowsToGroups(rows)
 */

export const DEFAULT_CAPACITY = { lecture: 300, tutorial: 25, lab: 20 };
const SLOT_OPTIONS = GUC_SLOTS.map((s) => ({ value: `${s.start}-${s.end}`, label: `Slot ${s.slot} · ${s.start}–${s.end}` }));
const DAY_OPTIONS = DAYS.map((d) => ({ value: d, label: d }));
const emptySession = () => ({ day: '', time: '', room: '' });
let lastKey = 0;

/** Next free number for a type, counting the offering's groups AND the cards already in the form. */
const nextNumber = (existing, rows, type) =>
  Math.max(0, ...existing.filter((g) => g.type === type).map((g) => g.groupNumber), ...rows.filter((r) => r.type === type).map((r) => Number(r.groupNumber) || 0)) + 1;

export function makeRow(offering, type, rows) {
  return {
    key: ++lastKey,
    type,
    groupNumber: String(nextNumber(offering?.groups ?? [], rows, type)),
    maxCapacity: String(DEFAULT_CAPACITY[type]),
    sessions: Array.from({ length: expectedSessions(offering, type)?.count ?? 1 }, emptySession),
  };
}

/** Checks the cards before anything is sent. Returns { [row.key]: 'what to fix' } (empty when all is fine). */
export function validateRows(rows, offering) {
  const found = {};
  const taken = new Set((offering?.groups ?? []).map((g) => `${g.type}-${g.groupNumber}`));
  for (const r of rows) {
    const number = Number(r.groupNumber);
    const capacity = Number(r.maxCapacity);
    const problems = [];
    if (!Number.isInteger(number) || number < 1) problems.push('the group number must be 1 or more');
    else if (taken.has(`${r.type}-${number}`)) problems.push(`${TYPE_LABEL[r.type]} ${number} already exists`);
    if (!Number.isInteger(capacity) || capacity < 1) problems.push('the capacity must be 1 or more');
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
  return found;
}

/** The cards in the shape the server expects. */
export function rowsToGroups(rows) {
  return rows.map((r) => ({
    type: r.type,
    groupNumber: Number(r.groupNumber),
    maxCapacity: Number(r.maxCapacity),
    sessions: r.sessions.map((s) => {
      const [startTime, endTime] = s.time.split('-');
      return { day: s.day, startTime, endTime, room: s.room.trim() };
    }),
  }));
}

/** Server problems ([{ index, message }]) mapped onto the cards they belong to. */
export const problemsToErrors = (problems = [], rows) => Object.fromEntries(problems.filter((p) => rows[p.index]).map((p) => [rows[p.index].key, p.message]));

export default function GroupCardsEditor({ offering, rows, onChange, errors = {} }) {
  const setRow = (key, changes) => onChange(rows.map((r) => (r.key === key ? { ...r, ...changes } : r)));
  const setSession = (key, index, changes) => onChange(rows.map((r) => (r.key === key ? { ...r, sessions: r.sessions.map((s, i) => (i === index ? { ...s, ...changes } : s)) } : r)));

  return (
    <div className="ot-col" style={{ gap: 12 }}>
      <div className="ot-row" style={{ gap: 10, alignItems: 'flex-start', padding: '12px 14px', borderRadius: 'var(--radius-list)', background: 'var(--surface-alt)', color: 'var(--muted)' }}>
        <Icon name="info" size={16} />
        <span>Each group gets as many weekly sessions as the course needs (2 hours = 1 session), so every card already has the right number of rows.</span>
      </div>

      {rows.map((r) => {
        const name = `${TYPE_LABEL[r.type]} ${r.groupNumber || '?'}`;
        const error = errors[r.key];
        return (
          <section
            key={r.key}
            aria-label={name}
            className="ot-col"
            style={{ gap: 10, padding: '14px 16px', border: error ? '1px solid var(--danger)' : '1px solid var(--border)', borderRadius: 'var(--radius-list)' }}
          >
            <div className="ot-row" style={{ justifyContent: 'space-between' }}>
              <strong>{name}</strong>
              <Button size="sm" variant="ghost" onClick={() => onChange(rows.filter((x) => x.key !== r.key))} aria-label={`Remove ${name.toLowerCase()}`}>
                Remove
              </Button>
            </div>
            <div className="ot-row" style={{ alignItems: 'flex-start', flexWrap: 'wrap' }}>
              <TextField label="Group number" type="number" min={1} value={r.groupNumber} onChange={(e) => setRow(r.key, { groupNumber: e.target.value })} width={130} />
              <TextField label="Maximum capacity" type="number" min={1} value={r.maxCapacity} onChange={(e) => setRow(r.key, { maxCapacity: e.target.value })} width={150} />
            </div>
            {r.sessions.map((s, i) => (
              <div key={i} className="ot-row" style={{ alignItems: 'flex-end', flexWrap: 'wrap' }}>
                <Select label={r.sessions.length > 1 ? `Day ${i + 1}` : 'Day'} options={DAY_OPTIONS} value={s.day} onChange={(day) => setSession(r.key, i, { day })} placeholder="Day" width={150} />
                <Select label="Time" options={SLOT_OPTIONS} value={s.time} onChange={(time) => setSession(r.key, i, { time })} placeholder="Time" />
                <TextField label="Room" placeholder="C7.201" value={s.room} onChange={(e) => setSession(r.key, i, { room: e.target.value })} width={120} />
              </div>
            ))}
            {error && (
              <div role="alert" className="ot-row" style={{ gap: 8, color: 'var(--danger)', fontWeight: 500, alignItems: 'flex-start' }}>
                <Icon name="alert" size={16} />
                <span>{error}</span>
              </div>
            )}
          </section>
        );
      })}

      <div className="ot-row" style={{ flexWrap: 'wrap', gap: 8 }}>
        <span className="ot-muted">{rows.length ? 'Add another:' : 'Add a group:'}</span>
        {['lecture', 'tutorial', 'lab'].map((type) => (
          <Button key={type} size="sm" variant="secondary" icon="plus" onClick={() => onChange([...rows, makeRow(offering, type, rows)])}>
            {TYPE_LABEL[type]}
          </Button>
        ))}
      </div>
    </div>
  );
}