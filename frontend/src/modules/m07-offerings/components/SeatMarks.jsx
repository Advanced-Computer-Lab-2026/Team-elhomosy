import './seat-outlook.css';

const SHORT_NAME = { lecture: 'Lec', tutorial: 'Tut', lab: 'Lab' };

/**
 * MODULE 7, Demand Forecast: ONE gauge for all group types.
 *   the bar      = 0 up to the students expected (the needle at its end)
 *   a mark       = where the seats of one type end (Lec / Tut / Lab): left of the needle means too few seats, right of it enough
 *   the text     = one short line per type with the exact words, so the bar itself stays clean
 *
 *   <SeatMarks expected={45} items={[{ type: 'lecture', label: 'Lecture', seats: 300, status: 'enough' }, ...]} />
 */
export default function SeatMarks({ expected, items }) {
  const scale = Math.max(expected * 1.35, 1);
  const place = (n) => Math.min(100, Math.max(0, (n / scale) * 100));
  const covered = Math.min(expected, ...items.map((i) => i.seats)); // seats every type already has; the rest of the bar is still missing in at least one type
  const text = items.map((i) => `${i.label} ${i.seats} seats, ${i.seats >= expected ? 'enough' : `${expected - i.seats} more needed`}`).join('; ');
  return (
    <div className="m07-marks" role="img" aria-label={`${expected} students expected. ${text}`}>
      <div className="m07-marks__stage">
        <div className="m07-marks__area">
        {items.map((i) => (
          <span key={i.type} className={`m07-marks__mark is-${i.status}`} style={{ left: `${place(i.seats)}%` }}>
            <b>{SHORT_NAME[i.type]}</b>
          </span>
        ))}
        <div className="m07-marks__track">
          <i className="m07-marks__fill is-ok" style={{ width: `${place(covered)}%` }} />
          <i className="m07-marks__fill is-missing" style={{ left: `${place(covered)}%`, width: `${place(expected) - place(covered)}%` }} />
        </div>
        <span className="m07-marks__needle" style={{ left: `${place(expected)}%` }}>
          <em>{expected}</em>
        </span>
        </div>
      </div>
      <div className="m07-marks__legend" aria-hidden="true">
        {items.map((i) => (
          <span key={i.type} className={`is-${i.status}`}>
            <i className="m07-marks__dot" />
            {`${i.label} ${i.seats}`}
            <small>{i.seats >= expected ? 'enough' : `${expected - i.seats} more needed`}</small>
          </span>
        ))}
      </div>
    </div>
  );
}
