import { DAYS, GUC_SLOTS } from '../../../constants/enums';
import { TYPE_SHORT, slotIndexOf } from '../schedule';

/**
 * MODULE 8 (reqs 34, 36): a group's COMPLETE week, compact, on the Swap groups page. Days down the side
 * (Sa Su Mo Tu We Th), the five GUC slots across (their start times on top). Every lecture, tutorial and lab is a
 * small block in its course's tint, labelled "701 L1" / "703 T07" / "701 P07" (course number + group); a day
 * without classes is one hatched "Day off" bar. Hover a block for the full course, time and room.
 *   sessions: [{ day, startTime, endTime, room, code, name, type, groupNumber? }]
 *   toneOf(code) -> 1..5 (the same colour per course everywhere on the page)
 */

/** "CSEN 701" + lecture 1 -> "701 L1"; tutorial 7 -> "701 T07"; lab 7 -> "701 P07" (no group number: "701 TUT") */
export function blockLabel(s) {
  const number = /\d+\w*$/.exec(s.code ?? '')?.[0] ?? s.code;
  if (s.groupNumber == null) return `${number} ${TYPE_SHORT[s.type] ?? ''}`.trim();
  const group = s.type === 'lecture' ? `L${s.groupNumber}` : `${s.type === 'lab' ? 'P' : 'T'}${String(s.groupNumber).padStart(2, '0')}`;
  return `${number} ${group}`;
}

export default function SwapWeekThumb({ sessions = [], toneOf = () => 1, label = 'Week at a glance' }) {
  return (
    <div className="m08-thumb" role="table" aria-label={label}>
      <span aria-hidden="true" />
      {GUC_SLOTS.map((slot) => (
        <span key={slot.slot} className="m08-thumb__slot" role="columnheader" title={`${slot.start} – ${slot.end}`}>
          {slot.start}
        </span>
      ))}
      {DAYS.map((day) => (
        <DayRow key={day} day={day} ofDay={sessions.filter((s) => s.day === day)} toneOf={toneOf} />
      ))}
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
        <span className="m08-thumb__off" role="cell" title={`${day}: day off`}>
          Day off
        </span>
      ) : (
        GUC_SLOTS.map((slot, col) => {
          const s = ofDay.find((x) => slotIndexOf(x) === col);
          if (!s) return <span key={slot.slot} role="cell" className="m08-thumb__cell" title={`${day} ${slot.start}: free`} />;
          const tone = toneOf(s.code);
          return (
            <span
              key={slot.slot}
              role="cell"
              className="m08-thumb__cell is-busy"
              style={{ '--m08-bg': `var(--course-${tone}-bg)`, '--m08-fg': `var(--course-${tone}-fg)` }}
              title={`${s.code} ${s.name ?? ''} · ${TYPE_SHORT[s.type]} · ${s.day} ${s.startTime}–${s.endTime} · ${s.room}`}
            >
              {blockLabel(s)}
            </span>
          );
        })
      )}
    </>
  );
}
