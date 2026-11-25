import { useCallback, useEffect, useState } from 'react';
import { Alert, PageHeader, Spinner } from '../../../components/ui';
import api, { errorMessage } from '../../../api/client';
import { fetchMyExitExams, fetchMyGraduationPlan } from '../api';
import '../graduation-plan.css';
import GraduationRoad, { ExamCard } from '../components/GraduationRoad';

/**
 * MODULE 2: Graduation plan (advising students).
 *   Req 114: my ACCEPTED graduation plan. It appears only after the Coordinator accepts it; drafts and plans still
 *            under review are never shown here.
 *   Req 115: the status and Coordinator response of my exit-exam request(s).
 * Layout (same calm style as Academic history): one white sheet whose top row has the title and, on the right,
 * "You graduate after <term>" with the acceptance date (the shared header keeps only the bell). Below it "Your road to graduation": Now (with the exit-exam requests) → every
 * planned term with its courses → Graduation. With no accepted plan yet, the sheet says so and lists the
 * exit-exam requests with their status and the Coordinator's response.
 */

const date = (d) => (d ? new Date(d).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : '—');

// Within an academic year the terms run Winter, Spring, Summer; each season keeps one colour.
const SEASON_ORDER = { Winter: 0, Spring: 1, Summer: 2 };
const sortTerms = (terms = []) =>
  [...terms].sort((a, b) => String(a.year).localeCompare(String(b.year)) || (SEASON_ORDER[a.season] ?? 9) - (SEASON_ORDER[b.season] ?? 9));

/** The top right of the header: when the student graduates, or that no plan is accepted yet. */
function PlanHeadline({ plan, terms }) {
  if (!plan) {
    return (
      <div className="m02-gp-headline">
        <span className="m02-gp-headline__label">Graduation plan</span>
        <span className="m02-gp-headline__value">Not accepted yet</span>
        <span className="m02-gp-headline__sub">Shown once the Coordinator accepts it</span>
      </div>
    );
  }
  const last = terms.at(-1);
  return (
    <div className="m02-gp-headline">
      <span className="m02-gp-headline__label">You graduate after</span>
      <span className="m02-gp-headline__value">{last ? `${last.season} ${last.year}` : '—'}</span>
      <span className="m02-gp-headline__sub is-ok">Plan accepted {date(plan.acceptedAt)}</span>
    </div>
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
      {/* Loaded: the title and the graduation term sit in the card's top row; the shared header keeps only the bell
          (its h1 stays for screen readers, visually hidden by .m02-gp-pagehead). */}
      <PageHeader title="Graduation plan" className={!loading && !error ? 'm02-gp-pagehead' : undefined} />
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
          <div className="m02-gp-sheet">
            <div className="m02-gp-sheethead">
              <span className="m02-gp-sheethead__title" aria-hidden="true">
                Graduation plan
              </span>
              <PlanHeadline plan={plan} terms={terms} />
            </div>
            {plan ? (
              <section className="m02-gp-sec">
                <GraduationRoad terms={terms} nowLabel={nowLabel} exams={exams} subtitle="Every remaining course, term by term." />
              </section>
            ) : (
              <>
                <section className="m02-gp-sec" aria-labelledby="m02-gp-none">
                  <h2 id="m02-gp-none" className="m02-gp-sec__title">
                    Your road to graduation
                  </h2>
                  <p className="m02-gp-sec__sub">Your plan appears here once the Coordinator accepts it.</p>
                </section>
                {exams.length > 0 && (
                  <section className="m02-gp-sec" aria-labelledby="m02-gp-exams">
                    <h2 id="m02-gp-exams" className="m02-gp-sec__title">
                      Exit-exam requests
                    </h2>
                    <p className="m02-gp-sec__sub">The status and the Coordinator's response.</p>
                    <div className="m02-gp-examlist">
                      {exams.map((r) => (
                        <ExamCard key={r._id} r={r} />
                      ))}
                    </div>
                  </section>
                )}
              </>
            )}
          </div>
        )
      )}
    </div>
  );
}
