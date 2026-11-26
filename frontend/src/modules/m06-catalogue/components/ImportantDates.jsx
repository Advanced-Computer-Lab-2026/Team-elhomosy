import { Icon } from '../../../components/ui';
import { dayMonthLong, dayNum, fullDate, monthShort, whenText } from '../termDates.js';

/**
 * Academic Terms: the "Important dates" sidebar beside the month calendar.
 *   Expanded (345px)  title, "Week X of Y of teaching." (only during teaching), then COMING UP (by date, the nearest
 *                     one tinted) and ALREADY PASSED (grey, a green check). Each row is ONE button: it shows that
 *                     date on the calendar.
 *   Rail (64px)       "«" with the number of upcoming dates, then a 52px tile per upcoming date, a divider, the
 *                     passed dates in grey. Every tile has the full name as a tooltip and works like a row.
 * props: model (termModel) · today · collapsed · canCollapse (false under 1100px) · onToggle() · onPick(event)
 */

/** » or « drawn with two chevrons */
function DoubleChevron({ dir }) {
  const name = dir === 'right' ? 'chevRight' : 'chevLeft';
  return (
    <span className="m06-dbl" aria-hidden="true">
      <Icon name={name} size={16} />
      <Icon name={name} size={16} />
    </span>
  );
}

const describe = (e, today) => `${e.name}, ${fullDate(e.t)}, ${whenText(e.t, today)}`;

function DateRow({ e, today, next, passed, onPick }) {
  const kind = passed ? 'passed' : e.kind;
  return (
    <li>
      <button
        type="button"
        className={`m06-drow is-${kind}${next ? ' is-next' : ''}`}
        aria-label={`${describe(e, today)}. Show on the calendar`}
        onClick={() => onPick(e)}
      >
        <span className="m06-drow__date" aria-hidden="true">
          <b>{dayNum(e.t)}</b>
          <span>{monthShort(e.t)}</span>
        </span>
        <span className="m06-drow__mark" aria-hidden="true">
          {passed && <Icon name="check" size={12} strokeWidth={3} />}
        </span>
        <span className="m06-drow__text" aria-hidden="true">
          <b>{e.name}</b>
          <span className="m06-drow__when">{whenText(e.t, today)}</span>
        </span>
        <span className="m06-drow__chev" aria-hidden="true">
          <Icon name="chevRight" size={16} />
        </span>
      </button>
    </li>
  );
}

function Tile({ e, today, passed, onPick }) {
  return (
    <li>
      <button
        type="button"
        className={`m06-tile is-${passed ? 'passed' : e.kind}`}
        title={`${e.name} · ${dayMonthLong(e.t)}`}
        aria-label={`${describe(e, today)}. Show on the calendar`}
        onClick={() => onPick(e)}
      >
        <b>{dayNum(e.t)}</b>
        <span>{monthShort(e.t)}</span>
      </button>
    </li>
  );
}

export default function ImportantDates({ model, today, collapsed, canCollapse, onToggle, onPick }) {
  const { upcoming, passed, currentWeek, teachingWeeks } = model;
  const rail = canCollapse && collapsed;

  if (rail) {
    return (
      <aside id="m06-dates" className="m06-dates is-rail" aria-label="Important dates">
        <button type="button" className="m06-dates__toggle" aria-expanded="false" aria-controls="m06-dates" aria-label="Show important dates" onClick={onToggle}>
          <DoubleChevron dir="left" />
        </button>
        {upcoming.length > 0 && (
          <ul className="m06-tiles" aria-label="Coming up">
            {upcoming.map((e) => (
              <Tile key={e.field} e={e} today={today} onPick={onPick} />
            ))}
          </ul>
        )}
        {upcoming.length > 0 && passed.length > 0 && <hr className="m06-tiles__rule" />}
        {passed.length > 0 && (
          <ul className="m06-tiles" aria-label="Already passed">
            {passed.map((e) => (
              <Tile key={e.field} e={e} today={today} passed onPick={onPick} />
            ))}
          </ul>
        )}
      </aside>
    );
  }

  return (
    <aside id="m06-dates" className="m06-dates" aria-labelledby="m06-dates-title">
      <div className="m06-dates__head">
        <div className="m06-dates__titles">
          <h2 id="m06-dates-title">Important dates</h2>
          <p>
            {currentWeek ? `Week ${currentWeek} of ${teachingWeeks} of teaching. ` : ''}
            Click a date to see it on the calendar.
          </p>
        </div>
        {canCollapse && (
          <button type="button" className="m06-dates__toggle" aria-expanded="true" aria-controls="m06-dates" aria-label="Collapse important dates" onClick={onToggle}>
            <DoubleChevron dir="right" />
          </button>
        )}
      </div>

      {upcoming.length > 0 && (
        <section className="m06-dates__sec" aria-labelledby="m06-dates-up">
          <h3 id="m06-dates-up" className="m06-dates__label">
            Coming up <span>{upcoming.length}</span>
          </h3>
          <ul className="m06-drows">
            {upcoming.map((e, i) => (
              <DateRow key={e.field} e={e} today={today} next={i === 0} onPick={onPick} />
            ))}
          </ul>
        </section>
      )}

      {passed.length > 0 && (
        <section className="m06-dates__sec is-passed" aria-labelledby="m06-dates-past">
          <h3 id="m06-dates-past" className="m06-dates__label">
            Already passed <span>{passed.length}</span>
          </h3>
          <ul className="m06-drows">
            {passed.map((e) => (
              <DateRow key={e.field} e={e} today={today} passed onPick={onPick} />
            ))}
          </ul>
        </section>
      )}

      {upcoming.length === 0 && passed.length === 0 && <p className="m06-dates__none">No dates set for this term yet. Add them with Edit dates.</p>}
    </aside>
  );
}
