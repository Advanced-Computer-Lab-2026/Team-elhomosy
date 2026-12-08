import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Badge, Button, Checkbox, ConfirmDialog, PageState, Skeleton, useToast } from '../../../components/ui';
import { useApi } from '../../../hooks';
import { errorMessage } from '../../../api/client';
import { fetchMeeting, markMissed, saveMeetingNote } from '../meetingsApi';
import { meetingTag } from '../meetingTags';
import { AcademicPicture, BriefRows } from './BriefParts';
import { useAuth } from '../../../context/AuthContext';
import { readDraft, saveDraft, setReturn } from '../returnToMeeting';

/**
 * One meeting: who it is (the time and topic are on the list), what the student asked, the brief, the talking points (tick as you go), the note and the
 * actions. onChanged: reload the list after a note is saved or the meeting is marked missed.
 */
export default function MeetingDetail({ id, onChanged }) {
  const q = useApi((signal) => fetchMeeting(id, signal), [id]);
  return (
    <PageState request={q} skeleton={<DetailSkeleton />} errorTitle="Could not open this meeting">
      {(data) => <Detail key={id} data={data} onRefresh={q.retry} onChanged={onChanged} />}
    </PageState>
  );
}

function Detail({ data, onRefresh, onChanged }) {
  const { meeting, brief } = data;
  const toast = useToast();
  const { user } = useAuth();
  // what was typed but not saved before leaving for another page comes back with the meeting
  const [ticked, setTicked] = useState(() => readDraft(meeting._id)?.ticked ?? meeting.tickedPoints ?? []);
  const [note, setNote] = useState(() => readDraft(meeting._id)?.note ?? meeting.advisorNote ?? '');
  const [status, setStatus] = useState(meeting.status);
  const [busy, setBusy] = useState(false);
  const [asking, setAsking] = useState(false);

  useEffect(() => setStatus(meeting.status), [meeting.status]);
  useEffect(() => saveDraft(meeting._id, { note, ticked }), [meeting._id, note, ticked]);

  // any link that leaves the meeting (draft, history, a request page) remembers where to come back to
  const rememberOnLeave = (e) => {
    if (e.target.closest('a')) setReturn({ meetingId: meeting._id, name: meeting.student.fullName, userId: user?._id });
  };

  // points ticked earlier stay listed even if the brief has moved on since
  const points = [...brief.points, ...ticked.filter((p) => !brief.points.includes(p))];
  const toggle = (point) => setTicked((t) => (t.includes(point) ? t.filter((p) => p !== point) : [...t, point]));
  const open = status === 'booked';
  const tag = meetingTag({ ...meeting, status, hasNote: Boolean(meeting.advisorNote || meeting.tickedPoints?.length) });
  const { studentId, major, semester } = meeting.details;

  const run = async (action, message) => {
    setBusy(true);
    try {
      const result = await action();
      setStatus(result.meeting.status);
      toast(message);
      setAsking(false);
      saveDraft(result.meeting._id, null); // what the server holds is now the truth
      onChanged();
    } catch (err) {
      toast(errorMessage(err), { tone: 'danger' });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="ap-md" onClickCapture={rememberOnLeave}>
      <div className="ap-md__scroll">
        <header className="ap-md__head">
          <div className="ap-md__titlerow">
            <h2 className="ap-md__name">{meeting.student.fullName}</h2>
            <Link className="ap-md__link" to={`/advising-students/${meeting.student._id}/academic-history`}>
              Academic history
            </Link>
          </div>
          <p className="ap-md__facts">{[studentId, major, `semester ${semester}`].filter(Boolean).join(' · ')}</p>
          {tag && <Badge tone={tag.tone}>{tag.label}</Badge>}
        </header>

        {meeting.studentNote && <blockquote className="ap-md__quote">“{meeting.studentNote}”</blockquote>}

        <AcademicPicture academic={brief.academic} />

        <section aria-labelledby="ap-brief">
          <div className="ap-md__sechead">
            <h3 id="ap-brief" className="ap-md__label">Brief</h3>
            <button type="button" className="ap-md__link" onClick={onRefresh}>
              Refresh
            </button>
          </div>
          <p className="ap-md__summary">{brief.summary}</p>
          <BriefRows rows={brief.rows} />
        </section>

        <section aria-labelledby="ap-points">
          <h3 id="ap-points" className="ap-md__label">Talk about · tick as you go</h3>
          <ul className="ap-md__points">
            {points.map((p) => (
              <li key={p}>
                <Checkbox label={<span>{p}</span>} checked={ticked.includes(p)} onChange={() => toggle(p)} />
              </li>
            ))}
          </ul>
          <p className="ap-md__source">Written from Slotify’s rules · check before acting · never shown to the student</p>
        </section>

        <section>
          <div className="ap-md__sechead">
            <label htmlFor="ap-note" className="ap-md__notelabel">Meeting note</label>
            <span className="ap-md__source">
              {ticked.length > 0 && `${ticked.length} ticked ${ticked.length === 1 ? 'point' : 'points'} added · `}advisors and Coordinator only
            </span>
          </div>
          <textarea id="ap-note" className="ap-md__note" rows={3} maxLength={1000} placeholder="Anything else you agreed" value={note} onChange={(e) => setNote(e.target.value)} />
        </section>
      </div>

      <footer className="ap-md__foot">
        <Button as={Link} to={`/advising-scheduling/${meeting.student._id}/courses`} variant="secondary">
          Open draft
        </Button>
        <span className="ap-md__footright">
          {open && meeting.started && (
            <Button variant="secondary" onClick={() => setAsking(true)}>
              Mark as missed
            </Button>
          )}
          <Button variant="primary" disabled={busy || (!note.trim() && ticked.length === 0)} onClick={() => run(() => saveMeetingNote(meeting._id, { advisorNote: note, tickedPoints: ticked }), 'Note saved')}>
            Save note
          </Button>
        </span>
      </footer>

      <ConfirmDialog open={asking} onClose={() => setAsking(false)} onConfirm={() => run(() => markMissed(meeting._id), 'Marked as missed')} loading={busy} title="Mark as Missed?" confirmLabel="Mark as missed">
        {meeting.student.fullName} did not come to this meeting.
      </ConfirmDialog>
    </div>
  );
}

function DetailSkeleton() {
  return (
    <div className="ap-md ap-md--loading" role="status" aria-busy="true" aria-label="Loading the meeting">
      <Skeleton width={220} height={24} />
      <Skeleton width="70%" height={14} />
      <Skeleton width="100%" height={220} />
      <Skeleton width="100%" height={90} />
    </div>
  );
}
