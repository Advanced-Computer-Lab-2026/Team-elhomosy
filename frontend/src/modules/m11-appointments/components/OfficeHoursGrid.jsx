import { Fragment } from 'react';
import { Icon } from '../../../components/ui';
import { WEEK_DAYS, addDays, shortDay } from '../dates';

/**
 * One week of office hours, styled like the Weekly Schedule grid (.ot-sched): days Saturday to Thursday down the side,
 * one column per start time used in the week. booked = teal with the student's name, free = dashed teal "Free" with a
 * remove x, past = grey. A day without times is a hatched "No office hours" row (like "Day off").
 * slots: the API items ({ _id, date, from, to, status, student, place }); onRemove(slot) asks before removing.
 */
export default function OfficeHoursGrid({ weekStart, slots, onRemove }) {
  const times = [...new Set(slots.map((s) => s.from))].sort();
  const columns = { gridTemplateColumns: `86px repeat(${times.length}, minmax(92px, 1fr))` };

  return (
    <div className="ap-gridwrap">
      <div className="ot-sched ap-grid" style={columns} role="table" aria-label="Office hours this week">
        <div className="ot-sched__corner" role="columnheader" />
        {times.map((t) => (
          <div key={t} className="ot-sched__slot" role="columnheader">
            <div className="ot-sched__slotname">{t}</div>
          </div>
        ))}

        {WEEK_DAYS.map((d, row) => {
          const date = addDays(weekStart, row); // the week starts on Saturday, in the same order as WEEK_DAYS
          const today = slots.filter((s) => s.date === date);
          const firstRow = row === 0 ? { borderTop: 'none' } : undefined;
          return (
            <Fragment key={d.value}>
              <div className="ot-sched__day" role="rowheader" style={firstRow}>
                {shortDay(date)}
              </div>
              {today.length === 0 ? (
                <div className="ot-sched__off ap-off" style={{ gridColumn: `span ${times.length}`, ...firstRow }}>
                  <Icon name="moon" size={14} />
                  No office hours
                </div>
              ) : (
                times.map((t) => {
                  const slot = today.find((s) => s.from === t);
                  return (
                    <div key={t} className="ot-sched__cell ap-cell" role="cell" style={firstRow}>
                      {slot && <SlotBlock slot={slot} onRemove={onRemove} />}
                    </div>
                  );
                })
              )}
            </Fragment>
          );
        })}
      </div>
    </div>
  );
}

function SlotBlock({ slot, onRemove }) {
  const when = `${slot.from}–${slot.to}`;
  if (slot.status === 'booked') {
    return (
      <div className="ap-slot ap-slot--booked" aria-label={`${when}, booked by ${slot.student.fullName}`}>
        <span className="ap-slot__name">{slot.student.fullName}</span>
        <span className="ap-slot__time">{when}</span>
      </div>
    );
  }
  if (slot.status === 'past') {
    return (
      <div className="ap-slot ap-slot--past" aria-label={`${when}, past`}>
        <span className="ap-slot__name">Past</span>
        <span className="ap-slot__time">{when}</span>
      </div>
    );
  }
  return (
    <div className="ap-slot ap-slot--free">
      <span className="ap-slot__name">Free</span>
      <span className="ap-slot__time">{when}</span>
      <button type="button" className="ap-slot__x" aria-label={`Remove ${when}`} onClick={() => onRemove(slot)}>
        <Icon name="x" size={13} />
      </button>
    </div>
  );
}
