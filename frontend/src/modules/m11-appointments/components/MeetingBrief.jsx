import { Link } from 'react-router-dom';
import { Badge, Button, Icon } from '../../../components/ui';
import { dayLabel, dayWithYear, timeRange, topicLabel, cairoDay } from '../meetingFormat';
import { firstNameOf, possessive } from '../meetingHelpers';

/**
 * Module 11, the advising brief as the advisor reads it (the Student Brief page and the top of the meeting page), in one white card: a header (name, links, GPA, degree, this term + its load), then
 *   1  Start with <name>'s topic   the topic, the student's note, and the extra-hours verdict
 *   2  Talking points              the brief's other points, each with the page that shows the records behind it
 * and an Appointment column. Everything here is for the advisor (and the Coordinator), never the student.
 * onLeave: remember the meeting before one of the links leaves it ("Back to the meeting" then shows on the next page).
 */

export const LOAD = { light: { label: 'Light', tone: 'success' }, balanced: { label: 'Balanced', tone: 'info' }, heavy: { label: 'Heavy', tone: 'warning' } };
const TREND = { better: { label: 'Improving', tone: 'success' }, worse: { label: 'Slipping', tone: 'warning' }, steady: { label: 'Steady', tone: 'neutral' } };

/** The pages the brief's points lead to. */
export const meetingLinks = (meeting) => ({
  draft: `/advising-scheduling/${meeting.student._id}/courses`,
  history: `/advising-students/${meeting.student._id}/academic-history`,
  requests: `/removal-requests${meeting.details?.studentId ? `?search=${encodeURIComponent(meeting.details.studentId)}` : ''}`,
});

/** Name, its links, and the three figures: GPA (with its trend), degree progress, this term's hours with the load. */
export function BriefHeader({ meeting, brief }) {
  const { studentId, major, semester } = meeting.details;
  const { academic, facts } = brief;
  const trend = TREND[academic.trend];
  const load = facts?.load?.level ? LOAD[facts.load.level] : null;
  return (
    <header className="mb-head">
      <div className="mb-who">
        <h2 className="mb-name">{meeting.student.fullName}</h2>
        <p className="mb-facts">{[studentId, major, semester && `semester ${semester}`].filter(Boolean).join(' · ')}</p>
      </div>
      <div className="mb-stat">
        <p className="mb-label">GPA</p>
        <div className="mb-stat__v">
          <strong>{academic.gpa == null ? '—' : academic.gpa.toFixed(2)}</strong>
          {trend && <Badge tone={trend.tone}>{trend.label}</Badge>}
        </div>
      </div>
      {academic.percent != null && (
        <div className="mb-stat">
          <p className="mb-label">Degree</p>
          <div className="mb-stat__v">
            <strong>{academic.percent}%</strong>
            {academic.remainingHours != null && <span className="mb-muted">· {academic.remainingHours} h left</span>}
          </div>
        </div>
      )}
      {facts?.hasDraft && (
        <div className="mb-stat">
          <p className="mb-label">This term</p>
          <div className="mb-stat__v">
            <strong>
              {facts.draftHours} / {facts.allowance} h
            </strong>
            {load && <Badge tone={load.tone}>{load.label}</Badge>}
          </div>
        </div>
      )}
    </header>
  );
}

/** A numbered section title: the black circle and the heading (and anything on the right of it). */
export function SectionTitle({ n, children, aside }) {
  return (
    <div className="mb-sec__h">
      <span className="mb-num">{n}</span>
      <h3 className="mb-sec__title">{children}</h3>
      {aside}
    </div>
  );
}

const INSIGHT_ICON = { success: 'check', warning: 'alert', danger: 'alert', info: 'alert', primary: 'check' };

/** 1: the topic the student picked, their own words, and the extra-hours verdict (the brief's first point). */
export function TopicSection({ meeting, brief }) {
  const first = firstNameOf(meeting.student.fullName);
  const verdict = (brief.highlights ?? []).find((h) => h.key === 'extra');
  return (
    <section className="mb-sec" aria-label="Topic">
      <SectionTitle n={1} aside={<Badge tone="neutral">{topicLabel(meeting.topic)}</Badge>}>
        Start with {possessive(first)} topic
      </SectionTitle>
      {meeting.studentNote && (
        <p className="mb-quote">
          {possessive(first)} note: “{meeting.studentNote}”
        </p>
      )}
      {verdict && (
        <div className={`mb-insight is-${verdict.tone}`}>
          <Icon name={INSIGHT_ICON[verdict.tone] ?? 'check'} size={16} />
          <span>
            <strong>{verdict.title}</strong> {verdict.detail}
          </span>
        </div>
      )}
    </section>
  );
}

const POINT_ICON_TONE = { success: 'success', warning: 'warning', info: 'info', danger: 'danger', primary: 'primary' };

/** 2 (on the brief page): the other points, each with a link to the records behind it. */
export function TalkingPoints({ meeting, brief, onLeave }) {
  const links = meetingLinks(meeting);
  const to = { load: [links.history, 'Transcript'], removal: [links.requests, 'Requests'], add: [links.draft, 'Draft'] };
  const rows = (brief.highlights ?? []).filter((h) => h.key !== 'extra');
  return (
    <section className="mb-sec" aria-label="Talking points">
      <SectionTitle n={2}>Talking points</SectionTitle>
      <ul className="mb-points" onClickCapture={onLeave}>
        {rows.map((h) => (
          <li key={h.key} className="mb-point">
            <span className={`mb-point__icon is-${POINT_ICON_TONE[h.tone] ?? 'info'}`} aria-hidden="true">
              <Icon name={h.icon} size={18} />
            </span>
            <span>
              <strong>{h.title}</strong> {h.detail}
            </span>
            {to[h.key] && (
              <Link to={to[h.key][0]} className="mb-link">
                {to[h.key][1]} →
              </Link>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}

/** The right column: when and where (read only). */
export function AppointmentSide({ meeting, tag, onLeave }) {
  const links = meetingLinks(meeting);
  const rows = [
    ['Date', `${dayLabel(meeting.date).split(' ')[0]} ${dayWithYear(meeting.date)}`],
    ['Time', timeRange(meeting.start, meeting.end)],
    ['Place', meeting.place || '—'],
    ['Booked on', meeting.bookedAt ? dayWithYear(cairoDay(meeting.bookedAt)) : '—'],
  ];
  return (
    <aside className="mb-side" aria-labelledby="mb-appt">
      <div className="mb-side__head">
        <h3 id="mb-appt" className="mb-label">
          Appointment
        </h3>
        <Badge tone={tag.tone}>{tag.label}</Badge>
      </div>
      <dl className="mb-kv">
        {rows.map(([k, v]) => (
          <div key={k} className="mb-kv__row">
            <dt>{k}</dt>
            <dd>{v}</dd>
          </div>
        ))}
      </dl>
      <div className="mb-side__links" onClickCapture={onLeave}>
        <Button as={Link} to={links.draft} icon="calendar">
          Open the draft
        </Button>
        <Button as={Link} to={links.history} icon="clock">
          Academic history
        </Button>
      </div>
    </aside>
  );
}
