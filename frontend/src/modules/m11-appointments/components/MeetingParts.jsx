import { Link } from 'react-router-dom';
import { Badge, Button, Icon } from '../../../components/ui';
import { dayLabel, dayWithYear, timeRange, topicLabel, cairoDay } from '../meetingFormat';
import { firstNameOf, possessive } from '../meetingHelpers';

/**
 * Module 11, the meeting page's parts: the student row, the brief's four points, the appointment panel and the saved
 * note/plan of a closed meeting. Everything here is for the advisor (and the Coordinator), never the student.
 */

const TREND = { better: { label: 'Improving', tone: 'success' }, worse: { label: 'Slipping', tone: 'warning' }, steady: { label: 'Steady', tone: 'neutral' } };

/** Name · "61-22503 · CS · semester 5" · GPA + trend · degree progress. */
export function StudentRow({ meeting, academic }) {
  const { studentId, major, semester } = meeting.details;
  const trend = TREND[academic.trend];
  return (
    <div className="mp-student">
      <div className="mp-student__who">
        <div>
          <div className="mp-student__name">{meeting.student.fullName}</div>
          <div className="mp-student__facts">{[studentId, major, semester && `semester ${semester}`].filter(Boolean).join(' · ')}</div>
        </div>
        <div className="mp-student__gpa">
          <span className="mp-muted">GPA</span>
          <strong>{academic.gpa == null ? '—' : academic.gpa.toFixed(2)}</strong>
          {trend && <Badge tone={trend.tone}>{trend.label}</Badge>}
        </div>
      </div>
      {academic.percent != null && (
        <div className="mp-degree">
          <div className="mp-degree__line">
            <strong>Degree {academic.percent}%</strong>
            {academic.remainingHours != null && <span className="mp-muted"> · {academic.remainingHours} h left</span>}
          </div>
          <span className="mp-degree__bar" role="img" aria-label={`${academic.percent}% of the degree hours completed`}>
            <i style={{ width: `${academic.percent}%` }} />
          </span>
        </div>
      )}
    </div>
  );
}

/** The student's own words when they booked. */
export function StudentNote({ meeting }) {
  if (!meeting.studentNote) return null;
  return (
    <blockquote className="mp-quote">
      <strong>{possessive(firstNameOf(meeting.student.fullName))} note:</strong> “{meeting.studentNote}”
    </blockquote>
  );
}

const ICON_TONES = { success: 'success', warning: 'warning', info: 'info', danger: 'danger', primary: 'primary' };

/** "BRIEF", the two-sentence summary and the four points (icon square + bold phrase + one line). */
export function BriefSection({ brief }) {
  return (
    <section className="mp-brief" aria-labelledby="mp-brief">
      <div className="mp-sechead">
        <h2 id="mp-brief" className="mp-label">Brief</h2>
      </div>
      <p className="mp-summary">{brief.summary}</p>
      <ul className="mp-points">
        {(brief.highlights ?? []).map((h) => (
          <li key={h.key} className="mp-point">
            <span className={`mp-point__icon is-${ICON_TONES[h.tone] ?? 'info'}`} aria-hidden="true">
              <Icon name={h.icon} size={15} />
            </span>
            <span>
              <strong>{h.title}</strong> {h.detail}
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** The right panel: APPOINTMENT rows and the two links. onLeave: remember the meeting before leaving it. */
export function AppointmentPanel({ meeting, tag, onLeave }) {
  const first = firstNameOf(meeting.student.fullName);
  const rows = [
    ['Status', <Badge key="s" tone={tag.tone}>{tag.label}</Badge>],
    ['Date', `${dayLabel(meeting.date).split(' ')[0]} ${dayWithYear(meeting.date)}`],
    ['Time', timeRange(meeting.start, meeting.end)],
    ['Place', meeting.place || '—'],
    ['Topic', topicLabel(meeting.topic)],
    ['Booked', meeting.bookedAt ? dayLabel(cairoDay(meeting.bookedAt)) : '—'],
  ];
  return (
    <aside className="mp-side" aria-labelledby="mp-side">
      <h2 id="mp-side" className="mp-label">Appointment</h2>
      <dl className="mp-rows">
        {rows.map(([k, v]) => (
          <div key={k} className="mp-row">
            <dt>{k}</dt>
            <dd>{v}</dd>
          </div>
        ))}
      </dl>
      <div className="mp-side__links" onClickCapture={onLeave}>
        <Button as={Link} className="mp-side__btn" to={`/advising-scheduling/${meeting.student._id}/courses`}>
          Open {possessive(first)} draft
        </Button>
        <Button as={Link} className="mp-side__btn" to={`/advising-students/${meeting.student._id}/academic-history`}>
          Academic history
        </Button>
      </div>
    </aside>
  );
}

const LOAD_LABEL = { light: 'Light', balanced: 'Balanced', heavy: 'Heavy' };

/** A closed meeting: the advisor's saved note and plan, read only. */
export function SavedMeeting({ meeting }) {
  const plan = meeting.plan;
  const lines = plan
    ? [
        plan.addedToDraft?.length > 0 && ['Added to the draft', plan.addedToDraft.join(', ')],
        plan.agreed?.length > 0 && ['Agreed, not added yet', plan.agreed.join(', ')],
        plan.removalsRequested?.length > 0 && ['Removal requested', plan.removalsRequested.join(', ')],
        plan.hours > 0 && ['Term load', `${plan.hours} h · ${LOAD_LABEL[plan.load] ?? plan.load} (effort ${plan.effort} h)`],
      ].filter(Boolean)
    : [];
  return (
    <section className="mp-saved" aria-labelledby="mp-saved">
      <h2 id="mp-saved" className="mp-label">{meeting.status === 'missed' ? 'Missed meeting' : 'Meeting note and plan'}</h2>
      {meeting.advisorNote ? <p className="mp-saved__note">{meeting.advisorNote}</p> : <p className="mp-muted">No note was written.</p>}
      {lines.length > 0 && (
        <dl className="mp-rows mp-rows--plan">
          {lines.map(([k, v]) => (
            <div key={k} className="mp-row">
              <dt>{k}</dt>
              <dd>{v}</dd>
            </div>
          ))}
        </dl>
      )}
      {meeting.tickedPoints?.length > 0 && (
        <ul className="mp-saved__points">
          {meeting.tickedPoints.map((p) => (
            <li key={p}>
              <Icon name="check" size={13} /> {p}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
