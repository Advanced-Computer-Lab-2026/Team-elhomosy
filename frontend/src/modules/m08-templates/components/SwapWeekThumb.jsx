import { DAYS, GUC_SLOTS } from '../../../constants/enums';
import { TYPE_SHORT, slotIndexOf } from '../schedule';

/**
 * MODULE 8 (reqs 34, 36): a small week on the Swap groups page, laid out like the full week (WeekGrid): days DOWN
 * the side (Sa Su Mo Tu We Th), the five GUC slots ACROSS (1-5). A class is a solid block in its course's colour;
 * a day without classes is one hatched bar across the row.
 *   sessions: toCalendarSessions(entries)       toneOf(code) -> 1..5 (the same colour per course everywhere on the page)
 */
export default function SwapWeekThumb({ sessions = [], toneOf = () => 1 }) {
  return (
    <div className="m08-thumb" role="table" aria-label="Week at a glance">
      <span />
      {GUC_SLOTS.map((slot) => (
        <span key={slot.slot} className="m08-thumb__slot" role="columnheader" title={`${slot.start} – ${slot.end}`}>
          {slot.slot}
        </span>
      ))}
      {DAYS.map((day) => {
        const ofDay = sessions.filter((s) => s.day === day);
        return (
          <DayRow key={day} day={day} ofDay={ofDay} toneOf={toneOf} />
        );
      })}
    </div>
  );
}

function DayRow({ day, ofDay, toneOf }) {
  return (
    <>
      <span className="m08-thumb__day" role="rowheader">
        {day.slice(0, 2)}
      </span>
      {ofDay.length === 0 ? (
        <span className="m08-thumb__off" role="cell" title={`${day}: day off`} />
      ) : (
        GUC_SLOTS.map((slot, col) => {
          const s = ofDay.find((x) => slotIndexOf(x) === col);
          return (
            <span
              key={slot.slot}
              role="cell"
              className={`m08-thumb__cell${s ? ' is-busy' : ''}`}
              style={s ? { '--m08-fg': `var(--course-${toneOf(s.code)}-fg)` } : undefined}
              title={s ? `${s.code} ${TYPE_SHORT[s.type]} · ${s.day} ${s.startTime}–${s.endTime} · ${s.room}` : `${day} ${slot.start}: free`}
            />
          );
        })
      )}
    </>
  );
}
