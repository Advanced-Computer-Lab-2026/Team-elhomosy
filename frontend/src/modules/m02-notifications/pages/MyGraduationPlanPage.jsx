import { useCallback, useEffect, useState } from 'react';
import { Alert, Icon, PageHeader, Spinner } from '../../../components/ui';
import api, { errorMessage } from '../../../api/client';
import { fetchMyExitExams, fetchMyGraduationPlan } from '../api';
import '../graduation-plan.css';

/**
 * MODULE 2: Graduation plan (advising students).
 *   Req 114: my ACCEPTED graduation plan. It appears only after the Coordinator accepts it; drafts and plans still
 *            under review are never shown here.
 *   Req 115: the status and Coordinator response of my exit-exam request(s).
 * Layout: a dark header (you graduate after <term>, who prepared the plan, the Coordinator's note with its author,
 * the totals), then "Your road to graduation": Now (with the exit-exam requests) → every planned term with its
 * courses → Graduation. Every stop is an equal column that draws its line to the next, so the road always runs to
 * the end, however many terms the plan has. Winter is blue, Spring teal, Summer amber everywhere.
 */

const date = (d) => (d ? new Date(d).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : '—');
const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
const initials = (name = '') =>
  name
    .replace(/^(Dr|Prof|Eng)\.?\s+/i, '')
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w[0])
    .join('')
    .toUpperCase();

// Within an academic year the terms run Winter, Spring, Summer; each season keeps one colour.
const SEASON_ORDER = { Winter: 0, Spring: 1, Summer: 2 };
const SEASON_TONE = { Winter: 2, Spring: 1, Summer: 3 };
const sortTerms = (terms = []) =>
  [...terms].sort((a, b) => String(a.year).localeCompare(String(b.year)) || (SEASON_ORDER[a.season] ?? 9) - (SEASON_ORDER[b.season] ?? 9));
const tone = (season) => ({ '--gp-bg': `var(--course-${SEASON_TONE[season] ?? 1}-bg)`, '--gp-fg': `var(--course-${SEASON_TONE[season] ?? 1}-fg)` });

const EXAM_TONE = { Approved: 'is-ok', Rejected: 'is-bad', Pending: 'is-wait' };

/* ------------------------------------------------------------------ header */

function Hero({ plan, terms, exams }) {
  if (!plan) {
    return (
      <section className="m02-gp-hero">
        <div className="m02-gp-hero__main">
          <span className="m02-gp-hero__pill">Not accepted yet</span>
          <span className="m02-gp-hero__title">No accepted graduation plan yet</span>
          <span className="m02-gp-hero__line">
            Your advisor prepares your graduation plan and the Coordinator reviews it. It appears here once the Coordinator accepts it.
          </span>
        </div>
      </section>
    );
  }
  const last = terms.at(-1);
  const hours = plan.totalHours ?? terms.reduce((n, t) => n + (t.hours ?? 0), 0);
  const advisor = plan.advisor?.fullName;
  return (
    <section className="m02-gp-hero">
      <div className="m02-gp-hero__main">
        <span className="m02-gp-hero__pill">
          <span className="m02-gp-hero__dot" aria-hidden="true" />
          Plan accepted · {date(plan.acceptedAt)}
        </span>
        <span className="m02-gp-hero__title">You graduate after {last ? `${last.season} ${last.year}` : '—'}</span>
        {advisor && (
          <span className="m02-gp-hero__line">
            <span className="m02-gp-hero__avatar">{initials(advisor)}</span>
            Prepared by <b>{advisor}</b> · your advisor
          </span>
        )}
        {plan.coordinatorNotes && (
          <figure className="m02-gp-note">
            <figcaption>
              <span className="m02-gp-hero__avatar is-light">
                <Icon name="mail" size={13} />
              </span>
              <span>
                <span className="m02-gp-note__label">Note from the Coordinator</span>
                <span className="m02-gp-note__meta">with the acceptance · {date(plan.acceptedAt)}</span>
              </span>
            </figcaption>
            <blockquote>"{plan.coordinatorNotes}"</blockquote>
          </figure>
        )}
      </div>
      <div className="m02-gp-hero__counts">
        <span>
          <b>{plan.totalCourses ?? 0}</b>
          {plan.totalCourses === 1 ? 'course' : 'courses'}
        </span>
        <span>
          <b>{hours} h</b>credit hours
        </span>
        <span>
          <b>{terms.length}</b>
          {terms.length === 1 ? 'term' : 'terms'}
        </span>
        <span>
          <b>{exams.length}</b>
          {exams.length === 1 ? 'exit exam' : 'exit exams'}
        </span>
      </div>
    </section>
  );
}

/* ------------------------------------------------------------------ exit-exam requests (in the "Now" stop) */

function ExamCard({ r }) {
  const decided = r.status !== 'Pending';
  return (
    <div className={`m02-gp-exam ${EXAM_TONE[r.status] ?? ''}`}>
      <span className={`m02-gp-pill ${EXAM_TONE[r.status] ?? ''}`}>Exit exam {r.status.toLowerCase()}</span>
      <span className="m02-gp-exam__course">
        <b className="m02-gp-mono">{r.course.code}</b>
        {r.course.name ? ` · ${r.course.name}` : ''}
      </span>
      <span className="m02-gp-exam__small">
        Requested by {r.requestedBy ?? 'your advisor'} · {date(r.requestedAt)}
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
      {r.status === 'Rejected' && <span className="m02-gp-exam__small">{r.course.code} has to be placed in a term of your plan.</span>}
    </div>
  );
}

/* ------------------------------------------------------------------ the road */

function Road({ terms, nowLabel, exams }) {
  const last = terms.at(-1);
  return (
    <section className="m02-gp-roadcard" aria-labelledby="m02-road-title">
      <h2 id="m02-road-title" className="m02-gp-roadcard__title">
        Your road to graduation
      </h2>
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
          {exams.length ? (
            exams.map((r) => <ExamCard key={r._id} r={r} />)
          ) : (
            <span className="m02-gp-exam__small">No exit-exam request.</span>
          )}
        </li>

        {terms.map((t, i) => (
          <li key={`${t.season}-${t.year}`} className="m02-gp-stop" style={tone(t.season)}>
            <span className="m02-gp-stop__track">
              <span className="m02-gp-stop__dot">{i + 1}</span>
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
          <span className="m02-gp-exam__small">After {last ? `${last.season} ${last.year}` : 'your last term'}, once every course is passed.</span>
        </li>
      </ol>
    </section>
  );
}

export default function MyGraduationPlanPage() {
  const [plan, setPlan] = useState(null);
  const [exams, setExams] = useState([]);
  const [nowLabel, setNowLabel] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [p, e] = await Promise.all([fetchMyGraduationPlan(), fetchMyExitExams()]);
      setPlan(p);
      setExams(e);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setLoading(false);
    }
    // the "Now" stop names the current term; the page works without it
    api
      .get('/catalogue/terms/current')
      .then(({ data }) => data?.term && setNowLabel(`${data.term.season} ${data.term.academicYear}`))
      .catch(() => {});
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const terms = sortTerms(plan?.terms);

  return (
    <div className="m02-gp">
      <PageHeader title="Graduation plan" subtitle="Your path to graduation and your exit-exam requests." />
      {error && (
        <Alert tone="danger" title="Could not load your graduation plan">
          {error}
        </Alert>
      )}
      {loading ? (
        <div className="ot-row" style={{ justifyContent: 'center', padding: 'var(--space-6)' }}>
          <Spinner />
        </div>
      ) : (
        !error && (
          <>
            <Hero plan={plan} terms={terms} exams={exams} />
            {plan ? (
              <Road terms={terms} nowLabel={nowLabel} exams={exams} />
            ) : (
              exams.length > 0 && (
                <section className="m02-gp-roadcard">
                  <h2 className="m02-gp-roadcard__title">Exit-exam requests</h2>
                  <div className="m02-gp-examlist">
                    {exams.map((r) => (
                      <ExamCard key={r._id} r={r} />
                    ))}
                  </div>
                </section>
              )
            )}
          </>
        )
      )}
    </div>
  );
}
