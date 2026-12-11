import { Tooltip } from '../../../components/ui';
import GpaSparkline from './GpaSparkline';
import { REGULAR_SECTION_KEYS } from '../useStudentRecord';
import { PROBATION_GPA, STANDING_LABELS, formatGpa } from '../recordLabels';
import { assistTarget } from '../../../assistant/driver/assistId';

/** "Winter 2024/2025" -> "Win 24/25" */
export const shortLabel = (label) => {
  const year = /(\d{4})\/(\d{4})/.exec(label);
  return year ? `${label.slice(0, 3)} ${year[1].slice(2)}/${year[2].slice(2)}` : label.slice(0, 8);
};

/** The regular terms with a GPA, oldest first (the points of both charts). */
export const gpaPoints = (sections) =>
  sections
    .filter((s) => REGULAR_SECTION_KEYS.includes(s.key) && s.gpa != null)
    .slice()
    .reverse()
    .map((s) => ({ label: s.label, gpa: s.gpa, short: shortLabel(s.label) }));

/**
 * Where GpaSparkline puts point i of `slots`, as a % of its width (its viewBox is 300 wide with an 8px side padding),
 * so the term labels under the line sit under their points.
 */
const SPARK_W = 300;
const SPARK_PAD = 8;
const pointLeft = (i, slots) => ((slots === 1 ? SPARK_W / 2 : SPARK_PAD + (i * (SPARK_W - SPARK_PAD * 2)) / (slots - 1)) / SPARK_W) * 100;

/**
 * Which term labels fit under the line without touching. Each label is three short lines ("Win" / "24/25" / "2.94",
 * or "in progress" for the running term); its width is estimated from its longest line (about 6.2px a character at
 * 10.5px, bold digits included) and placed at the chart's NARROWEST width (340px, the CSS min-width), so it never
 * overlaps at any wider size. The first and the last label are always shown; a middle one is shown only if it keeps
 * a 6px gap to the previous shown label and to the last one. Returns a Set of the indexes to show.
 */
const MIN_CHART_PX = 340;
const CHAR_PX = 6.2;
const GAP_PX = 6;
function visibleLabels(lines) {
  const n = lines.length;
  if (n <= 1) return new Set(n ? [0] : []);
  const box = (i) => {
    const w = Math.max(...lines[i].map((s) => s.length)) * CHAR_PX;
    const x = (pointLeft(i, n) / 100) * MIN_CHART_PX;
    if (i === 0) return [x, x + w]; // left-aligned at the first point
    if (i === n - 1) return [x - w, x]; // right-aligned at the last point
    return [x - w / 2, x + w / 2];
  };
  const last = box(n - 1);
  const shown = new Set([0]);
  let edge = box(0)[1];
  for (let i = 1; i < n - 1; i += 1) {
    const [l, r] = box(i);
    if (l >= edge + GAP_PX && r + GAP_PX <= last[0]) {
      shown.add(i);
      edge = r;
    }
  }
  shown.add(n - 1);
  return shown;
}

/**
 * MODULE 10 (req 54): the summary strip at the top of the student's own Academic history card.
 *   Left   the record as small label / value pairs in one row: Cumulative GPA · Standing (green for good standing,
 *          amber on probation; the GUC scale note in its tooltip) · Completed hours · Semester · Major · Advisor.
 *   Right  GPA per term: "GPA per term ↑ better · - - probation 3.70", the line (GpaSparkline: dots, dashed probation
 *          line, dotted in-progress end), and under each point its term and GPA ("Win 24/25" / "2.94"; the latest
 *          graded term in bold, a GPA in the probation range in the probation line's amber, the running term
 *          "in progress"). Labels that would touch are left out (first and last always shown).
 *   student   history.student · standing: the student's academic standing (none: no Standing pair)
 *   sections / current: from useStudentRecord
 */
export default function RecordStrip({ student, standing, sections, current }) {
  const points = gpaPoints(sections);
  const cur = current ? { label: current.label, short: shortLabel(current.label) } : null;
  const terms = [...points.map((p) => ({ ...p, value: formatGpa(p.gpa) })), ...(cur ? [{ ...cur, value: 'in progress' }] : [])];
  const shown = visibleLabels(terms.map((t) => [...t.short.split(' '), t.value]));
  const latest = points.length - 1; // the latest graded term (points are oldest first)
  // probation: the standing says so, or the GPA is in the probation range (GUC: 3.70 or above). The GPA and the
  // standing are then red.
  const probation = standing === 'probation' || (student.gpa != null && student.gpa >= PROBATION_GPA);
  const facts = [
    ['Cumulative GPA', <span className={probation ? 'm10-x-strip__gpa-big is-probation' : 'm10-x-strip__gpa-big'} {...assistTarget('history.gpa')}>{formatGpa(student.gpa)}</span>],
    ...(standing
      ? [
          [
            'Standing',
            <Tooltip placement="bottom" align="start" text={`GUC scale: 0.7 is best, probation from ${PROBATION_GPA.toFixed(2)}.`}>
              <span className={`m10-x-strip__standing is-${probation ? 'danger' : 'success'}`} tabIndex={0}>
                {probation ? 'On probation' : STANDING_LABELS[standing] ?? standing}
              </span>
            </Tooltip>,
          ],
        ]
      : []),
    ['Completed hours', student.completedHours ?? '—'],
    ['Semester', student.currentSemester ?? '—'],
    ['Major', student.major === 'UNDECLARED' ? 'Undeclared' : student.major ?? '—'],
    ['Advisor', student.advisor?.fullName ?? 'Not assigned yet'],
  ];

  return (
    <section className="m10-x-strip" aria-label="Your record">
      <dl className="m10-x-strip__facts">
        {facts.map(([k, v]) => (
          <div key={k} className="m10-x-strip__fact">
            <dt>{k}</dt>
            <dd>{v}</dd>
          </div>
        ))}
      </dl>

      {/* The probation text is in the title line, not on the chart, so it never covers the line or the dots (the
          sparkline's own text is hidden on this page, academic-record.css). */}
      <div className="m10-x-strip__chart">
        <div className="m10-x-strip__charthead">
          <span>GPA per term</span>
          <Tooltip placement="bottom" align="start" text="On the GUC scale 0.7 is the best GPA, so higher on the line is better.">
            <span className="m10-x-strip__better" tabIndex={0}>
              ↑ better
            </span>
          </Tooltip>
          <span className="m10-x-strip__prob">
            <span className="m10-x-strip__swatch m10-x-warn" aria-hidden="true" />
            probation {PROBATION_GPA.toFixed(2)}
          </span>
        </div>
        <div className="m10-x-strip__plot">
          <GpaSparkline points={points} current={cur} height={32} />
          {/* hover or focus a point (or the space around it) to read its term and GPA */}
          <ol className="m10-x-strip__hits">
            {terms.map((t, i) => (
              <li key={t.label} style={{ left: `${pointLeft(i, terms.length)}%` }}>
                <Tooltip
                  placement="bottom"
                  align={i === 0 ? 'start' : i === terms.length - 1 ? 'end' : 'center'}
                  text={i >= points.length ? `${t.label} · in progress` : `${t.label} · GPA ${t.value}${t.gpa >= PROBATION_GPA ? ' · probation range' : ''}`}
                >
                  <button type="button" className="m10-x-strip__hit" aria-label={`${t.label}: ${i >= points.length ? 'in progress' : `GPA ${t.value}`}`} />
                </Tooltip>
              </li>
            ))}
          </ol>
        </div>
        {terms.length > 0 && points.length > 0 && (
          <ol className="m10-x-strip__terms" aria-hidden="true">
            {terms.map((t, i) => {
              if (!shown.has(i)) return null;
              const [season, year] = t.short.split(' ');
              const isNow = i >= points.length;
              // the end labels line up with the chart's edges instead of overflowing it (one term: centred)
              const edge = terms.length === 1 ? '' : i === 0 ? ' is-first' : i === terms.length - 1 ? ' is-last' : '';
              const valueClass = isNow
                ? 'm10-x-strip__gpa is-now'
                : `m10-x-strip__gpa${i === latest ? ' is-latest' : ''}${t.gpa >= PROBATION_GPA ? ' m10-x-warn' : ''}`;
              return (
                <li key={t.label} className={`m10-x-strip__term${edge}`} style={{ left: `${pointLeft(i, terms.length)}%` }}>
                  {season}
                  <br />
                  {year}
                  <br />
                  <span className={valueClass}>{t.value}</span>
                </li>
              );
            })}
          </ol>
        )}
      </div>
    </section>
  );
}
