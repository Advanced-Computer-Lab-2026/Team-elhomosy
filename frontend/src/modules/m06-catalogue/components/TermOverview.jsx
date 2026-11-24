import { Button, Card } from '../../../components/ui';
import TermTimeline from './TermTimeline.jsx';
import { dayNumber, deadlineWhen, formatDay, formatFull, monthShort, periodProgress } from '../termUtils.js';

const DEADLINES = [
  { field: 'advisingDeadline', name: 'Advising deadline', text: "Last day for advising students' preferences and advising requests." },
  { field: 'swapDeadline', name: 'Normal-student swap deadline', text: 'Last day for normal students to swap their whole schedule group.' },
];

/** The right-hand part of a period row: "Week X of Y" + bar, "Finished" or "Starts in N days". */
function PeriodStatus({ p }) {
  if (p.state === 'finished') return <span className="m06-trow__when">Finished</span>;
  if (p.state === 'future') return <span className="m06-trow__when">{`Starts in ${p.startsIn} day${p.startsIn === 1 ? '' : 's'}`}</span>;
  return (
    <span className="m06-trow__progress">
      <span className="m06-trow__when m06-trow__when--strong">{`Week ${p.week} of ${p.weeks}`}</span>
      <span className="m06-bar" role="progressbar" aria-label="Weeks passed" aria-valuemin={0} aria-valuemax={p.weeks} aria-valuenow={p.week}>
        <span style={{ width: `${Math.round(p.progress * 100)}%` }} />
      </span>
    </span>
  );
}

/**
 * Academic Terms (Module 6): the selected term in ONE card, read-only.
 *   header    name + "Current term", "Week X of Y of teaching" while teaching runs, Edit dates (+ Set as current)
 *   timeline  TermTimeline, straight inside the card
 *   PERIODS   Teaching, Whole term: weeks tile · name + dates · where today is
 *   DEADLINES one row per deadline: date tile · name + what it closes · in N days / today / passed / Not set
 */
export default function TermOverview({ term, onEdit, onSetCurrent, settingCurrent = false }) {
  const teaching = periodProgress(term.teachingStart, term.teachingEnd);
  const whole = periodProgress(term.termStart, term.termEnd);
  const periods = [
    { name: 'Teaching', dates: `${formatDay(term.teachingStart)} – ${formatFull(term.teachingEnd)}`, p: teaching },
    { name: 'Whole term', dates: `${formatDay(term.termStart)} – ${formatFull(term.termEnd)} · includes exams and break`, p: whole },
  ];

  return (
    <Card className="m06-term">
      <div className="m06-term__head">
        <div className="m06-term__title">
          <div className="m06-term__name">
            <h2>{term.name}</h2>
            {term.isCurrent && <span className="m06-pill">Current term</span>}
          </div>
          {teaching.state === 'running' && <span className="m06-term__week">{`Week ${teaching.week} of ${teaching.weeks} of teaching`}</span>}
        </div>
        <div className="m06-term__actions">
          {!term.isCurrent && (
            <Button variant="secondary" loading={settingCurrent} onClick={onSetCurrent}>
              Set as current
            </Button>
          )}
          <Button variant="secondary" icon="pencil" onClick={onEdit}>
            Edit dates
          </Button>
        </div>
      </div>

      <TermTimeline term={term} />

      <hr className="m06-term__divider" />

      <section className="m06-tsection" aria-labelledby="m06-periods">
        <h3 id="m06-periods" className="m06-tsection__title">
          Periods
        </h3>
        <ul className="m06-trows">
          {periods.map(({ name, dates, p }) => (
            <li key={name} className="m06-trow">
              <span className="m06-tile" aria-hidden="true">
                <span className="m06-tile__big">{p.weeks}</span>
                <span className="m06-tile__small">Weeks</span>
              </span>
              <span className="m06-trow__text">
                <strong className="m06-trow__name">{name}</strong>
                <span className="m06-trow__sub">
                  <span className="ot-sr-only">{`${p.weeks} weeks, `}</span>
                  {dates}
                </span>
              </span>
              <PeriodStatus p={p} />
            </li>
          ))}
        </ul>
      </section>

      <section className="m06-tsection" aria-labelledby="m06-deadlines">
        <h3 id="m06-deadlines" className="m06-tsection__title">
          Deadlines
        </h3>
        <ul className="m06-trows">
          {DEADLINES.map((d) => {
            const date = term[d.field];
            const when = date ? deadlineWhen(date) : null;
            return (
              <li key={d.field} className="m06-trow">
                <span className={`m06-tile m06-tile--date${when?.soon ? ' is-soon' : ''}${date ? '' : ' is-empty'}`} aria-hidden="true">
                  {date ? (
                    <>
                      <span className="m06-tile__small">{monthShort(date)}</span>
                      <span className="m06-tile__big">{dayNumber(date)}</span>
                    </>
                  ) : (
                    <span className="m06-tile__small">—</span>
                  )}
                </span>
                <span className="m06-trow__text">
                  <strong className="m06-trow__name">{d.name}</strong>
                  <span className="m06-trow__sub">
                    {date && <span className="ot-sr-only">{`${formatFull(date)}. `}</span>}
                    {d.text}
                  </span>
                </span>
                {when ? (
                  <span className={`m06-trow__when${when.soon ? ' is-soon' : ''}`}>{when.text}</span>
                ) : (
                  <span className="m06-trow__when">
                    Not set ·{' '}
                    <button type="button" className="m06-linkbtn" onClick={onEdit}>
                      Edit dates
                    </button>
                  </span>
                )}
              </li>
            );
          })}
        </ul>
      </section>
    </Card>
  );
}
