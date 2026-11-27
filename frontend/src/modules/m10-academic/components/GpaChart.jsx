import { GPA_BEST, GPA_WORST, PROBATION_GPA, formatGpa } from '../recordLabels';

/**
 * MODULE 10 (req 54): GPA per term as a small line chart (inline SVG, no chart library), oldest term on the left.
 *   points   [{ label, short, gpa }]   regular Winter / Spring / Summer sections only (makeups are left out)
 *   current  { label, short } | null   the in-progress term: a dotted "In progress" point after the last one
 * The GUC scale is reversed (0.7 best, 5.0 worst), so the best GPA is at the TOP ("higher is better"). The probation
 * zone (3.70 and worse) is shaded below a dashed line. Every point is labelled with its GPA.
 */

const WIDTH = 560;
const HEIGHT = 240;
const PAD = { top: 26, right: 34, bottom: 42, left: 34 };
const TICKS = [1, 2, 3, 4, 5];

/** "Win 24/25" on two lines: the season, then the year. */
function AxisLabel({ x, text }) {
  const [season, year] = text.split(' ');
  return (
    <text x={x} y={HEIGHT - 22} className="m10-hist-chart__axis" textAnchor="middle">
      <tspan x={x}>{season}</tspan>
      <tspan x={x} dy={13}>
        {year}
      </tspan>
    </text>
  );
}

export default function GpaChart({ points, current = null }) {
  if (points.length === 0 && !current) return <p className="ot-muted m10-hist-chart__empty">No graded terms yet.</p>;

  const slots = points.length + (current ? 1 : 0);
  const innerW = WIDTH - PAD.left - PAD.right;
  const innerH = HEIGHT - PAD.top - PAD.bottom;
  const x = (i) => PAD.left + (slots === 1 ? innerW / 2 : (i * innerW) / (slots - 1));
  const y = (gpa) => PAD.top + ((Math.min(Math.max(gpa, GPA_BEST), GPA_WORST) - GPA_BEST) / (GPA_WORST - GPA_BEST)) * innerH; // best at the top
  const path = points.map((p, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(p.gpa).toFixed(1)}`).join(' ');
  const last = points.at(-1);
  // The in-progress term has no GPA yet: it sits at the last term's height, joined by a dashed segment.
  const currentY = last ? y(last.gpa) : y(PROBATION_GPA);
  const summary = [...points.map((p) => `${p.label}: ${formatGpa(p.gpa)}`), ...(current ? [`${current.label}: in progress`] : [])].join(', ');
  const probY = y(PROBATION_GPA);

  return (
    <svg className="m10-hist-chart" viewBox={`0 0 ${WIDTH} ${HEIGHT}`} role="img" aria-label={`GPA per term, best at the top. ${summary}`}>
      {/* probation zone: 3.70 down to 5.0 */}
      <rect x={PAD.left} y={probY} width={innerW} height={y(GPA_WORST) - probY} className="m10-hist-chart__zone" />
      {TICKS.map((t) => (
        <g key={t}>
          <line x1={PAD.left} x2={WIDTH - PAD.right} y1={y(t)} y2={y(t)} className="m10-hist-chart__grid" />
          <text x={PAD.left - 8} y={y(t) + 3} className="m10-hist-chart__axis" textAnchor="end">
            {t.toFixed(1)}
          </text>
        </g>
      ))}
      <line x1={PAD.left} x2={WIDTH - PAD.right} y1={probY} y2={probY} className="m10-hist-chart__probation" />
      <text x={PAD.left + 6} y={y(GPA_WORST) - 6} className="m10-hist-chart__probation-label" textAnchor="start">
        Probation zone ({PROBATION_GPA.toFixed(2)} and above)
      </text>

      {points.length > 1 && <path d={path} className="m10-hist-chart__line" />}
      {current && last && (
        <line x1={x(points.length - 1)} y1={currentY} x2={x(points.length)} y2={currentY} className="m10-hist-chart__pending-line" />
      )}

      {points.map((p, i) => (
        <g key={p.label}>
          <circle cx={x(i)} cy={y(p.gpa)} r={4.5} className="m10-hist-chart__dot">
            <title>{`${p.label}: GPA ${formatGpa(p.gpa)}`}</title>
          </circle>
          <text x={x(i)} y={y(p.gpa) - 10} className="m10-hist-chart__value" textAnchor="middle">
            {formatGpa(p.gpa)}
          </text>
          <AxisLabel x={x(i)} text={p.short} />
        </g>
      ))}

      {current && (
        <g>
          <circle cx={x(points.length)} cy={currentY} r={5} className="m10-hist-chart__pending">
            <title>{`${current.label}: in progress`}</title>
          </circle>
          <text x={x(points.length)} y={currentY - 12} className="m10-hist-chart__pending-label" textAnchor={slots > 1 ? 'end' : 'middle'} dx={slots > 1 ? 8 : 0}>
            In progress
          </text>
          <AxisLabel x={x(points.length)} text={current.short} />
        </g>
      )}
    </svg>
  );
}
