import { Fragment } from 'react';
import { Icon } from '../../../components/ui';
import { DAYS, GUC_SLOTS } from '../../../constants/enums';
import { TYPE_LABELS, groupCode } from '../myWeek';

/**
 * MODULE 9 (req 31): the student's week. The five GUC slots run ACROSS the top (with their times) and the days
 * (Saturday-Thursday) DOWN the side. A day without classes is one slim "Day off" row, so the week stays compact.
 * Today's row is highlighted. Clicking a class selects its course: its blocks get a ring and the course details
 * below show it.
 *   sessions: buildWeek(...).sessions     selectedId / onSelect(courseId)
 *   Advising students' My schedule (optional): onPick(session) makes a click pick ONE class (pickedKey gets a strong
 *   ring) instead of selecting its course; flagOf(session) adds a small line such as "Change pending".
 */

// JS getDay(): Sunday 0 ... Saturday 6. The GUC week starts on Saturday and has no Friday.
const todayName = () => DAYS[(new Date().getDay() + 1) % 7] ?? null;

export default function MyWeekGrid({ sessions, selectedId, onSelect, onPick, pickedKey, flagOf }) {
  const today = todayName();

  return (
    <div className="m09-week-scroll">
      <div className="m09-week" role="table" aria-label="My weekly schedule">
        <div className="m09-week__corner" role="columnheader" />
        {GUC_SLOTS.map((slot) => (
          <div key={slot.slot} className="m09-week__slot" role="columnheader">
            <span className="m09-week__slotname">Slot {slot.slot}</span>
            <span className="m09-week__slottime">
              {slot.start} – {slot.end}
            </span>
          </div>
        ))}

        {DAYS.map((day) => {
          const ofDay = sessions.filter((s) => s.day === day);
          const isToday = day === today;
          return (
            <Fragment key={day}>
              {/* Today: the whole row is tinted and the day has an accent edge (title + screen-reader text say so) */}
              <div className={`m09-week__day${isToday ? ' is-today' : ''}`} role="rowheader" title={isToday ? `${day} (today)` : day}>
                <span className="m09-week__dayname">{day.slice(0, 3)}</span>
                {isToday && <span className="ot-sr-only">(today)</span>}
              </div>

              {ofDay.length === 0 ? (
                <div className={`m09-week__off${isToday ? ' is-today' : ''}`} role="cell">
                  <Icon name="moon" size={14} />
                  Day off
                </div>
              ) : (
                GUC_SLOTS.map((slot, col) => {
                  const here = ofDay.filter((s) => s.slotIndex === col);
                  return (
                    <div key={slot.slot} className={`m09-week__cell${isToday ? ' is-today' : ''}`} role="cell">
                      {here.map((s) => {
                        const selected = s.courseId === selectedId;
                        const picked = Boolean(onPick) && s.key === pickedKey;
                        const flag = flagOf?.(s);
                        return (
                          <button
                            key={s.key}
                            type="button"
                            className={`m09-week__block${selected ? ' is-selected' : ''}${picked ? ' is-picked' : ''}${here.length > 1 ? ' is-clash' : ''}`}
                            style={{
                              '--m09-bg': `var(--course-${s.tone}-bg)`,
                              '--m09-fg': `var(--course-${s.tone}-fg)`,
                            }}
                            title={`${s.code} ${s.name} · ${TYPE_LABELS[s.type]} ${groupCode(s.type, s.groupNumber)} · ${s.day} ${s.startTime}–${s.endTime} · ${s.room}`}
                            aria-label={`${s.code} ${TYPE_LABELS[s.type]} ${groupCode(s.type, s.groupNumber)}, ${s.day} ${s.startTime} to ${s.endTime}, room ${s.room}`}
                            aria-pressed={onPick ? picked : selected}
                            onClick={() => (onPick ? onPick(s) : onSelect(s.courseId))}
                          >
                            {/* two lines: the course code, then the group ("L1", "T01", "P01") and the room */}
                            <span className="m09-week__code">{s.code}</span>
                            <span className="m09-week__meta">
                              <span className="m09-week__type">{groupCode(s.type, s.groupNumber)}</span>
                              <span className="m09-week__room">
                                <Icon name="pin" size={13} />
                                {s.room}
                              </span>
                            </span>
                            {flag && <span className="m09-week__flag">{flag}</span>}
                          </button>
                        );
                      })}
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
