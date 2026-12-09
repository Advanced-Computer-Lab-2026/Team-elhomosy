import { Fragment, useState } from 'react';
import { Link } from 'react-router-dom';
import { Button, ConfirmDialog, EmptyState, Icon, IconButton, useToast } from '../../../components/ui';
import { errorMessage } from '../../../api/client';
import { removeOfficeHour } from '../api';
import { WEEK_DAYS, addDays, dayNumber, longDay, weekTitle, weekdayShort } from '../dates';
import { topicLabel } from '../meetingFormat';

/**
 * The advisor's week of office hours, Google-Calendar style: days are COLUMNS (Saturday to Thursday), the 20-minute
 * times of the week are ROWS. A meeting is a solid teal block that opens it; a free time is a dashed outline that can
 * be removed (ConfirmDialog); a past time is grey (a past meeting still opens, to read its note). A day without office
 * hours is one hatched column. data: the GET /appointments/office-hours answer.
 */
// The grid always runs to 13:00 (last 20-minute row starts 12:40) so the week fills the page, even on a light week.
const DAY_END = 13 * 60;
const STEP = 20;
const toMin = (t) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
const toTime = (m) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;

function calendarTimes(items) {
  const set = new Set(items.map((s) => s.from));
  if (set.size === 0) return [];
  const first = Math.min(...[...set].map(toMin));
  for (let m = first; m + STEP <= DAY_END; m += STEP) set.add(toTime(m));
  return [...set].sort();
}

export default function WeekCalendar({ data, onWeek, onToday, onChanged, onAdd }) {
  const toast = useToast();
  const [removing, setRemoving] = useState(null);
  const [busy, setBusy] = useState(false);
  const now = Date.now();
  const days = WEEK_DAYS.map((_, i) => addDays(data.weekStart, i));
  const times = calendarTimes(data.items);
  const isThisWeek = data.today >= data.weekStart && data.today <= addDays(data.weekStart, 6);

  const confirmRemove = async () => {
    setBusy(true);
    try {
      await removeOfficeHour(removing._id);
      toast('Time removed');
      setRemoving(null);
      onChanged();
    } catch (err) {
      toast(errorMessage(err), { tone: 'danger' });
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <div className="wc-toolbar">
        <div className="wc-toolbar__nav">
          <Button onClick={onToday} disabled={isThisWeek}>
            Today
          </Button>
          <IconButton icon="chevLeft" label="Previous week" onClick={() => onWeek(addDays(data.weekStart, -7))} />
          <IconButton icon="chevRight" label="Next week" onClick={() => onWeek(addDays(data.weekStart, 7))} />
          <h2 className="wc-toolbar__title">{weekTitle(data.weekStart, data.weekEnd)}</h2>
        </div>
        {data.items.length > 0 && (
          <span className="wc-toolbar__counts">
            <strong>
              {data.counts.meetings} {data.counts.meetings === 1 ? 'meeting' : 'meetings'}
            </strong>{' '}
            · {data.counts.freeTimes} free {data.counts.freeTimes === 1 ? 'time' : 'times'}
          </span>
        )}
      </div>

      {data.items.length === 0 ? (
        <EmptyState
          icon="calendar"
          title="No office hours this week"
          description="Add times your students can book with you."
          action={
            <Button variant="primary" icon="plus" onClick={onAdd}>
              Add office hours
            </Button>
          }
        />
      ) : (
        <>
          <div className="wc-scroll">
            <div
              className="wc-grid"
              role="grid"
              aria-label={`Office hours, ${weekTitle(data.weekStart, data.weekEnd)}`}
              style={{ gridTemplateRows: `auto repeat(${times.length}, 57px)` }}
            >
              <div className="wc-corner" style={{ gridColumn: 1, gridRow: 1 }} />
              {days.map((d, c) => (
                <div key={d} role="columnheader" className={d === data.today ? 'wc-head is-today' : 'wc-head'} style={{ gridColumn: c + 2, gridRow: 1 }}>
                  <span className="wc-head__wd">{weekdayShort(d)}</span>
                  <span className="wc-head__num" aria-current={d === data.today ? 'date' : undefined}>
                    {dayNumber(d)}
                  </span>
                </div>
              ))}
              {times.map((t, r) => (
                <div key={t} className="wc-time" role="rowheader" style={{ gridColumn: 1, gridRow: r + 2 }}>
                  {t}
                </div>
              ))}
              {days.map((d, c) => {
                const slots = data.items.filter((s) => s.date === d);
                const today = d === data.today ? ' is-today' : '';
                if (slots.length === 0) {
                  return (
                    <div key={d} className={`wc-off${today}`} style={{ gridColumn: c + 2, gridRow: `2 / span ${times.length}` }}>
                      <span>No office hours</span>
                    </div>
                  );
                }
                return (
                  <Fragment key={d}>
                    {times.map((t, r) => {
                      const slot = slots.find((s) => s.from === t);
                      return (
                        <div key={t} role="gridcell" className={`wc-cell${today}`} style={{ gridColumn: c + 2, gridRow: r + 2 }}>
                          {slot && <SlotBlock slot={slot} now={now} onRemove={setRemoving} />}
                        </div>
                      );
                    })}
                  </Fragment>
                );
              })}
            </div>
          </div>
          <div className="wc-legend" aria-label="Legend">
            <span><i className="wc-swatch wc-swatch--meeting" />Meeting</span>
            <span><i className="wc-swatch wc-swatch--free" />Free time</span>
            <span><i className="wc-swatch wc-swatch--past" />Past</span>
          </div>
        </>
      )}

      <ConfirmDialog open={Boolean(removing)} onClose={() => setRemoving(null)} onConfirm={confirmRemove} loading={busy} title="Remove this time?" confirmLabel="Remove time">
        {removing && `${longDay(removing.date)}, ${removing.from}–${removing.to}. Students can no longer book it.`}
      </ConfirmDialog>
    </>
  );
}

function SlotBlock({ slot, now, onRemove }) {
  const past = new Date(slot.end).getTime() <= now;
  const meeting = slot.meeting;
  if (meeting) {
    const missed = meeting.status === 'missed';
    const line = `${slot.from} · ${missed ? 'Missed' : topicLabel(meeting.topic)}`;
    return (
      <Link
        to={`/appointments/meetings/${meeting._id}`}
        className={past ? 'wc-block wc-block--past' : 'wc-block wc-block--meeting'}
        aria-label={`${slot.student?.fullName ?? 'Meeting'}, ${longDay(slot.date)} ${slot.from}, ${missed ? 'missed' : topicLabel(meeting.topic)}`}
      >
        <span className="wc-block__name">{slot.student?.fullName ?? 'Meeting'}</span>
        <span className="wc-block__line">{line}</span>
      </Link>
    );
  }
  if (past || slot.status === 'past') return <div className="wc-block wc-block--past" aria-label={`${slot.from}, past`} />;
  return (
    <div className="wc-block wc-block--free">
      <span className="wc-block__free">Free</span>
      <button type="button" className="wc-block__x" aria-label={`Remove ${longDay(slot.date)} ${slot.from}`} onClick={() => onRemove(slot)}>
        <Icon name="x" size={13} />
      </button>
    </div>
  );
}
