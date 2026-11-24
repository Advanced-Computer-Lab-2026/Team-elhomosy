import { useLayoutEffect, useRef, useState } from 'react';
import { formatDay } from '../termUtils.js';

/**
 * One term's timeline, drawn inside the selected-term card (no card or title of its own).
 *   - the track runs from term start (0%) to term end (100%); the part already passed is filled in primary,
 *     with a "TODAY" marker while the term is running
 *   - markers: Term starts, Teaching starts, the deadlines (warning colour), Teaching ends, Term ends
 *   - markers on the same day are merged ("Advising + swap deadlines")
 *   - labels NEVER overlap: each label is measured and goes on the first row where it fits (a second row, a third
 *     if needed); labels at the ends are aligned to the edge so they never stick out
 */
const DAY = 24 * 60 * 60 * 1000;
const GAP = 12; // px between two labels on the same row
const ROW = 40; // px per label row (name + date)

const pct = (date, start, end) => Math.min(100, Math.max(0, ((new Date(date) - start) / (end - start)) * 100));
const dayKey = (date) => new Date(date).toISOString().slice(0, 10);

/** Same-day markers become one: two deadlines read "Advising + swap deadlines", other pairs join with " · ". */
function mergeSameDay(marks) {
  const byDay = new Map();
  marks.forEach((m) => {
    const key = dayKey(m.date);
    byDay.set(key, [...(byDay.get(key) ?? []), m]);
  });
  return [...byDay.values()].map((group) => {
    if (group.length === 1) return group[0];
    const deadlines = group.filter((m) => m.deadline);
    const others = group.filter((m) => !m.deadline);
    const parts = others.map((m) => m.label);
    if (deadlines.length > 1) parts.push(`${deadlines.map((m) => m.short).join(' + ')} deadlines`.replace(/^./, (c) => c.toUpperCase()));
    else if (deadlines.length === 1) parts.push(deadlines[0].label);
    return { label: parts.join(' · '), date: group[0].date, deadline: deadlines.length > 0 };
  });
}

export default function TermTimeline({ term }) {
  const wrapRef = useRef(null);
  const labelRefs = useRef([]);
  const [layout, setLayout] = useState({ rows: [], lanes: 1, ready: false });

  const start = term ? new Date(term.termStart) : null;
  const end = term ? new Date(term.termEnd) : null;

  const marks = term
    ? mergeSameDay(
        [
          { label: 'Term starts', date: term.termStart },
          { label: 'Teaching starts', date: term.teachingStart },
          term.advisingDeadline && { label: 'Advising deadline', short: 'advising', date: term.advisingDeadline, deadline: true },
          term.swapDeadline && { label: 'Swap deadline', short: 'swap', date: term.swapDeadline, deadline: true },
          { label: 'Teaching ends', date: term.teachingEnd },
          { label: 'Term ends', date: term.termEnd },
        ].filter(Boolean)
      )
        .map((m) => ({ ...m, at: pct(m.date, start, end) }))
        .sort((a, b) => a.at - b.at)
    : [];
  const signature = marks.map((m) => `${m.label}@${m.at}`).join('|');

  // Measure every label, then place it on the first row where it doesn't touch the label before it.
  useLayoutEffect(() => {
    const wrap = wrapRef.current;
    if (!wrap) return undefined;
    const place = () => {
      const width = wrap.clientWidth;
      const lastRight = [];
      const rows = marks.map((m, i) => {
        const w = labelRefs.current[i]?.offsetWidth ?? 0;
        const x = (m.at / 100) * width;
        const left = Math.min(Math.max(0, x - w / 2), Math.max(0, width - w));
        let lane = lastRight.findIndex((r) => left >= r + GAP);
        if (lane === -1) lane = lastRight.length;
        lastRight[lane] = left + w;
        return { left, lane };
      });
      setLayout({ rows, lanes: Math.max(1, lastRight.length), ready: true });
    };
    place();
    if (typeof ResizeObserver === 'undefined') return undefined;
    const observer = new ResizeObserver(place);
    observer.observe(wrap);
    return () => observer.disconnect();
  }, [signature]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!term) return null;

  const now = new Date();
  const passedAt = now < start ? 0 : now.getTime() > end.getTime() + DAY ? 100 : pct(now, start, end);
  const showToday = passedAt > 0 && passedAt < 100;
  const description = marks.map((m) => `${m.label} ${formatDay(m.date)}`).join(', ');

  return (
    <div className="m06-tl" role="img" aria-label={`Timeline for ${term.name}: ${description}`}>
      <div className="m06-tl__today-row">
        {showToday && (
          <span className="m06-tl__today" style={{ left: `${passedAt}%` }}>
            TODAY
          </span>
        )}
      </div>
      <div className="m06-tl__track">
        <span className="m06-tl__passed" style={{ width: `${passedAt}%` }} />
        {showToday && <span className="m06-tl__today-line" style={{ left: `${passedAt}%` }} />}
        {marks.map((m) => (
          <span
            key={`dot-${m.label}`}
            className={`m06-tl__dot${m.deadline ? ' is-deadline' : ''}${m.at <= passedAt ? ' is-passed' : ''}`}
            style={{ left: `${m.at}%` }}
          />
        ))}
      </div>
      <div ref={wrapRef} className="m06-tl__labels" style={{ height: layout.lanes * ROW }}>
        {marks.map((m, i) => {
          const pos = layout.rows[i];
          return (
            <span
              key={`label-${m.label}`}
              ref={(el) => {
                labelRefs.current[i] = el;
              }}
              className={`m06-tl__label${m.deadline ? ' is-deadline' : ''}`}
              style={{ left: pos ? pos.left : 0, top: pos ? pos.lane * ROW : 0, visibility: layout.ready ? 'visible' : 'hidden' }}
            >
              <span className="m06-tl__name">{m.label}</span>
              <span className="m06-tl__date">{formatDay(m.date)}</span>
            </span>
          );
        })}
      </div>
    </div>
  );
}
