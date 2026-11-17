import { formatGpa } from '../recordLabels';

/**
 * MODULE 10: a small GPA-per-term line chart (inline SVG, no chart library), oldest term on the left.
 * points: [{ label, gpa }]   (regular Winter / Spring / Summer sections only; makeups are left out)
 * The GUC scale is reversed (0.7 best, 5.0 worst), so the best GPA is at the TOP. The dashed line is probation (3.70).
 */

const WIDTH = 320;
const HEIGHT = 140;
const PAD = { top: 12, right: 12, bottom: 26, left: 34 };
const BEST = 0.7;
const WORST = 5.0;
const PROBATION = 3.7;
const TICKS = [1, 2, 3, 4, 5];

export default function GpaChart({ points }) {
  if (points.length === 0) return <p className="ot-muted" style={{ margin: 0, fontSize: 13 }}>No graded terms yet.</p>;

  const innerW = WIDTH - PAD.left - PAD.right;
  const innerH = HEIGHT - PAD.top - PAD.bottom;
  const x = (i) => PAD.left + (points.length === 1 ? innerW / 2 : (i * innerW) / (points.length - 1));
  const y = (gpa) => PAD.top + ((gpa - BEST) / (WORST - BEST)) * innerH; // best at the top
  const path = points.map((p, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(p.gpa).toFixed(1)}`).join(' ');
  const summary = points.map((p) => `${p.label}: ${formatGpa(p.gpa)}`).join(', ');

  return (
    <svg className="m10-rec-chart" viewBox={`0 0 ${WIDTH} ${HEIGHT}`} role="img" aria-label={`GPA per term. ${summary}`}>
      {TICKS.map((t) => (
        <g key={t}>
          <line x1={PAD.left} x2={WIDTH - PAD.right} y1={y(t)} y2={y(t)} className="m10-rec-chart__grid" />
          <text x={PAD.left - 6} y={y(t) + 3} className="m10-rec-chart__axis" textAnchor="end">
            {t.toFixed(1)}
          </text>
        </g>
      ))}
      <line x1={PAD.left} x2={WIDTH - PAD.right} y1={y(PROBATION)} y2={y(PROBATION)} className="m10-rec-chart__probation" />
      <text x={WIDTH - PAD.right} y={y(PROBATION) - 3} className="m10-rec-chart__probation-label" textAnchor="end">
        Probation 3.70
      </text>
      <path d={path} className="m10-rec-chart__line" />
      {points.map((p, i) => (
        <g key={p.label}>
          <circle cx={x(i)} cy={y(p.gpa)} r={3.5} className="m10-rec-chart__dot">
            <title>{`${p.label}: GPA ${formatGpa(p.gpa)}`}</title>
          </circle>
          <text x={x(i)} y={HEIGHT - 8} className="m10-rec-chart__axis" textAnchor="middle">
            {p.short}
          </text>
        </g>
      ))}
    </svg>
  );
}
