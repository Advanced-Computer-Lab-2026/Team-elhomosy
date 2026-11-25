import { deadlineWhen, formatDay, periodProgress } from '../termUtils.js';

/**
 * Academic Terms: the selected term as ONE calendar (reqs 16, 17). Everything comes from the term's own dates
 * (termStart/End, teachingStart/End, advisingDeadline, swapDeadline): one month card per month of the term, weeks
 * Saturday → Friday, the teaching week number in a narrow first column, days banded by phase (teaching / before
 * teaching / exams and break / outside the term), marked days (term start/end, teaching start/end, deadlines,
 * today) as buttons with a tooltip, and that month's key dates under each grid. The last card is the legend.
 * onEditDate(field): a deadline day was clicked (opens the term's Edit dates form on that date).
 */

const DAY = 24 * 60 * 60 * 1000;
const COLS = ['Sat', 'Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri'];
const utcDay = (d) => {
  const x = new Date(d);
  return Date.UTC(x.getUTCFullYear(), x.getUTCMonth(), x.getUTCDate());
};
const todayUtc = () => {
  const n = new Date();
  return Date.UTC(n.getFullYear(), n.getMonth(), n.getDate());
};
const col = (t) => (new Date(t).getUTCDay() + 1) % 7; // Sat 0 … Fri 6
const fmt = (t, o) => new Date(t).toLocaleDateString('en-GB', { timeZone: 'UTC', ...o });
const dayMonth = (t) => formatDay(t); // "15 Dec", "19 Sep"
const dayMonthLong = (t) => fmt(t, { day: 'numeric', month: 'long' }); // "15 December"
/** "12 – 18 Sep" in one month, else "19 Sep – 31 Dec" */
const range = (a, b) => (fmt(a, { month: 'numeric', year: 'numeric' }) === fmt(b, { month: 'numeric', year: 'numeric' }) ? `${fmt(a, { day: 'numeric' })} – ${dayMonth(b)}` : `${dayMonth(a)} – ${dayMonth(b)}`);

const MARKERS = [
  { field: 'termStart', kind: 'term', name: 'Term starts' },
  { field: 'teachingStart', kind: 'teach', name: 'Teaching starts' },
  { field: 'advisingDeadline', kind: 'deadline', name: 'Advising deadline' },
  { field: 'swapDeadline', kind: 'deadline', name: 'Swap deadline' },
  { field: 'teachingEnd', kind: 'teach', name: 'Teaching ends' },
  { field: 'termEnd', kind: 'term', name: 'Term ends' },
];
const PRIORITY = { deadline: 0, term: 1, teach: 2, today: 3 };

/** Everything the calendar and the page header need, from the term's dates. */
export function termCalendarModel(term) {
  const tStart = utcDay(term.termStart);
  const tEnd = utcDay(term.termEnd);
  const teachStart = utcDay(term.teachingStart);
  const teachEnd = utcDay(term.teachingEnd);
  const today = todayUtc();
  const past = tEnd < today;
  const teachSat = teachStart - col(teachStart) * DAY; // the Saturday of teaching week 1
  const weekOf = (rowSat) => (rowSat + 6 * DAY >= teachStart && rowSat <= teachEnd ? Math.round((rowSat - teachSat) / (7 * DAY)) + 1 : null);
  const teachingWeeks = weekOf(teachEnd - col(teachEnd) * DAY);
  const termWeeks = Math.ceil((tEnd - tStart + DAY) / (7 * DAY));
  const teaching = periodProgress(term.teachingStart, term.teachingEnd);
  const currentWeek = !past && today >= teachStart && today <= teachEnd ? weekOf(today - col(today) * DAY) : null;

  // marked days: date -> [{ kind, name, field }]
  const marks = new Map();
  const add = (t, m) => marks.set(t, [...(marks.get(t) ?? []), m]);
  MARKERS.forEach((m) => term[m.field] && add(utcDay(term[m.field]), m));
  if (!past && today >= tStart && today <= tEnd) add(today, { kind: 'today', name: 'Today' });

  const phase = (t) => (t < tStart || t > tEnd ? 'out' : t < teachStart ? 'before' : t <= teachEnd ? 'teaching' : 'after');

  // the deadlines still to come (for the "Next deadline" pill)
  const upcoming = past
    ? []
    : MARKERS.filter((m) => m.kind === 'deadline' && term[m.field] && deadlineWhen(term[m.field]).text !== 'passed')
        .map((m) => ({ ...m, t: utcDay(term[m.field]), when: deadlineWhen(term[m.field]) }))
        .sort((a, b) => a.t - b.t);

  // one card per month from the term start to the term end
  const months = [];
  for (let d = new Date(Date.UTC(new Date(tStart).getUTCFullYear(), new Date(tStart).getUTCMonth(), 1)); d.getTime() <= tEnd; d.setUTCMonth(d.getUTCMonth() + 1)) {
    const first = d.getTime();
    const last = Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0);
    const rows = [];
    for (let sat = first - col(first) * DAY; sat <= last; sat += 7 * DAY) {
      rows.push({ week: weekOf(sat), days: Array.from({ length: 7 }, (_, i) => sat + i * DAY).map((t) => (t >= first && t <= last ? t : null)) });
    }
    const weeks = rows.map((r) => r.week).filter(Boolean);
    const keys = [...marks.entries()].filter(([t]) => t >= first && t <= last).sort(([a], [b]) => a - b).flatMap(([t, ms]) => ms.map((m) => ({ t, ...m })));
    months.push({ first, rows, weeks: weeks.length ? [Math.min(...weeks), Math.max(...weeks)] : null, keys });
  }

  return { tStart, tEnd, teachStart, teachEnd, today, past, teachingWeeks, termWeeks, teaching, currentWeek, marks, phase, months, upcoming };
}

function MarkedDay({ t, marks, phase, onEditDate }) {
  const sorted = [...marks].sort((a, b) => PRIORITY[a.kind] - PRIORITY[b.kind]);
  const main = sorted.find((m) => m.kind !== 'today')?.kind ?? null;
  const isToday = marks.some((m) => m.kind === 'today');
  const names = sorted.map((m) => m.name);
  const deadline = sorted.find((m) => m.kind === 'deadline');
  const label = `${dayMonthLong(t)}, ${names.map((n) => n.toLowerCase()).join(', ')}`;
  return (
    <button
      type="button"
      className={`m06-cal__day is-${phase} is-marked${main ? ` mk-${main}` : ''}${isToday ? ' mk-today' : ''}`}
      aria-label={deadline ? `${label}. Edit the deadline` : label}
      data-tip={`${dayMonth(t)} · ${names.join(' · ')}`}
      onClick={deadline ? () => onEditDate?.(deadline.field) : undefined}
    >
      <span>{fmt(t, { day: 'numeric' })}</span>
    </button>
  );
}

export default function TermCalendar({ term, onEditDate }) {
  const m = termCalendarModel(term);
  const tail = (k) => {
    if (k.kind === 'deadline') {
      const w = deadlineWhen(new Date(k.t));
      return <span className={`m06-cal__tail${w.text === 'passed' ? '' : ' is-soon'}`}>{w.text}</span>;
    }
    if (k.kind === 'today' && m.currentWeek) return <span className="m06-cal__tail">{`Week ${m.currentWeek} of ${m.teachingWeeks}`}</span>;
    return null;
  };

  return (
    <div className="m06-cal">
      {m.months.map((mo) => (
        <section key={mo.first} className="m06-cal__month" aria-label={fmt(mo.first, { month: 'long', year: 'numeric' })}>
          <header className="m06-cal__mhead">
            <h3>{fmt(mo.first, { month: 'long', year: 'numeric' })}</h3>
            {mo.weeks && <span>{mo.weeks[0] === mo.weeks[1] ? `Week ${mo.weeks[0]}` : `Weeks ${mo.weeks[0]} – ${mo.weeks[1]}`}</span>}
          </header>
          <div className="m06-cal__grid" role="grid" aria-label={`${fmt(mo.first, { month: 'long' })}, weeks Saturday to Friday`}>
            <div className="m06-cal__row" role="row">
              <span className="m06-cal__wk" role="columnheader" aria-label="Teaching week" />
              {COLS.map((c) => (
                <span key={c} className={`m06-cal__dow${c === 'Fri' ? ' is-weekend' : ''}`} role="columnheader" aria-label={c}>
                  {c.slice(0, 2)}
                </span>
              ))}
            </div>
            {mo.rows.map((r) => (
              <div key={r.days.find((x) => x !== null)} className="m06-cal__row" role="row">
                <span className={`m06-cal__wk${r.week && r.week === m.currentWeek ? ' is-now' : ''}`} role="rowheader">
                  {r.week ? `W${r.week}` : ''}
                </span>
                {r.days.map((t, i) => {
                  if (t === null) return <span key={i} className="m06-cal__day is-blank" role="gridcell" />;
                  const ph = m.phase(t);
                  const marks = m.marks.get(t);
                  return marks ? (
                    <span key={i} role="gridcell" className="m06-cal__cell">
                      <MarkedDay t={t} marks={marks} phase={ph} onEditDate={onEditDate} />
                    </span>
                  ) : (
                    <span key={i} role="gridcell" className={`m06-cal__day is-${ph}${i === 6 ? ' is-weekend' : ''}`}>
                      <span>{fmt(t, { day: 'numeric' })}</span>
                    </span>
                  );
                })}
              </div>
            ))}
          </div>
          <hr className="m06-cal__div" />
          {mo.keys.length === 0 ? (
            <p className="m06-cal__none">No key dates</p>
          ) : (
            <ul className="m06-cal__keys">
              {mo.keys.map((k) => (
                <li key={`${k.t}-${k.name}`}>
                  <span className={`m06-cal__sw mk-${k.kind}`} aria-hidden="true" />
                  <span className="m06-cal__kdate">{dayMonth(k.t)}</span>
                  <span className="m06-cal__kname">{k.name}</span>
                  {tail(k)}
                </li>
              ))}
            </ul>
          )}
        </section>
      ))}

      <section className="m06-cal__month m06-cal__legend" aria-label="How to read it">
        <header className="m06-cal__mhead">
          <h3>How to read it</h3>
        </header>
        <ul className="m06-cal__keys">
          <li>
            <span className="m06-cal__sw ph-teaching" aria-hidden="true" />
            <span className="m06-cal__kname">{`Teaching · ${m.teachingWeeks} weeks · ${range(m.teachStart, m.teachEnd)}`}</span>
          </li>
          {m.tStart < m.teachStart && (
            <li>
              <span className="m06-cal__sw ph-before" aria-hidden="true" />
              <span className="m06-cal__kname">{`Before teaching · ${range(m.tStart, m.teachStart - DAY)}`}</span>
            </li>
          )}
          {m.teachEnd < m.tEnd && (
            <li>
              <span className="m06-cal__sw ph-after" aria-hidden="true" />
              <span className="m06-cal__kname">{`Exams and break · ${range(m.teachEnd + DAY, m.tEnd)}`}</span>
            </li>
          )}
        </ul>
        <hr className="m06-cal__div" />
        <ul className="m06-cal__keys">
          <li>
            <span className="m06-cal__sw mk-term" aria-hidden="true" />
            <span className="m06-cal__kname">Term start / end</span>
          </li>
          <li>
            <span className="m06-cal__sw mk-teach" aria-hidden="true" />
            <span className="m06-cal__kname">Teaching start / end</span>
          </li>
          <li>
            <span className="m06-cal__sw mk-deadline" aria-hidden="true" />
            <span className="m06-cal__kname">Deadline (click to edit)</span>
          </li>
          <li>
            <span className="m06-cal__sw mk-today" aria-hidden="true" />
            <span className="m06-cal__kname">Today</span>
          </li>
        </ul>
        <p className="m06-cal__none">{`W${m.currentWeek ?? 1} = teaching week ${m.currentWeek ?? 1}. Weeks run Saturday to Friday. The whole term is ${m.termWeeks} weeks.`}</p>
      </section>
    </div>
  );
}
