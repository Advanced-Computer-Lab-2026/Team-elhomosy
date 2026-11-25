import { useState } from 'react';
import { Modal } from '../../../components/ui';
import GpaChart from './GpaChart';
import GpaSparkline from './GpaSparkline';
import { REGULAR_SECTION_KEYS } from '../useStudentRecord';
import { PROBATION_GPA, STANDING_LABELS, formatGpa } from '../recordLabels';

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
 * MODULE 10 (req 54): the cumulative GPA and standing, shown in the page header's top right.
 * The GUC scale note sits in the tooltip of the standing.
 */
export function GpaHeadline({ gpa, standing }) {
  return (
    <div className="m10-x-headline">
      <span className="m10-x-headline__label">Cumulative GPA</span>
      <span className="m10-x-headline__value">{formatGpa(gpa)}</span>
      {standing && (
        <span
          className={`m10-x-headline__standing is-${standing === 'probation' ? 'warning' : 'success'}`}
          title={`GUC scale: 0.7 is best, probation from ${PROBATION_GPA.toFixed(2)}.`}
        >
          {standing === 'probation' ? 'On probation' : STANDING_LABELS[standing] ?? standing}
        </span>
      )}
    </div>
  );
}

/**
 * MODULE 10 (req 54): the right column of the Academic history page: GPA per term as a small line (the full chart
 * opens from "See all terms"), then the student's record (completed hours, semester, major, advisor).
 *   student   history.student · sections / current: from useStudentRecord
 */
export default function RecordAside({ student, sections, current }) {
  const [chartOpen, setChartOpen] = useState(false);
  const points = gpaPoints(sections);
  const cur = current ? { label: current.label, short: shortLabel(current.label) } : null;
  const first = points[0];
  const last = points.at(-1);
  const major = student.major === 'UNDECLARED' ? 'Undeclared' : student.major ?? '—';
  const facts = [
    ['Completed hours', student.completedHours ?? '—'],
    ['Semester', student.currentSemester ?? '—'],
    ['Major', major],
    ['Advisor', student.advisor?.fullName ?? 'Not assigned yet'],
  ];
  const tone = (g) => (g >= PROBATION_GPA ? 'm10-x-warn' : '');

  return (
    <aside className="m10-x-side" aria-label="Your record">
      <section className="m10-x-gpa">
        <div className="m10-x-gpa__head">
          <span>GPA per term</span>
          {points.length > 0 && (
            <button type="button" className="m10-x-link" onClick={() => setChartOpen(true)}>
              See all terms
            </button>
          )}
        </div>
        <GpaSparkline points={points} current={cur} />
        {points.length > 0 && (
          <div className="m10-x-gpa__ends">
            <span>
              {first.short} <b className={tone(first.gpa)}>{formatGpa(first.gpa)}</b>
            </span>
            {points.length > 1 && (
              <span>
                {last.short} <b className={tone(last.gpa)}>{formatGpa(last.gpa)}</b>
              </span>
            )}
            {cur && <span>{cur.short} in progress</span>}
          </div>
        )}
      </section>

      <section className="m10-x-record">
        <h2>Your record</h2>
        <dl>
          {facts.map(([k, v]) => (
            <div key={k}>
              <dt>{k}</dt>
              <dd>{v}</dd>
            </div>
          ))}
        </dl>
      </section>

      <Modal open={chartOpen} onClose={() => setChartOpen(false)} title="GPA per term" description="0.7 is the best GPA, so higher on the chart is better." width={640}>
        <GpaChart points={points} current={cur} />
      </Modal>
    </aside>
  );
}
