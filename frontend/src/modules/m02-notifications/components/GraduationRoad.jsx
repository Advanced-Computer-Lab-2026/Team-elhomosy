import { Icon } from '../../../components/ui';
import { assistTarget } from '../../../assistant/driver/assistId';
import '../graduation-plan.css';

/**
 * MODULE 2 (reqs 114, 115) and MODULE 10 (reqs 108-113): a graduation plan as a road: Now (with the exit-exam requests)
 * -> every planned term with its courses -> Graduation. Every stop is an equal column that draws its line to the next,
 * so the road always runs to the end, however many terms the plan has. Winter is blue, Spring teal, Summer amber.
 * Used by the student's own Graduation plan page (viewer="student") and the Coordinator's Graduation plans review
 * (viewer="staff": the same road, worded about "the plan" and "the Advisor").
 *   terms:  [{ season, year, hours, courses: [{ code, name, creditHours }] }] in Winter, Spring, Summer order (sortTerms)
 *   subtitle: optional line under the title
 *   exams:  [{ _id, course: { code, name }, status, requestedBy, requestedAt, coordinatorNotes, decidedBy, decidedAt }]
 */

const date = (d) => (d ? new Date(d).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' , timeZone: 'Africa/Cairo' }) : '—');

// A graduation plan reads in time order: by academic year, then Winter, Spring, Summer within the year (so Spring
// 2026/2027 comes before Winter 2027/2028); each season keeps one colour.
const SEASON_ORDER = { Winter: 0, Spring: 1, Summer: 2 };
const SEASON_TONE = { Winter: 2, Spring: 1, Summer: 3 };
const SEASON_SHORT = { Winter: 'W', Spring: 'Sp', Summer: 'Su' };
export const sortTerms = (terms = []) =>
  [...terms].sort((a, b) => String(a.year).localeCompare(String(b.year)) || (SEASON_ORDER[a.season] ?? 9) - (SEASON_ORDER[b.season] ?? 9));
/** The term the student graduates after: the latest one by date (not the last column). */
export const lastTerm = (terms = []) =>
  terms.reduce((m, t) => (!m || Number(String(t.year).slice(0, 4)) * 3 + (SEASON_ORDER[t.season] ?? 0) > Number(String(m.year).slice(0, 4)) * 3 + (SEASON_ORDER[m.season] ?? 0) ? t : m), null);
const tone = (season) => ({ '--gp-bg': `var(--course-${SEASON_TONE[season] ?? 1}-bg)`, '--gp-fg': `var(--course-${SEASON_TONE[season] ?? 1}-fg)` });

const EXAM_TONE = { Approved: 'is-ok', Rejected: 'is-bad', Pending: 'is-wait' };

/* ------------------------------------------------------------------ exit-exam requests (in the "Now" stop) */

export function ExamCard({ r, staff }) {
  const decided = r.status !== 'Pending';
  return (
    <div className={`m02-gp-exam ${EXAM_TONE[r.status] ?? ''}`}>
      <span className={`m02-gp-pill ${EXAM_TONE[r.status] ?? ''}`}>Exit exam {r.status.toLowerCase()}</span>
      <span className="m02-gp-exam__course">
        <b className="m02-gp-mono">{r.course.code}</b>
        {r.course.name ? ` · ${r.course.name}` : ''}
      </span>
      <span className="m02-gp-exam__small">
        Requested by {r.requestedBy ?? (staff ? 'the Advisor' : 'your advisor')} · {date(r.requestedAt)}
      </span>
      {decided ? (
        <span className="m02-gp-exam__reply">
          <span className="m02-gp-exam__small">
            {r.status} by {r.decidedBy ?? 'the Coordinator'} · {date(r.decidedAt)}
          </span>
          {r.coordinatorNotes && <span>"{r.coordinatorNotes}"</span>}
        </span>
      ) : (
        <span className="m02-gp-exam__small">Waiting for the Coordinator's answer.</span>
      )}
      {r.status === 'Approved' && <span className="m02-gp-exam__small">So {r.course.code} isn't placed in a term.</span>}
      {r.status === 'Rejected' && <span className="m02-gp-exam__small">{r.course.code} has to be placed in a term of {staff ? 'the' : 'your'} plan.</span>}
    </div>
  );
}

/* ------------------------------------------------------------------ the road */

// showExams (default true): the student's own page lists the exit-exam requests in their own section instead.
// headless: no title / subtitle (the page has its own section header).
export default function GraduationRoad({ terms, nowLabel, exams = [], viewer = 'student', title, subtitle, showExams = true, headless = false }) {
  const staff = viewer === 'staff';
  const last = lastTerm(terms);
  return (
    <section className="m02-gp-roadcard" aria-labelledby={headless ? undefined : 'm02-road-title'} aria-label={headless ? 'Road to graduation' : undefined}>
      {!headless && (
        <h2 id="m02-road-title" className="m02-gp-roadcard__title">
          {title ?? (staff ? 'Road to graduation' : 'Your road to graduation')}
        </h2>
      )}
      {!headless && subtitle && <p className="m02-gp-roadcard__sub">{subtitle}</p>}
      {/* now + every term share the width equally, then graduation: the line always reaches the end */}
      <ol className="m02-gp-road" style={{ gridTemplateColumns: `repeat(${terms.length + 1}, minmax(170px, 1fr)) minmax(140px, 0.8fr)` }}>
        <li className="m02-gp-stop">
          <span className="m02-gp-stop__track">
            <span className="m02-gp-stop__dot is-done">
              <Icon name="check" size={15} strokeWidth={2.6} />
            </span>
            <span className="m02-gp-stop__line is-done" />
          </span>
          <b className="m02-gp-stop__name">Now{nowLabel ? ` · ${nowLabel}` : ''}</b>
          {showExams &&
            (exams.length ? (
              exams.map((r) => <ExamCard key={r._id} r={r} staff={staff} />)
            ) : (
              <span className="m02-gp-exam__small">No exit-exam request.</span>
            ))}
        </li>

        {terms.map((t, i) => (
          <li key={`${t.season}-${t.year}`} className="m02-gp-stop" style={tone(t.season)} {...assistTarget('gradplan.term', `${t.season}-${t.year}`)}>
            <span className="m02-gp-stop__track">
              <span className="m02-gp-stop__dot" title={t.season}>{SEASON_SHORT[t.season] ?? i + 1}</span>
              <span className="m02-gp-stop__line" />
            </span>
            <span className="m02-gp-stop__head">
              <b className="m02-gp-stop__name">
                {t.season} {t.year}
              </b>
              <span>{t.hours ?? 0} h</span>
            </span>
            {t.courses.length ? (
              t.courses.map((c) => (
                <span key={c.code} className="m02-gp-tile">
                  <b>
                    {c.code}
                    {c.creditHours != null ? ` · ${c.creditHours} h` : ''}
                  </b>
                  <span>{c.name ?? ''}</span>
                </span>
              ))
            ) : (
              <span className="m02-gp-exam__small">No courses in this term</span>
            )}
          </li>
        ))}

        <li className="m02-gp-stop">
          <span className="m02-gp-stop__track">
            <span className="m02-gp-stop__dot is-end">
              <Icon name="grad" size={15} />
            </span>
          </span>
          <b className="m02-gp-stop__name">Graduation</b>
          <span className="m02-gp-exam__small">After {last ? `${last.season} ${last.year}` : staff ? 'the last term' : 'your last term'}, once every course is passed.</span>
        </li>
      </ol>
    </section>
  );
}
