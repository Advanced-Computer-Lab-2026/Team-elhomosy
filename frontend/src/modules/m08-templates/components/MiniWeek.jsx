import { DAYS, GUC_SLOTS } from '../../../constants/enums';
import { TYPE_SHORT, shortDay, slotIndexOf } from '../schedule';

/**
 * A small at-a-glance week for comparing groups (req 34 cards): days down the side, the five slots across, one
 * coloured square per class (course colour), no text inside. Hovering a square names the class. A legend below
 * maps colours to courses. The full timetable with rooms is WeekGrid.
 * sessions: [{ day, startTime, endTime, room, code, type, color }]   courses: [{ code }] in colour order
 */
export default function MiniWeek({ sessions = [], courses = [] }) {
  const cell = (day, col) => sessions.find((s) => s.day === day && slotIndexOf(s) === col);

  return (
    <div className="ot-col" style={{ gap: 'var(--space-2)' }}>
      <div
        role="table"
        aria-label="Week at a glance"
        style={{ display: 'grid', gridTemplateColumns: '36px repeat(5, minmax(0, 1fr))', gap: 3, fontSize: 11, fontVariantNumeric: 'tabular-nums' }}
      >
        <span />
        {GUC_SLOTS.map((s) => (
          <span key={s.slot} className="ot-muted" style={{ textAlign: 'center', fontWeight: 600 }} title={`${s.start} – ${s.end}`}>
            {s.slot}
          </span>
        ))}
        {DAYS.map((day) => {
          const off = !sessions.some((s) => s.day === day);
          return [
            <span key={`${day}-label`} className="ot-muted" style={{ fontWeight: 600, alignSelf: 'center' }}>
              {shortDay(day)}
            </span>,
            ...GUC_SLOTS.map((slot, col) => {
              const s = cell(day, col);
              return (
                <span
                  key={`${day}-${slot.slot}`}
                  role="cell"
                  title={s ? `${s.code} ${TYPE_SHORT[s.type]} · ${s.day} ${s.startTime}–${s.endTime} · ${s.room}` : `${day} slot ${slot.slot}: free`}
                  aria-label={s ? `${s.code} ${TYPE_SHORT[s.type]}, ${s.day} slot ${slot.slot}` : `${day} slot ${slot.slot}, free`}
                  style={{
                    height: 18,
                    borderRadius: 4,
                    background: s ? `var(--course-${s.color + 1}-bg)` : off ? 'transparent' : 'var(--surface-alt)',
                    border: s ? `1px solid var(--course-${s.color + 1}-fg)` : off ? '1px dashed var(--border)' : '1px solid var(--border)',
                  }}
                />
              );
            }),
          ];
        })}
      </div>
      <div className="ot-legend" style={{ fontSize: 12 }}>
        {courses.map((c, i) => (
          <span key={c.code} className="ot-legend__item">
            <span className="ot-legend__swatch" style={{ background: `var(--course-${(i % 5) + 1}-bg)`, borderColor: `var(--course-${(i % 5) + 1}-fg)` }} />
            {c.code}
          </span>
        ))}
        <span className="ot-legend__item ot-muted">
          <span className="ot-legend__swatch" style={{ background: 'transparent', borderStyle: 'dashed' }} />
          Day off
        </span>
      </div>
    </div>
  );
}
