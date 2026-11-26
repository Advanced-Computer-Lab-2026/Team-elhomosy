import { Card, EmptyState, Icon } from '../../../components/ui';
import { TYPE_LABELS, groupCode } from '../myWeek';

/**
 * MODULE 9 (reqs 32, 33): the panels around the student's week.
 *   <RegisteredCoursesCard>  beside the week: every registered course, its credit hours and the total (req 32);
 *                            a row selects the course (req 33: its classes are outlined in the week) and shows its
 *                            instructors
 *   <CourseDetailsCard>      under the week: the selected course's credit hours, instructors and sessions (req 33)
 */

const tone = (c) => (c.tone ? { '--m09-bg': `var(--course-${c.tone}-bg)`, '--m09-fg': `var(--course-${c.tone}-fg)` } : undefined);

/**
 * Req 32 (+ 33): the registered courses UNDER the week, inside its card: "Registered courses" with "Total N credit
 * hours" on the right, then one compact row of items (course-colour bar, code, name, hours) that wraps only when it
 * must. An item selects its course (its classes are outlined in the week); the selected one shows its instructors
 * in its tooltip.
 */
export function RegisteredCoursesRow({ courses, selectedId, onSelect }) {
  const total = courses.reduce((sum, c) => sum + (c.credits || 0), 0);
  return (
    <section className="m09-regrow" aria-labelledby="m09-regrow-title">
      <div className="m09-regrow__head">
        <h2 id="m09-regrow-title" className="m09-regrow__title">
          Registered courses
        </h2>
        <span className="m09-total">
          Total <strong className="m09-total__value">{total}</strong> credit hours
        </span>
      </div>
      {courses.length === 0 ? (
        <p className="m09-panel__note">You are not registered for any course this term yet.</p>
      ) : (
        <ul className="m09-regrow__list">
          {courses.map((c) => {
            const selected = c.id === selectedId;
            const people = c.instructors?.length ? ` · ${c.instructors.join(', ')}` : '';
            return (
              <li key={c.id}>
                <button
                  type="button"
                  className={`m09-regrow__item${selected ? ' is-selected' : ''}`}
                  style={tone(c)}
                  aria-pressed={selected}
                  title={`${c.code} ${c.name} · ${c.credits} credit hours${people}`}
                  onClick={() => onSelect(c.id)}
                >
                  <span className="m09-regrow__bar" aria-hidden="true" />
                  <span className="m09-regrow__code">{c.code}</span>
                  <span className="m09-regrow__name">{c.name}</span>
                  <span className="m09-regrow__hours">{c.credits} h</span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

export function RegisteredCoursesCard({ courses, selectedId, onSelect, note }) {
  const total = courses.reduce((sum, c) => sum + (c.credits || 0), 0);
  return (
    <Card className="m09-panel m09-courses-card">
      <div className="m09-panel__head">
        <h2 className="m09-panel__title">Registered courses</h2>
        <span className="m09-total">
          Total <strong className="m09-total__value">{total}</strong> credit hours
        </span>
      </div>
      {note && <p className="m09-panel__note">{note}</p>}
      {courses.length === 0 ? (
        <EmptyState icon="book" title="No registered courses" description="You are not registered for any course this term yet." />
      ) : (
        <ul className="m09-courses">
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
              <li key={c.id}>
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
    </Card>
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
