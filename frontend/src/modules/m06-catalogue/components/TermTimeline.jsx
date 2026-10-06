import { formatDay } from '../termUtils.js';

/**
 * Full-width timeline for one term (wireframe: "Winter 2026 timeline").
 * Dots are placed by date between term start (0%) and term end (100%);
 * the teaching period is shaded and a "Today" marker shows when it falls inside the term.
 * Uses only design tokens (no hex colours) and inline layout, so it needs no new CSS file.
 */
const pct = (date, start, end) => {
  const value = ((new Date(date) - start) / (end - start)) * 100;
  return Math.min(100, Math.max(0, value));
};

export default function TermTimeline({ term }) {
  if (!term) return null;

  const start = new Date(term.termStart);
  const end = new Date(term.termEnd);

  const marks = [
    { label: 'Term start', date: term.termStart },
    { label: 'Teaching start', date: term.teachingStart },
    { label: 'Advising deadline', date: term.advisingDeadline },
    { label: 'Swap deadline', date: term.swapDeadline },
    { label: 'Teaching end', date: term.teachingEnd },
    { label: 'Term end', date: term.termEnd },
  ]
    .map((m) => ({ ...m, at: pct(m.date, start, end) }))
    .sort((a, b) => a.at - b.at);

  // Labels that sit close to the previous one drop to a second row so they never overlap.
  let lastAt = -100;
  let lastLevel = 1;
  const placed = marks.map((m) => {
    const level = m.at - lastAt < 14 ? 1 - lastLevel : 0;
    lastAt = m.at;
    lastLevel = level;
    return { ...m, level };
  });

  const now = new Date();
  const todayInside = now >= start && now <= end;
  const todayAt = todayInside ? pct(now, start, end) : null;
  const teachFrom = pct(term.teachingStart, start, end);
  const teachTo = pct(term.teachingEnd, start, end);

  const track = {
    position: 'absolute',
    top: 11,
    height: 6,
    borderRadius: 3,
  };

  return (
    <div
      role="img"
      aria-label={`Timeline for ${term.name}`}
      style={{ position: 'relative', height: 110, margin: '0 var(--space-6)' }}
    >
      {/* full track */}
      <div
        style={{
          ...track,
          left: 0,
          right: 0,
          background: 'color-mix(in srgb, var(--primary) 12%, transparent)',
        }}
      />
      {/* teaching period */}
      <div
        style={{
          ...track,
          left: `${teachFrom}%`,
          width: `${teachTo - teachFrom}%`,
          background: 'color-mix(in srgb, var(--primary) 40%, transparent)',
        }}
      />

      {todayAt !== null && (
        <div style={{ position: 'absolute', left: `${todayAt}%`, top: -14, transform: 'translateX(-50%)' }}>
          <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--primary)', textAlign: 'center' }}>TODAY</div>
          <div
            style={{
              width: 2,
              height: 30,
              margin: '0 auto',
              background: 'var(--primary)',
            }}
          />
        </div>
      )}

      {placed.map((m) => (
        <div
          key={m.label}
          style={{
            position: 'absolute',
            left: `${m.at}%`,
            top: 0,
            transform: 'translateX(-50%)',
            textAlign: 'center',
            whiteSpace: 'nowrap',
          }}
        >
          <div
            style={{
              width: 16,
              height: 16,
              margin: '4px auto 0',
              borderRadius: '50%',
              border: '3px solid var(--primary)',
              background: 'var(--surface, white)',
            }}
          />
          <div style={{ marginTop: 10 + m.level * 38 }}>
            <div style={{ fontSize: 12, fontWeight: 600 }}>{m.label}</div>
            <div style={{ fontSize: 12, opacity: 0.7 }}>{formatDay(m.date)}</div>
          </div>
        </div>
      ))}
    </div>
  );
}
