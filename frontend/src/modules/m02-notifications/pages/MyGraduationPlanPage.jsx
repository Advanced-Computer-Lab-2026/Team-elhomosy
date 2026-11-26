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
 * Layout (same as My extra hours): the shared PageHeader holds the title; one white card below it fills the content
 * area. In the card, "Your road to graduation" with, on its subtitle line, "You graduate after <term> · Plan accepted
 * <date>": Now (with the exit-exam requests) → every planned term with its courses → Graduation. With no accepted plan
 * yet, the card says so and lists the exit-exam requests with their status and the Coordinator's response.
 */

const date = (d) => (d ? new Date(d).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : '—');

// Within an academic year the terms run Winter, Spring, Summer; each season keeps one colour.
const SEASON_ORDER = { Winter: 0, Spring: 1, Summer: 2 };
const sortTerms = (terms = []) =>
  [...terms].sort((a, b) => String(a.year).localeCompare(String(b.year)) || (SEASON_ORDER[a.season] ?? 9) - (SEASON_ORDER[b.season] ?? 9));

/** The road's subtitle for an accepted plan: when the student graduates and when the plan was accepted. */
function planSubtitle(plan, terms) {
  const last = terms.at(-1);
  return (
    <>
      Every remaining course, term by term · You graduate after <b>{last ? `${last.season} ${last.year}` : '—'}</b> ·{' '}
      <span className="m02-gp-accepted">Plan accepted {date(plan.acceptedAt)}</span>
    </>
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
    <>
      <PageHeader title="Graduation plan" />
      {error && (
        <Alert tone="danger" title="Could not load your graduation plan">
          {error}
        </Alert>
      )}
      {loading ? (
        <div className="m02-gp-sheet m02-gp-sheet--state">
          <Spinner />
        </div>
      ) : (
        !error && (
          <div className="m02-gp-sheet">
            {plan ? (
              <section className="m02-gp-sec">
                <GraduationRoad terms={terms} nowLabel={nowLabel} exams={exams} subtitle={planSubtitle(plan, terms)} />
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
    </>
  );
}
