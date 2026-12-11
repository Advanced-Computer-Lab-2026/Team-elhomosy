import { Card, EmptyState, Icon } from '../../../components/ui';
import { TYPE_LABELS, groupCode } from '../myWeek';
import { assistTarget } from '../../../assistant/driver/assistId';

/**
 * MODULE 9 (reqs 32, 33): the panels around the student's week.
 *   <RegisteredCoursesCard>  beside the week: every registered course, its credit hours and the total (req 32);
 *                            a row selects the course (req 33: its classes are outlined in the week) and shows its
 *                            instructors
 *   <CourseDetailsCard>      under the week: the selected course's credit hours, instructors and sessions (req 33)
 */

const tone = (c) => (c.tone ? { '--m09-bg': `var(--course-${c.tone}-bg)`, '--m09-fg': `var(--course-${c.tone}-fg)` } : undefined);

/**
 * plain (optional): no card of its own, for the side column inside the week's card; the total then sits under the
 * heading so "Registered courses" never wraps in the narrow column. The rows are the same either way.
 * bachelor (optional, req 60): { term, hours } when the schedule has the bachelor project: a first row "Bachelor project" with the term, its
 * hours (only when the response carries them; never a guessed number) counted in the total. It is not a class: not clickable, no colour.
 */
export function RegisteredCoursesCard({ courses, selectedId, onSelect, note, plain = false, bachelor = null }) {
  const total = courses.reduce((sum, c) => sum + (c.credits || 0), 0) + (bachelor?.hours || 0);
  const Wrap = plain ? 'section' : Card;
  return (
    <Wrap className="m09-panel m09-courses-card" aria-label={plain ? 'Registered courses' : undefined}>
      <div className={`m09-panel__head${plain ? ' m09-panel__head--stack' : ''}`}>
        <h2 className="m09-panel__title">Registered courses</h2>
        <span className="m09-total">
          Total <strong className="m09-total__value">{total}</strong> credit hours
        </span>
      </div>
      {note && <p className="m09-panel__note">{note}</p>}
      {courses.length === 0 && !bachelor ? (
        <EmptyState icon="book" title="No registered courses" description="You are not registered for any course this term yet." />
      ) : (
        <ul className="m09-courses">
          {bachelor && (
            <li key="bachelor-project">
              <div className="m09-courses__row">
                <span className="m09-courses__swatch is-icon" aria-hidden="true">
                  <Icon name="grad" size={16} />
                </span>
                <span className="m09-courses__text">
                  <span className="m09-courses__code">Bachelor project</span>
                  {bachelor.term && <span className="m09-courses__name">{bachelor.term}</span>}
                  <span className="m09-courses__note">No weekly classes</span>
                </span>
                {bachelor.hours != null && <span className="m09-courses__hours">{bachelor.hours} h</span>}
              </div>
            </li>
          )}
          {courses.map((c) => {
            const selected = c.id === selectedId;
            const content = (
              <>
                <span className="m09-courses__swatch" aria-hidden="true" />
                <span className="m09-courses__text">
                  <span className="m09-courses__code">{c.code}</span>
                  <span className="m09-courses__name">{c.name}</span>
                  {selected && c.instructors?.length > 0 && (
                    <span className="m09-courses__people">
                      <Icon name="user" size={12} />
                      {c.instructors.join(', ')}
                    </span>
                  )}
                </span>
                <span className="m09-courses__hours">{c.credits} h</span>
              </>
            );
            return (
              <li key={c.id} {...assistTarget('week.course', c.code)}>
                {onSelect ? (
                  <button
                    type="button"
                    className={`m09-courses__row${selected ? ' is-selected' : ''}`}
                    style={tone(c)}
                    aria-pressed={selected}
                    onClick={() => onSelect(c.id)}
                  >
                    {content}
                  </button>
                ) : (
                  <div className="m09-courses__row" style={tone(c)}>
                    {content}
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </Wrap>
  );
}

export function CourseDetailsCard({ course, sessions }) {
  if (!course) {
    return (
      <Card className="m09-panel">
        <span className="m09-panel__eyebrow">Course details</span>
        <p className="ot-muted" style={{ margin: 0 }}>
          Choose a class in your week, or a course on the right, to see its sessions.
        </p>
      </Card>
    );
  }
  const instructors = course.instructors.length ? course.instructors.join(', ') : 'Instructor to be announced';
  return (
    <Card className="m09-panel m09-details" style={tone(course)}>
      <div className="m09-details__head">
        <span className="m09-details__swatch" aria-hidden="true" />
        <div className="m09-details__title">
          <span className="m09-panel__eyebrow">Course details</span>
          <h2 className="m09-panel__course">
            {course.code} · {course.name}
          </h2>
        </div>
        <div className="m09-details__facts">
          <span className="m09-details__fact">
            <Icon name="layers" size={14} />
            {course.credits} credit hours
          </span>
          <span className="m09-details__fact">
            <Icon name="user" size={14} />
            {instructors}
          </span>
          <span className="m09-details__fact">
            <Icon name="clock" size={14} />
            {sessions.length} {sessions.length === 1 ? 'session' : 'sessions'} a week
          </span>
        </div>
      </div>
      <ul className="m09-sessions">
        {sessions.map((s) => (
          <li key={s.key} className="m09-session">
            <span className="m09-session__type">
              {TYPE_LABELS[s.type]} <strong>{groupCode(s.type, s.groupNumber)}</strong>
            </span>
            <span className="m09-session__when">
              {s.day} · {s.startTime}–{s.endTime}
            </span>
            <span className="m09-session__room">
              <Icon name="pin" size={12} />
              {s.room}
            </span>
          </li>
        ))}
      </ul>
    </Card>
  );
}
