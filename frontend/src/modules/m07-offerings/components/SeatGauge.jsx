import { useEffect, useState } from 'react';
import './seat-outlook.css';

/**
 * MODULE 7, Demand Forecast: the SEAT GAUGE. One bar that answers "are there enough seats?" at a glance:
 *   the bar        = the seats of one group type (the dark part = seats already taken)
 *   the red zone   = the seats still missing (drawn past the end of the bar)
 *   the needle     = how many students are expected
 *   the pale band  = the range the forecast is sure about (low to high)
 * It animates in when it appears and whenever the numbers change, so the "Add groups" preview closes the gap in front of you.
 *
 *   <SeatGauge seats={25} taken={0} expected={41} low={33} high={52} status="short" />
 * Everything also appears as text under the bar and in the aria-label: colour is never the only signal.
 */
export default function SeatGauge({ seats, taken = 0, expected, low = expected, high = expected, status = 'enough', label, compact = false }) {
  const [ready, setReady] = useState(false);
  useEffect(() => {
    const id = requestAnimationFrame(() => setReady(true)); // start empty, then grow to the real values
    return () => cancelAnimationFrame(id);
  }, []);

  const scale = Math.max(seats, high, expected, taken, 1) * 1.06;
  const pct = (n) => `${ready ? Math.min(100, (Math.max(0, n) / scale) * 100) : 0}%`;
  const missing = Math.max(0, expected - seats);
  const text = `${label ? `${label}: ` : ''}${seats} seats, ${expected} students expected (between ${low} and ${high})${missing ? `, ${missing} seats short` : ''}`;

  return (
    <div className={`m07-gauge is-${status}${compact ? ' is-compact' : ''}`} role="img" aria-label={text}>
      <div className="m07-gauge__track">
        <span className="m07-gauge__range" style={{ left: pct(low), width: pct(Math.max(0, high - low)) }} />
        <span className="m07-gauge__seats" style={{ width: pct(seats) }}>
          {taken > 0 && <span className="m07-gauge__taken" style={{ width: `${Math.min(100, (taken / Math.max(seats, 1)) * 100)}%` }} />}
        </span>
        {missing > 0 && <span className="m07-gauge__missing" style={{ left: pct(seats), width: pct(missing) }} />}
        <span className="m07-gauge__needle" style={{ left: pct(expected) }}>
          <b>{expected}</b>
        </span>
      </div>
      {!compact && (
        <div className="m07-gauge__legend" aria-hidden="true">
          <span>
            <i className="m07-gauge__key is-seats" />
            {seats} seats{taken > 0 ? ` · ${taken} taken` : ''}
          </span>
          <span>
            <i className="m07-gauge__key is-needle" />
            {expected} expected
            {high > low ? ` (${low}–${high})` : ''}
          </span>
          {missing > 0 && (
            <span className="m07-gauge__legend-missing">
              <i className="m07-gauge__key is-missing" />
              {missing} short
            </span>
          )}
        </div>
      )}
    </div>
  );
}
