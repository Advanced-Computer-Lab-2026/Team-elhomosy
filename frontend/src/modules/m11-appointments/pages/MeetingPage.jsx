import { useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { Alert, BackLink, Button, Modal, PageHeader, PageState, Skeleton, useToast } from '../../../components/ui';
import { useApi } from '../../../hooks';
import { errorMessage } from '../../../api/client';
import { useAuth } from '../../../context/AuthContext';
import { cancelMeetingAsAdvisor, fetchMeeting, startMeeting } from '../meetingsApi';
import { dayLabel, timeRange } from '../meetingFormat';
import { firstNameOf, meetingStatusTag, useNow } from '../meetingHelpers';
import { setReturn } from '../returnToMeeting';
import { SavedMeeting } from '../components/MeetingParts';
import { AppointmentSide, BriefHeader, TalkingPoints, TopicSection } from '../components/MeetingBrief';
import '../appointments.css';
import '../advisor-meetings.css';

/**
 * /appointments/meetings/:id: the Student Brief before a meeting (advisor; the Coordinator reads it).
 * Left: who the student is, their note, the brief and its four points. Right: the appointment and two links.
 * "Start meeting" (next to "Cancel meeting", early too) leads to the planning page; a closed meeting shows its saved
 * note and plan instead.
 */
export default function MeetingPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const toast = useToast();
  const { user } = useAuth();
  const now = useNow(15000);
  const q = useApi((signal) => fetchMeeting(id, signal), [id]);
  const [cancelling, setCancelling] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const meeting = q.data?.meeting;
  const isAdvisor = user?.role === 'advisor';
  const open = meeting?.status === 'booked';
  const canStart = isAdvisor && open;
  const first = meeting ? firstNameOf(meeting.student.fullName) : '';

  const start = async () => {
    if (meeting.startedAt) return navigate(`/appointments/meetings/${id}/plan`);
    setBusy(true);
    try {
      await startMeeting(id);
      navigate(`/appointments/meetings/${id}/plan`);
    } catch (err) {
      toast(errorMessage(err), { tone: 'danger' });
      setBusy(false);
    }
  };

  const cancel = async () => {
    setBusy(true);
    setError('');
    try {
      await cancelMeetingAsAdvisor(id);
      toast(`Meeting with ${meeting.student.fullName} cancelled`);
      navigate('/appointments');
    } catch (err) {
      setError(errorMessage(err));
      setBusy(false);
    }
  };

  // leaving through one of the brief's links: remember the meeting, so the next page offers "Back to the meeting"
  const leave = (m) => () => setReturn({ meetingId: m._id, name: m.student.fullName, userId: user?._id });

  const actions =
    isAdvisor && open ? (
      <>
        {!meeting.startedAt && new Date(meeting.start).getTime() > now && (
          <Button className="mp-btn-danger-outline" onClick={() => setCancelling(true)}>
            Cancel meeting
          </Button>
        )}
        {canStart && (
          <Button variant="primary" icon="arrowRight" loading={busy && !cancelling} onClick={start}>
            {meeting.startedAt ? 'Continue meeting' : 'Start meeting'}
          </Button>
        )}
      </>
    ) : null;


  return (
    <>
      <BackLink to="/appointments" label="Appointments" />
      <PageHeader title="Student Brief" actions={actions} />
      <PageState request={q} skeleton={<MeetingSkeleton />} errorTitle="Could not open this meeting">
        {({ meeting: m, brief }) => (
          <div className="mb-page">
            <BriefHeader meeting={m} brief={brief} />
            <div className="mb-cols">
              <div className="mb-main">
                {m.status !== 'booked' && <SavedMeeting meeting={m} />}
                <TopicSection meeting={m} brief={brief} />
                <TalkingPoints meeting={m} brief={brief} onLeave={leave(m)} />
              </div>
              <AppointmentSide meeting={m} tag={meetingStatusTag(m, now)} onLeave={leave(m)} />
            </div>
          </div>
        )}
      </PageState>

      {meeting && (
        <Modal
          open={cancelling}
          onClose={() => setCancelling(false)}
          title="Cancel this meeting?"
          icon="alert"
          width={460}
          footer={
            <>
              <Button variant="ghost" onClick={() => setCancelling(false)}>
                Keep meeting
              </Button>
              <Button variant="danger" icon="trash" loading={busy} onClick={cancel}>
                Cancel meeting
              </Button>
            </>
          }
        >
          <p className="mp-confirm">
            {dayLabel(meeting.date)}, {timeRange(meeting.start, meeting.end)} with {meeting.student.fullName}. {first} is notified, and the time becomes free for
            other students.
          </p>
          {error && <Alert tone="danger" title="Could not cancel the meeting">{error}</Alert>}
        </Modal>
      )}
    </>
  );
}

function MeetingSkeleton() {
  return (
    <div className="mb-page" role="status" aria-busy="true" aria-label="Loading the meeting">
      <Skeleton width="100%" height={84} />
      <div className="mb-cols">
        <div className="mb-main">
          <Skeleton width={320} height={24} />
          <Skeleton width="100%" height={48} />
          <Skeleton width="100%" height={180} />
        </div>
        <div className="mb-side">
          <Skeleton width={120} height={12} />
          <Skeleton width="100%" height={160} />
        </div>
      </div>
    </div>
  );
}
