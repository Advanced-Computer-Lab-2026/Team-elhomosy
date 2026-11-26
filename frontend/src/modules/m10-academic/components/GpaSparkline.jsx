import { PROBATION_GPA, formatGpa } from '../recordLabels';

/**
 * MODULE 10 (req 54): GPA per term as a small line, for the side of the Academic history page.
 * The GUC scale is reversed (0.7 best), so a better GPA sits HIGHER. The scale is zoomed to the student's own range,
 * and a dashed amber line marks probation (3.70) when it falls inside it. The in-progress term is a dotted end.
 *   points   [{ label, short, gpa }] oldest first     current  { label, short } | null
 */
const W = 300;
const DEFAULT_H = 70;
const PAD = { x: 8, top: 10, bottom: 10 };

/** height (optional, default 70): the viewBox height, so a page can draw a flatter line at the same width. */
export default function GpaSparkline({ points, current = null, height = DEFAULT_H }) {
  const H = height;
  if (points.length === 0) return <p className="m10-x-muted">No graded terms yet.</p>;

  const gpas = points.map((p) => p.gpa);
  const lo = Math.min(...gpas, PROBATION_GPA) - 0.3; // best end of the range
  const hi = Math.max(...gpas, PROBATION_GPA) + 0.3;
  const slots = points.length + (current ? 1 : 0);
  const innerW = W - PAD.x * 2;
  const innerH = H - PAD.top - PAD.bottom;
  const x = (i) => PAD.x + (slots === 1 ? innerW / 2 : (i * innerW) / (slots - 1));
  const y = (g) => PAD.top + ((g - lo) / (hi - lo)) * innerH;
  const d = points.map((p, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)} ${y(p.gpa).toFixed(1)}`).join(' ');
  const last = points.length - 1;
  const probY = y(PROBATION_GPA);
  const summary = [...points.map((p) => `${p.label} ${formatGpa(p.gpa)}`), ...(current ? [`${current.label} in progress`] : [])].join(', ');

  return (
    <svg className="m10-x-spark" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`GPA per term, better is higher, probation from ${PROBATION_GPA.toFixed(2)}: ${summary}`}>
      <line x1={PAD.x} x2={W - PAD.x} y1={probY} y2={probY} className="m10-x-spark__prob" />
      <text x={W - PAD.x} y={probY - 5} textAnchor="end" className="m10-x-spark__probtext">
        probation {PROBATION_GPA.toFixed(2)}
      </text>
      {points.length > 1 && <path d={d} className="m10-x-spark__line" />}
      {current && <line x1={x(last)} y1={y(gpas[last])} x2={x(points.length)} y2={y(gpas[last])} className="m10-x-spark__pending" />}
      {points.map((p, i) => (
        <circle key={p.label} cx={x(i)} cy={y(p.gpa)} r={i === 0 || i === last ? 3.5 : 2.2} className={i === last ? 'm10-x-spark__dot is-last' : 'm10-x-spark__dot'}>
          <title>{`${p.label}: GPA ${formatGpa(p.gpa)}`}</title>
        </circle>
      ))}
      {current && (
        <circle cx={x(points.length)} cy={y(gpas[last])} r={3.5} className="m10-x-spark__now">
          <title>{`${current.label}: in progress`}</title>
        </circle>
      )}
    </svg>
  );
}
