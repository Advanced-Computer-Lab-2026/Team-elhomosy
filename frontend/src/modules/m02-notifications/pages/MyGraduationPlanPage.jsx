import { useCallback, useEffect, useState } from 'react';
import { Alert, Badge, CardHeader, DataTable, Icon, PageHeader, Spinner } from '../../../components/ui';
import api, { errorMessage } from '../../../api/client';
import { toneForStatus } from '../../../config/statusTones';
import { fetchMyExitExams, fetchMyGraduationPlan } from '../api';
import '../graduation-plan.css';
import GraduationRoad, { lastTerm, sortTerms } from '../components/GraduationRoad';

/**
 * MODULE 2: Graduation plan (advising students).
 *   Req 114: my ACCEPTED graduation plan. It appears only after the Coordinator accepts it; drafts and plans still
 *            under review are never shown here.
 *   Req 115: the status and Coordinator response of my exit-exam request(s).
 * Layout (the house style of My wallet): the shared PageHeader holds the title; ONE white card below it fills the
 * content area and holds two separate sections, each with the shared CardHeader (icon tile + title):
 *  1. Graduation plan: "You graduate after <term> · Accepted <date>" on the right, then the road (Now -> every planned
 *     term with its courses -> Graduation). With no accepted plan yet: a faded road with "appears here once the
 *     Coordinator accepts your plan".
 *  2. Exit exams: the requests as a DataTable: Course · Status · Coordinator's response · Decided (req 115). A decision
 *     without a note says what it means (req 109).
 * One type scale throughout: section titles 15px bold, body 14px, small print 13px muted.
 */

const date = (d) => (d ? new Date(d).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' , timeZone: 'Africa/Cairo' }) : '—');

/* ---------- Graduation plan: no accepted plan yet ---------- */

/** No accepted plan yet: a faded road (Now -> Next terms -> Graduation) with the message under it. */
function EmptyRoad() {
  return (
    <div className="m02-gp-empty">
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
      <p className="m02-gp-text m02-gp-muted m02-gp-empty__text">Your road to graduation appears here once the Coordinator accepts your plan.</p>
    </div>
  );
}

/* ---------- Exit exams (req 115) ---------- */

const EXAM_TONE = { Approved: toneForStatus('Approved'), Rejected: toneForStatus('Rejected'), Pending: toneForStatus('Pending') };
const EXAM_LABEL = { Pending: 'Waiting' };

/** What a decision without a note means (req 109). */
const meaning = (r) =>
  r.status === 'Rejected'
    ? `Your advisor will place ${r.course.code} in a term of your plan.`
    : `${r.course.code} is covered by the exit exam, so it isn't placed in a term.`;

const examColumns = [
  {
    key: 'course',
    header: 'Course',
    width: 280,
    render: (r) => (
      <span className="m02-gp-wrap">
        <b>{r.course.code}</b> {r.course.name}
      </span>
    ),
  },
  { key: 'status', header: 'Status', width: 130, render: (r) => <Badge tone={EXAM_TONE[r.status] ?? 'neutral'}>{EXAM_LABEL[r.status] ?? r.status}</Badge> },
  {
    key: 'response',
    header: "Coordinator's response",
    render: (r) => (
      <span className={`m02-gp-wrap${r.status === 'Pending' ? ' m02-gp-muted' : ''}`}>
        {r.status === 'Pending' ? 'No answer yet. You get a notification when the Coordinator decides.' : r.coordinatorNotes || meaning(r)}
      </span>
    ),
  },
  {
    key: 'decided',
    header: 'Decided',
    width: 190,
    // who on one line, the date under it (never a date split across two lines)
    render: (r) =>
      r.status === 'Pending' ? (
        <span className="m02-gp-muted">Sent {date(r.requestedAt)}</span>
      ) : (
        <span className="m02-gp-who">
          {r.decidedBy ?? 'The Coordinator'}
          <span className="m02-gp-muted">{date(r.decidedAt)}</span>
        </span>
      ),
  },
];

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
  const last = lastTerm(terms);

  return (
    <>
      <PageHeader title="Graduation Plan" />
      {loading || error ? (
        // loading / could not load: the same full-height card, its content centred
        <div className="m02-gp-sheet m02-gp-sheet--state">
          {error ? (
            <Alert tone="danger" title="Could not load your graduation plan">
              {error}
            </Alert>
          ) : (
            <Spinner />
          )}
        </div>
      ) : (
        <div className="m02-gp-sheet">
          {/* 1. the graduation plan (req 114): the accepted plan as a road, or the three steps that lead to it */}
          <section className="m02-gp-part" aria-label="Graduation plan">
            <CardHeader
              icon="grad"
              title="Graduation plan"
              action={
                plan ? (
                  <span className="m02-gp-meta">
                    You graduate after <b>{last ? `${last.season} ${last.year}` : '—'}</b> ·{' '}
                    <Badge tone="success">Accepted {date(plan.acceptedAt)}</Badge>
                  </span>
                ) : (
                  <Badge tone="neutral">Not accepted yet</Badge>
                )
              }
            />
            {plan ? <GraduationRoad terms={terms} nowLabel={nowLabel} headless showExams={false} /> : <EmptyRoad />}
          </section>

          {/* 2. exit exams (req 115): one row per request, as a table like the rest of the site */}
          <section className="m02-gp-part" aria-label="Exit exams">
            <CardHeader
              icon="file"
              title="Exit exams"
              action={exams.length > 0 && <span className="m02-gp-meta">{exams.length === 1 ? '1 request' : `${exams.length} requests`}</span>}
            />
            {exams.length ? (
              <DataTable caption="Exit-exam requests" rows={exams} columns={examColumns} />
            ) : (
              <p className="m02-gp-text m02-gp-muted">
                No exit-exam requests. When a course can be covered by the exit exam, your advisor asks the Coordinator and the answer shows here.
              </p>
            )}
          </section>
        </div>
      )}
    </>
  );
}
