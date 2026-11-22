import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Button, DecisionBar, DecisionConfirm, Icon, Note, StatusBadge, TriageDetail, TriageMessage, useToast } from '../../../components/ui';
import { errorMessage } from '../../../api/client';
import { useAuth } from '../../../context/AuthContext';
import { fetchRemovalRequest, decideRemovalRequest, DECISION_NOTE_MAX, formatDateTime, majorLabel, reasonTypeLabel, roleLabel } from '../removalRequests';
import { scheduleStatusLabel } from '../advisingSchedules';

const MAKEUPS_ALLOWED = 2;
const HOURS_LIMIT = 157;
const ORDINAL = { first: 'First', second: 'Second', third: 'Third' };

const initials = (name) =>
  (name ?? '')
    .replace(/^(Dr|Prof|Eng)\.?\s+/i, '')
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w[0] ?? '')
    .join('')
    .toUpperCase();

/**
 * One attempt from the academic record, named the way students say it:
 *   "Spring 2025/2026"                  -> { name: "Spring exam",   term: "Spring 2025/2026" }
 *   "Spring makeup (first) 2025/2026"   -> { name: "First makeup",  term: "Spring 2025/2026" }
 */
function attemptName(label = '') {
  const makeup = /^(\w+) makeup \((\w+)\) (\d{4}\/\d{4})$/.exec(label);
  if (makeup) return { name: `${ORDINAL[makeup[2]] ?? makeup[2]} makeup`, term: `${makeup[1]} ${makeup[3]}`, makeup: true };
  const regular = /^(\w+) (\d{4}\/\d{4})$/.exec(label);
  if (regular) return { name: `${regular[1]} exam`, term: label, makeup: false };
  return { name: label, term: '', makeup: /makeup/i.test(label) };
}

/** "Failed the exam and the first makeup" (and "Did not attend …" for unattended attempts). */
function attemptSummary(history = []) {
  const list = (items) => (items.length < 2 ? items.join('') : `${items.slice(0, -1).join(', ')} and ${items.at(-1)}`);
  const phrase = (a) => {
    const { name, makeup } = attemptName(a.label);
    return makeup ? `the ${name.toLowerCase()}` : 'the exam';
  };
  const failed = history.filter((a) => a.status === 'failed').map(phrase);
  const missed = history.filter((a) => a.status === 'unattended').map(phrase);
  return [failed.length && `Failed ${list(failed)}`, missed.length && `did not attend ${list(missed)}`].filter(Boolean).join('; ');
}

/**
 * The check behind the Advisor's reason, shown next to "Why the removal is mandatory":
 *  - makeup eligibility: makeups used out of 2, and whether one is left (Eligible)
 *  - over 157 hours: the completed hours against 157
 *  - restricted course pair: nothing on the record shows it, so nothing is drawn
 */
function ReasonCheck({ type, student, history }) {
  if (type === 'wrong_designation_makeup' && history) {
    const used = Math.min(history.filter((a) => attemptName(a.label).makeup).length, MAKEUPS_ALLOWED);
    const ok = used < MAKEUPS_ALLOWED;
    return (
      <span className="m09-rm-check">
        <span className="m09-rm-pips" aria-hidden="true">
          {Array.from({ length: MAKEUPS_ALLOWED }, (_, i) => (
            <span key={i} className={i < used ? 'is-used' : ''} />
          ))}
        </span>
        <b>
          {used} of {MAKEUPS_ALLOWED} makeups used
        </b>
        <span className={`m09-rm-tag ${ok ? 'is-ok' : 'is-bad'}`}>{ok ? 'Eligible' : 'Not eligible'}</span>
      </span>
    );
  }
  if (type === 'deferral_over_157_hours' && student?.completedHours != null) {
    const ok = student.completedHours > HOURS_LIMIT;
    return (
      <span className="m09-rm-check">
        <b>
          {student.completedHours} of {HOURS_LIMIT} hours completed
        </b>
        <span className={`m09-rm-tag ${ok ? 'is-ok' : 'is-bad'}`}>{ok ? 'Eligible' : 'Not eligible'}</span>
      </span>
    );
  }
  return null;
}

/**
 * Every attempt, oldest first (red failed, amber did not attend, green passed), then, while the request waits,
 * the step it asks for (dashed amber, "Awaiting your decision"), or "Removed" once approved.
 */
function AttemptPath({ history, next }) {
  const steps = [
    ...history.map((a) => {
      const { name, term } = attemptName(a.label);
      const tone = a.status === 'failed' ? 'is-failed' : a.status === 'unattended' ? 'is-absent' : a.status === 'passed' ? 'is-passed' : 'is-open';
      const result = { failed: 'Failed', unattended: 'Did not attend', passed: 'Passed' }[a.status] ?? 'In progress';
      return { key: a.label, name, term, tone, result, icon: a.status === 'passed' ? 'check' : 'x' };
    }),
    ...(next ? [next] : []),
  ];
  if (!steps.length) return null;
  return (
    <ol className="m09-rm-path">
      {steps.map((st, i) => {
        const nextStep = steps[i + 1];
        return (
          <li key={st.key ?? i} className={`m09-rm-step ${st.tone}`}>
            <span className="m09-rm-step__track">
              <span className="m09-rm-step__dot">
                <Icon name={st.icon} size={12} strokeWidth={2.6} />
              </span>
              {nextStep && <span className={`m09-rm-step__line${nextStep.tone === 'is-waiting' ? ' is-dashed' : ''}`} />}
            </span>
            <b className="m09-rm-step__name">{st.name}</b>
            {st.term && <span className="m09-rm-step__term">{st.term}</span>}
            <span className="m09-rm-step__result">{st.result}</span>
          </li>
        );
      })}
    </ol>
  );
}

/**
 * MODULE 9 (reqs 68, 69): one mandatory-course removal request in the triage view.
 *   header:  [CSEN 202] Removal request · course, hours, term, sent date · status
 *   student: initials, name, ID · major · semester, View profile
 *   reason:  the reason type (with its detail as a tag), the Advisor's words, who wrote it and when
 *   why:     "Failed the exam and the first makeup", the check behind the reason (makeups used / hours), and
 *            every attempt on a path that ends in the step this request asks for
 * The Coordinator approves or rejects a pending one with a REQUIRED reply (req 69); an Advisor sees it read-only.
 */
export default function RemovalTriage({ id, onDecided }) {
  const canDecide = useAuth().user?.role === 'coordinator';
  const toast = useToast();
  const [request, setRequest] = useState(null);
  const [error, setError] = useState('');
  const [note, setNote] = useState('');
  const [confirm, setConfirm] = useState(null); // 'Approved' | 'Rejected'
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState('');

  useEffect(() => {
    let alive = true;
    fetchRemovalRequest(id)
      .then(({ request: r }) => alive && setRequest(r))
      .catch((err) => alive && setError(errorMessage(err)));
    return () => {
      alive = false;
    };
  }, [id]);

  if (error || !request) return <TriageMessage error={error} />;

  const r = request;
  const s = r.student;
  const m = r.mandatory;
  const pending = r.status === 'Pending';
  const advisorName = r.advisor?.fullName ?? 'the Advisor';
  const firstName = s?.fullName?.split(' ')[0] ?? 'the student';
  const studentLink = s?._id ? (canDecide ? `/students/${s._id}` : `/advising-students/${s._id}`) : null;

  // "Wrong designation (makeup eligibility)" -> "Wrong designation" + tag "Makeup eligibility"
  const typeLabel = reasonTypeLabel(r.reasonType) ?? '';
  const typeMatch = /^(.*?)\s*\((.*)\)$/.exec(typeLabel) ?? /^(.*?):\s*(.*)$/.exec(typeLabel);
  const reasonMain = typeMatch ? typeMatch[1] : typeLabel;
  const reasonTag = typeMatch ? typeMatch[2].charAt(0).toUpperCase() + typeMatch[2].slice(1) : '';

  // the step this request asks for, at the end of the attempt path
  const history = m?.history ?? (m?.whenLabel ? [{ label: m.whenLabel, status: m.result }] : []);
  const makeupsUsed = history.filter((a) => attemptName(a.label).makeup).length;
  const askedStep =
    r.reasonType === 'wrong_designation_makeup'
      ? `${['First', 'Second', 'Third'][makeupsUsed] ?? 'Next'} makeup`
      : 'Deferred';
  const next = pending
    ? { key: 'next', name: askedStep, term: r.term?.name, tone: 'is-waiting', result: canDecide ? 'Awaiting your decision' : "Awaiting the Coordinator's decision", icon: 'clock' }
    : r.status === 'Approved'
      ? { key: 'next', name: askedStep, term: r.term?.name, tone: 'is-passed', result: 'Approved: no longer mandatory', icon: 'check' }
      : null;

  const ask = (decision) => {
    if (!note.trim()) {
      setActionError('Write a reply for the Advisor first. It is required for this decision.');
      return;
    }
    setActionError('');
    setConfirm(decision);
  };

  const submit = async () => {
    setBusy(true);
    try {
      const { scheduleChange } = await decideRemovalRequest(r._id, confirm, note.trim());
      const removed = scheduleChange
        ? ` ${scheduleChange.courseCode} was removed from the student's ${scheduleStatusLabel(scheduleChange.removedFrom).toLowerCase()} schedule.`
        : '';
      toast(`Request ${confirm.toLowerCase()}.${removed}`);
      setConfirm(null);
      onDecided?.();
    } catch (err) {
      setActionError(errorMessage(err));
      setConfirm(null);
    } finally {
      setBusy(false);
    }
  };

  const decision =
    pending &&
    (canDecide ? (
      <DecisionBar
        hint={
          <span>
            Reply to <b>{advisorName}</b> (required)
          </span>
        }
        note={note}
        onNote={(v) => {
          setNote(v);
          if (actionError) setActionError('');
        }}
        required
        maxLength={DECISION_NOTE_MAX}
        placeholder={`Explain your decision so the advisor can tell ${firstName}`}
        error={actionError}
      >
        <Button variant="ghost" className="m09-rm-reject" onClick={() => ask('Rejected')}>
          Reject
        </Button>
        <Button variant="primary" data-triage-approve onClick={() => ask('Approved')}>
          Approve removal
        </Button>
      </DecisionBar>
    ) : (
      <DecisionBar hint="Waiting for the Coordinator's decision. You will be notified when it is made." />
    ));

  return (
    <>
      <TriageDetail
        title={`${r.course.code} Removal Request`}
        subtitle={[
          r.course.name ?? 'Not in the catalogue',
          r.course.creditHours != null && `${r.course.creditHours} credit hours`,
          r.term?.name,
          `Sent ${formatDateTime(r.createdAt)}`,
        ]
          .filter(Boolean)
          .join(' · ')}
        status={<StatusBadge status={pending ? 'Pending Approval' : r.status} />}
        decision={decision}
      >
        {/* the student: no card, a line under it */}
        <div className="m09-rm-student">
          <span className="m09-rm-avatar" aria-hidden="true">
            {initials(s?.fullName)}
          </span>
          <span className="m09-rm-student__text">
            <b>{s?.fullName ?? 'Unknown student'}</b>
            <span>
              <span className="ot-mono">{s?.studentId ?? '—'}</span> · {majorLabel(s?.major)} · Semester {s?.currentSemester ?? '—'}
            </span>
          </span>
          {studentLink && (
            <Link className="m09-rm-link" to={studentLink}>
              View profile <Icon name="arrowRight" size={14} />
            </Link>
          )}
        </div>

        {/* the Advisor's reason */}
        <section className="m09-rm-block">
          <span className="m09-rm-eyebrow">Advisor's reason</span>
          <span className="m09-rm-type">
            {reasonMain}
            {reasonTag && <span className="m09-rm-tag is-teal">{reasonTag}</span>}
          </span>
          {r.reason ? (
            <blockquote className="m09-rm-quote">
              <span className="m09-rm-quote__mark" aria-hidden="true">
                ”
              </span>
              <span>{r.reason}</span>
            </blockquote>
          ) : (
            <span className="ot-muted">No written reason.</span>
          )}
          <span className="m09-rm-by">
            <span className="m09-rm-avatar is-dark is-small" aria-hidden="true">
              {initials(advisorName)}
            </span>
            <b>{advisorName}</b> · Advisor · {formatDateTime(r.createdAt)}
          </span>
        </section>

        {/* why it's mandatory */}
        <section className="m09-rm-block is-last">
          <div className="m09-rm-whyhead">
            <span className="m09-rm-whyhead__text">
              <h3>Why the removal is mandatory</h3>
              {m?.isCandidate && history.length > 0 && <span>{attemptSummary(history)}</span>}
            </span>
            <ReasonCheck type={r.reasonType} student={s} history={m?.history} />
          </div>
          {!m ? (
            <Note>The student's academic record could not be read.</Note>
          ) : m.isCandidate ? (
            <AttemptPath history={history} next={next} />
          ) : (
            <Note>Not currently a mandatory candidate: {m.explanation}</Note>
          )}
        </section>

        {!pending && r.status !== 'Withdrawn' && (
          <section className="m09-rm-block is-last">
            <span className="m09-rm-eyebrow">Decision</span>
            <span className="m09-rm-by">
              <span className="m09-rm-avatar is-dark is-small" aria-hidden="true">
                {initials(r.reviewedBy?.fullName)}
              </span>
              <b>{r.reviewedBy?.fullName ?? '—'}</b>
              {r.reviewedBy ? ` · ${roleLabel(r.reviewedBy.role)}` : ''} · {formatDateTime(r.reviewedAt)}
            </span>
            {r.coordinatorNotes && (
              <blockquote className="m09-rm-quote">
                <span className="m09-rm-quote__mark" aria-hidden="true">
                  ”
                </span>
                <span>{r.coordinatorNotes}</span>
              </blockquote>
            )}
          </section>
        )}
      </TriageDetail>

      <DecisionConfirm
        open={confirm !== null}
        onClose={() => setConfirm(null)}
        onConfirm={submit}
        loading={busy}
        tone={confirm === 'Approved' ? 'primary' : 'danger'}
        title={confirm === 'Approved' ? `Approve removing ${r.course.code}?` : `Reject removing ${r.course.code}?`}
        confirmLabel={confirm === 'Approved' ? 'Approve removal' : 'Reject request'}
      >
        <p style={{ margin: 0 }}>
          {confirm === 'Approved'
            ? `${r.course.code} stops being mandatory for ${s?.fullName ?? 'the student'} this term and is taken out of their draft or ready-for-review schedule, if it is there.`
            : `${r.course.code} stays mandatory for ${s?.fullName ?? 'the student'}.`}
        </p>
        <p style={{ margin: 0 }} className="ot-muted">
          Your reply: "{note.trim()}"
        </p>
      </DecisionConfirm>
    </>
  );
}
