import { useEffect, useId, useState } from 'react';
import { Alert, Button, IconButton, Modal, Spinner } from '../../../components/ui';
import { useApi } from '../../../hooks';
import { errorMessage } from '../../../api/client';
import { bookMeeting, fetchFreeSlots } from '../studentApi';
import { TOPICS, WEEKDAY_HEADERS, addMonths, dayLabel, dayLabelLong, dayMonthOf, monthTitle, monthWeeks, timeRange } from '../meetingFormat';

const FRIDAY_COLUMN = 6; // weeks start on Saturday

/**
 * "Book a meeting" pop-up, calendar style: a month (weeks from Saturday) on the left, the picked day's free times on the
 * right, then the topic and an optional note. The month's free times are loaded when it opens and when the month changes.
 * A 409 (time just taken, already booked) is shown inside the pop-up and the free times are reloaded.
 * advisor: { fullName, place }; onBooked({ appointment, when }) after a successful booking.
 */
export default function BookMeetingModal({ open, onClose, onBooked, advisor, meetingMinutes = 20 }) {
  const [month, setMonth] = useState(null); // "YYYY-MM"; null = this month (the API decides "this")
  const [reload, setReload] = useState(0);
  const [day, setDay] = useState(null);
  const [slotId, setSlotId] = useState(null);
  const [topic, setTopic] = useState(null);
  const [note, setNote] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const noteId = useId();
  const topicLabelId = useId();

  // a fresh pop-up every time it opens
  useEffect(() => {
    if (!open) return;
    setMonth(null);
    setDay(null);
    setSlotId(null);
    setTopic(null);
    setNote('');
    setError('');
  }, [open]);

  const q = useApi((signal) => fetchFreeSlots(month ?? '', signal), [month, reload], { enabled: open });
  const data = q.data;
  const shownMonth = month ?? data?.month ?? null;
  const thisMonth = data?.today?.slice(0, 7);
  const lastMonth = data?.advisingDeadline?.slice(0, 7);
  const byDay = new Map((data?.days ?? []).map((d) => [d.date, d.slots]));
  const daySlots = day ? byDay.get(day) ?? [] : [];
  const slot = daySlots.find((s) => s._id === slotId);
  const advisorName = advisor?.fullName ?? 'your advisor';

  const pickDay = (iso) => {
    setDay(iso);
    setSlotId(null);
    setError('');
  };

  const book = async () => {
    setSaving(true);
    setError('');
    try {
      const result = await bookMeeting({ slotId, topic, note: note.trim() });
      onBooked(result);
    } catch (err) {
      setError(errorMessage(err));
      if (err?.response?.status === 409) {
        setSlotId(null);
        setReload((n) => n + 1); // the times changed: show the current ones
      }
    } finally {
      setSaving(false);
    }
  };

  const choice = slot ? `${dayLabel(day)}, ${timeRange(slot.start, slot.end)}` : 'Pick a day and a time';

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Book a Meeting"
      description={[`With ${advisorName}`, advisor?.place, `${meetingMinutes} minutes`].filter(Boolean).join(' · ')}
      width={820}
      className="sa-book"
      footer={
        <>
          <span className="sa-book__choice" aria-live="polite">
            {choice}
          </span>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="primary" onClick={book} loading={saving} disabled={!day || !slot || !topic}>
            Book meeting
          </Button>
        </>
      }
    >
      {!data && q.error && <Alert tone="danger" title="Could not load the free times">{q.error}</Alert>}
      {!data && !q.error && <Spinner />}

      {data && (
        <div className="sa-book__halves" aria-busy={q.refreshing || undefined}>
          {/* left: the month */}
          <div className="sa-cal">
            <div className="sa-cal__head">
              <IconButton icon="chevLeft" label="Previous month" disabled={!shownMonth || shownMonth <= thisMonth} onClick={() => setMonth(addMonths(shownMonth, -1))} />
              <span className="sa-cal__title">{shownMonth && monthTitle(shownMonth)}</span>
              <IconButton icon="chevRight" label="Next month" disabled={!shownMonth || !lastMonth || shownMonth >= lastMonth} onClick={() => setMonth(addMonths(shownMonth, 1))} />
            </div>
            <div className="sa-cal__grid" role="group" aria-label={shownMonth ? monthTitle(shownMonth) : 'Month'}>
              <div className="sa-cal__row" aria-hidden="true">
                {WEEKDAY_HEADERS.map((w, i) => (
                  <span key={w} className={i === FRIDAY_COLUMN ? 'sa-cal__wd is-off' : 'sa-cal__wd'}>
                    {w}
                  </span>
                ))}
              </div>
              {shownMonth &&
                monthWeeks(shownMonth).map((week, w) => (
                  <div key={w} className="sa-cal__row">
                    {week.map((iso, i) => {
                      if (!iso) return <span key={i} className="sa-cal__cell" />;
                      const free = byDay.get(iso)?.length ?? 0;
                      const classes = [
                        'sa-day',
                        free > 0 && 'is-free',
                        day === iso && 'is-selected',
                        iso === data.today && 'is-today',
                        i === FRIDAY_COLUMN && 'is-off',
                        iso === data.advisingDeadline && 'is-deadline',
                      ].filter(Boolean).join(' ');
                      const label = `${dayLabelLong(iso)}, ${free > 0 ? `${free} free time${free === 1 ? '' : 's'}` : 'no free times'}${iso === data.advisingDeadline ? ', advising closes' : ''}`;
                      return (
                        <span key={iso} className="sa-cal__cell">
                          <button type="button" className={classes} disabled={free === 0} aria-label={label} aria-pressed={day === iso} onClick={() => pickDay(iso)}>
                            {Number(iso.slice(8))}
                          </button>
                        </span>
                      );
                    })}
                  </div>
                ))}
            </div>
            <div className="sa-cal__legend">
              <span><i className="sa-swatch sa-swatch--free" />Free times</span>
              <span><i className="sa-swatch sa-swatch--none" />Fully booked or no office hours</span>
              {data.advisingDeadline && (
                <span><i className="sa-swatch sa-swatch--deadline" />Advising closes {dayMonthOf(data.advisingDeadline)}</span>
              )}
            </div>
          </div>

          {/* right: the day's free times */}
          <div className="sa-times">
            {!day ? (
              <div className="sa-times__empty">
                <div className="sa-times__title">Pick a day</div>
                <div className="sa-muted">Days in teal have free times with {advisorName}.</div>
              </div>
            ) : (
              <>
                <div className="sa-times__title">{dayLabel(day)}</div>
                <div className="sa-muted">{daySlots.length === 0 ? 'No free times left on this day.' : `${daySlots.length} free time${daySlots.length === 1 ? '' : 's'}`}</div>
                <div className="sa-times__list" role="group" aria-label={`Free times on ${dayLabel(day)}`}>
                  {daySlots.map((s) => (
                    <button key={s._id} type="button" className="sa-time" aria-pressed={slotId === s._id} onClick={() => setSlotId(s._id)}>
                      {timeRange(s.start, s.end)}
                    </button>
                  ))}
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {data && slot && (
        <div className="sa-book__details">
          <div className="ot-field">
            <span id={topicLabelId}>Topic</span>
            <div className="sa-topics" role="group" aria-labelledby={topicLabelId}>
              {TOPICS.map((t) => (
                <button key={t.value} type="button" className="ap-day sa-topic" aria-pressed={topic === t.value} onClick={() => setTopic(t.value)}>
                  {t.label}
                </button>
              ))}
            </div>
          </div>
          <div className="ot-field">
            <label htmlFor={noteId}>Note for {advisorName} (optional)</label>
            <textarea id={noteId} className="sa-note" rows={2} maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} placeholder="What would you like to talk about?" />
            <span className="sa-small sa-note__count">{note.length}/500</span>
          </div>
        </div>
      )}

      {error && <Alert tone="danger" title="Could not book the meeting">{error}</Alert>}
    </Modal>
  );
}
