import { useCallback, useEffect, useState } from 'react';
import { Alert, Icon, PageHeader, Spinner } from '../../../components/ui';
import api, { errorMessage } from '../../../api/client';
import { fetchMyExitExams, fetchMyGraduationPlan } from '../api';
import '../graduation-plan.css';
import GraduationRoad from '../components/GraduationRoad';

/**
 * MODULE 2: Graduation plan (advising students).
 *   Req 114: my ACCEPTED graduation plan. It appears only after the Coordinator accepts it; drafts and plans still
 *            under review are never shown here.
 *   Req 115: the status and Coordinator response of my exit-exam request(s).
 * Layout (same as My extra hours): the shared PageHeader holds the title; one white card below it fills the content
 * area. In the card, "Your road to graduation" with, on its subtitle line, "You graduate after <term> · Plan accepted
 * <date>": Now (with the exit-exam requests) → every planned term with its courses → Graduation. With no accepted plan
 * yet, the card shows a faded road with "appears here once the Coordinator accepts your plan", then one heading,
 * "Exit-exam requests": one row per request, the course and its status on the left, the Coordinator's response on the
 * right (req 115). Pending: "Waiting for the Coordinator"; a decision without a note says what it means (req 109).
 */

const date = (d) => (d ? new Date(d).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : '—');

// Within an academic year the terms run Winter, Spring, Summer; each season keeps one colour.
const SEASON_ORDER = { Winter: 0, Spring: 1, Summer: 2 };
const sortTerms = (terms = []) =>
  [...terms].sort((a, b) => String(a.year).localeCompare(String(b.year)) || (SEASON_ORDER[a.season] ?? 9) - (SEASON_ORDER[b.season] ?? 9));

/* ---------- no accepted plan yet ---------- */

/** A faded road (Now -> Next terms -> Graduation) holding the message that the plan appears once it is accepted. */
function EmptyRoad() {
  return (
    <section className="m02-gp-empty" aria-labelledby="m02-gp-none">
      <div className="m02-gp-empty__road" aria-hidden="true">
        <span className="m02-gp-empty__stop">
          <span className="m02-gp-empty__dot" />
          Now
        </span>
        <span className="m02-gp-empty__line" />
        <span className="m02-gp-empty__stop">
          <span className="m02-gp-empty__dot" />
          Next terms
        </span>
        <span className="m02-gp-empty__line" />
        <span className="m02-gp-empty__stop">
          <span className="m02-gp-empty__dot" />
          Graduation
        </span>
      </div>
      <p id="m02-gp-none" className="m02-gp-empty__text">
        Your road to graduation appears here once the Coordinator accepts your plan.
      </p>
    </section>
  );
}

const EXAM_STATUS = {
  Approved: { label: 'Approved', icon: 'checkCircle', tone: 'is-ok' },
  Rejected: { label: 'Rejected', icon: 'x', tone: 'is-bad' },
  Pending: { label: 'Waiting for the Coordinator', icon: 'clock', tone: 'is-wait' },
};

/** What a decision without a note means (req 109). */
const meaning = (r) =>
  r.status === 'Rejected'
    ? `Your advisor will place ${r.course.code} in a term of your plan.`
    : `${r.course.code} is covered by the exit exam, so it isn't placed in a term.`;

/** One exit-exam request (req 115): course + status on the left, the Coordinator's response on the right. */
function ExamRow({ r }) {
  const s = EXAM_STATUS[r.status] ?? { label: r.status, icon: 'info', tone: '' };
  return (
    <li className="m02-gp-exrow">
      <div className="m02-gp-exrow__course">
        <b>
          {r.course.code}
          {r.course.name ? ` ${r.course.name}` : ''}
        </b>
        <span className={`m02-gp-exrow__status ${s.tone}`}>
          <Icon name={s.icon} size={15} />
          {s.label}
        </span>
      </div>
      {r.status === 'Pending' ? (
        <p className="m02-gp-exrow__wait">No answer yet. You get a notification when the Coordinator decides.</p>
      ) : (
        <div className="m02-gp-exrow__reply">
          <p>{r.coordinatorNotes || meaning(r)}</p>
          <span>
            {r.decidedBy ? `${r.decidedBy}, Coordinator` : 'The Coordinator'} · {date(r.decidedAt)}
          </span>
        </div>
      )}
    </li>
  );
}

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
                <EmptyRoad />
                {exams.length > 0 && (
                  <section className="m02-gp-sec" aria-labelledby="m02-gp-exams">
                    <h2 id="m02-gp-exams" className="m02-gp-sec__title">
                      Exit-exam requests
                    </h2>
                    <p className="m02-gp-sec__sub">The status and the Coordinator's response.</p>
                    <ul className="m02-gp-exrows">
                      {exams.map((r) => (
                        <ExamRow key={r._id} r={r} />
                      ))}
                    </ul>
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
