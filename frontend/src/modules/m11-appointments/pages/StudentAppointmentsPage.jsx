import { useRef, useState } from 'react';
import { Alert, Badge, Button, DataTable, EmptyState, Modal, PageHeader, PageState, Skeleton, useToast } from '../../../components/ui';
import { useApi } from '../../../hooks';
import { errorMessage } from '../../../api/client';
import { cancelMeeting, downloadMeetingIcs, fetchMyAppointments } from '../studentApi';
import { dayWithYear, instantLabel, relativeDay, tileParts, timeRange, topicLabel, dayLabel } from '../meetingFormat';
import BookMeetingModal from '../components/BookMeetingModal';
import '../appointments.css';
import '../student-appointments.css';

/**
 * The advising student's Appointments page: the upcoming meeting with their advisor, past meetings, and the
 * "Book a meeting" pop-up. Booking is off (button disabled + the reason under the header) while the student already
 * has a meeting, has no advisor, advising closed or the advisor has no free times.
 */
export default function StudentAppointmentsPage() {
  const toast = useToast();
  const q = useApi((signal) => fetchMyAppointments(signal), []);
  const [booking, setBooking] = useState(false);
  const upcomingRef = useRef(null);
  const data = q.data;
  const advisorName = data?.advisor?.fullName;

  const subtitle = advisorName
    ? `Meetings with your advisor, ${advisorName}${data.advisor.place ? `, in ${data.advisor.place}` : ''}. Each meeting is ${data.meetingMinutes} minutes.`
    : 'Meetings with your advisor.';

  const onBooked = (result) => {
    setBooking(false);
    q.retry();
    toast(`Meeting booked: ${result.when}`, {
      action: { label: 'View', onClick: () => upcomingRef.current?.focus() },
      duration: 6000,
    });
  };

  return (
    <>
      <PageHeader
        title="Appointments"
        subtitle={subtitle}
        actions={
          <Button variant="primary" icon="plus" disabled={!data?.canBook} onClick={() => setBooking(true)}>
            Book a meeting
          </Button>
        }
      />
      <PageState request={q} skeleton={<StudentSkeleton />}>
        {(d) => (
          <>
            {!d.canBook && d.cannotBookReason && (
              <div className="sa-reason">
                <Alert tone="info">{d.cannotBookReason}</Alert>
              </div>
            )}
            <div className="ap-panel sa-panel">
              {!d.upcoming && d.past.length === 0 ? (
                <EmptyState
                  icon="calendar"
                  title="No meetings yet"
                  description={advisorName ? `Book 20 minutes with ${advisorName} to talk about your schedule, extra hours or graduation plan.` : 'You can book meetings once you have an advisor.'}
                  action={
                    d.canBook && (
                      <Button variant="primary" icon="plus" onClick={() => setBooking(true)}>
                        Book a meeting
                      </Button>
                    )
                  }
                />
              ) : (
                <>
                  {d.upcoming && (
                    <section aria-labelledby="sa-upcoming" ref={upcomingRef} tabIndex={-1} className="sa-section">
                      <h2 id="sa-upcoming" className="sa-label">Upcoming</h2>
                      <UpcomingMeeting meeting={d.upcoming} today={d.today} advisorName={advisorName} onCancelled={q.retry} />
                    </section>
                  )}
                  {d.upcoming && d.past.length > 0 && <hr className="sa-divider" />}
                  {d.past.length > 0 && (
                    <section aria-labelledby="sa-past" className="sa-section">
                      <h2 id="sa-past" className="sa-label">Past meetings · {d.past.length}</h2>
                      <DataTable columns={pastColumns(advisorName)} rows={d.past} />
                    </section>
                  )}
                </>
              )}
            </div>
          </>
        )}
      </PageState>
      {data?.canBook && (
        <BookMeetingModal open={booking} onClose={() => setBooking(false)} onBooked={onBooked} advisor={data.advisor} meetingMinutes={data.meetingMinutes} />
      )}
    </>
  );
}

function UpcomingMeeting({ meeting, today, advisorName, onCancelled }) {
  const toast = useToast();
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [downloading, setDownloading] = useState(false);
  const tile = tileParts(meeting.date);
  const canCancel = new Date(meeting.cancelUntil) > new Date();
  const started = new Date(meeting.start) <= new Date();
  const who = advisorName ?? 'your advisor';

  const cancel = async () => {
    setBusy(true);
    setError('');
    try {
      await cancelMeeting(meeting._id);
      setConfirming(false);
      toast('Meeting cancelled');
      onCancelled();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const download = async () => {
    setDownloading(true);
    try {
      await downloadMeetingIcs(meeting._id, `advising-meeting-${meeting.date}.ics`);
    } catch (err) {
      toast(errorMessage(err), { tone: 'danger' });
    } finally {
      setDownloading(false);
    }
  };

  return (
    <div className="sa-upcoming">
      <div className="sa-tile" aria-hidden="true">
        <span className="sa-tile__wd">{tile.weekday}</span>
        <span className="sa-tile__day">{tile.day}</span>
        <span className="sa-tile__mon">{tile.month}</span>
      </div>
      <div className="sa-upcoming__body">
        <Badge tone={started ? 'warning' : 'success'}>{started ? `Waiting for ${who} to close it` : relativeDay(today, meeting.date)}</Badge>
        <div className="sa-upcoming__when">
          <span className="ot-sr-only">{dayLabel(meeting.date)}, </span>
          {timeRange(meeting.start, meeting.end)}
          {meeting.place && ` · ${meeting.place}`}
        </div>
        <div className="sa-upcoming__line">
          <span className="sa-muted">Topic:</span> {topicLabel(meeting.topic)}
        </div>
        {meeting.studentNote && (
          <div className="sa-upcoming__line sa-upcoming__note">
            <span className="sa-muted">Your note:</span> {meeting.studentNote}
          </div>
        )}
      </div>
      <div className="sa-upcoming__actions">
        {meeting.googleCalendarUrl ? (
          <Button icon="calendar" href={meeting.googleCalendarUrl} target="_blank" rel="noreferrer">
            Add to calendar
          </Button>
        ) : (
          <Button icon="download" loading={downloading} onClick={download}>
            Add to calendar
          </Button>
        )}
        {!started && (
          <Button variant="danger" icon="x" disabled={!canCancel} onClick={() => setConfirming(true)}>
            Cancel meeting
          </Button>
        )}
        {!started && (
          <span className="sa-small">{canCancel ? `Cancel until ${instantLabel(meeting.cancelUntil)}` : 'It starts in under 2 hours, so it can no longer be cancelled.'}</span>
        )}
      </div>

      {/* Modal rather than ConfirmDialog: its button must read "Keep meeting", not a second "Cancel" next to "Cancel meeting" */}
      <Modal
        open={confirming}
        onClose={() => setConfirming(false)}
        title="Cancel your meeting?"
        icon="alert"
        width={440}
        footer={
          <>
            <Button variant="ghost" onClick={() => setConfirming(false)}>
              Keep meeting
            </Button>
            <Button variant="danger" icon="trash" loading={busy} onClick={cancel}>
              Cancel meeting
            </Button>
          </>
        }
      >
        <div className="sa-confirm">
          {dayLabel(meeting.date)}, {timeRange(meeting.start, meeting.end)} with {who}. {advisorName ?? 'Your advisor'} will be notified, and the time becomes free
          for other students.
        </div>
        {error && <Alert tone="danger" title="Could not cancel the meeting">{error}</Alert>}
      </Modal>
    </div>
  );
}

function pastColumns(advisorName) {
  return [
    { key: 'date', header: 'Date', render: (m) => dayWithYear(m.date) },
    { key: 'time', header: 'Time', render: (m) => timeRange(m.start, m.end) },
    { key: 'topic', header: 'Topic', render: (m) => topicLabel(m.topic) },
    { key: 'status', header: 'Status', render: (m) => <PastStatus meeting={m} advisorName={advisorName} /> },
  ];
}

function PastStatus({ meeting, advisorName }) {
  if (meeting.status === 'met') return <Badge tone="success">Met</Badge>;
  if (meeting.status === 'missed') return <Badge tone="danger">Missed</Badge>;
  return <Badge tone="neutral">{meeting.cancelledBy === 'student' ? 'Cancelled by you' : `Cancelled by ${advisorName ?? 'your advisor'}`}</Badge>;
}

function StudentSkeleton() {
  return (
    <div className="ap-panel sa-panel" role="status" aria-busy="true" aria-label="Loading your meetings">
      <Skeleton width={90} height={12} />
      <div className="sa-upcoming">
        <Skeleton width={88} height={88} radius="var(--radius-card)" />
        <div className="sa-upcoming__body">
          <Skeleton width={80} height={20} radius="var(--radius-pill)" />
          <Skeleton width={260} height={22} />
          <Skeleton width={160} height={14} />
        </div>
      </div>
      <Skeleton width="100%" height={160} radius="var(--radius-card)" />
    </div>
  );
}
