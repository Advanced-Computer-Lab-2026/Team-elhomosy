import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useBackLink } from '../../../hooks/useCameFrom';
import { Button, DecisionBar, DecisionConfirm, DecisionSummary, Icon, Note, RequestHeader, StatusBadge, TriageDetail, TriageMessage, TriageRefreshing, useToast, useTriageDetail } from '../../../components/ui';
import { errorMessage } from '../../../api/client';
import { useAuth } from '../../../context/AuthContext';
import { fetchRemovalRequest, decideRemovalRequest, DECISION_NOTE_MAX, formatDate, formatDateTime, majorLabel, reasonTypeLabel } from '../removalRequests';
import { scheduleStatusLabel } from '../advisingSchedules';

const MAKEUPS_ALLOWED = 2;
const HOURS_LIMIT = 157;
const ORDINAL = { first: 'First', second: 'Second', third: 'Third' };

/**
 * One attempt from the academic record, named the way students say it:
 *   "Spring 2025/2026"                  -> { name: "Spring exam",   term: "Spring 2025/2026" }
 *   "Spring makeup (first) 2025/2026"   -> { name: "First makeup",  term: "Spring 2025/2026" }
 */
function attemptName(label = '') {
  const makeup = /^(\w+) makeup \((\w+)\) (\d{4}\/\d{4})$/.exec(label);
  if (makeup) return { name: `${ORDINAL[makeup[2]] ?? makeup[2]} makeup`, term: `${makeup[1]} ${makeup[3]}`, makeup: true };
  const regular = /^(\w+) (\d{4}\/\d{4})$/.exec(label);
  if (regular) return { name: 'Exam', term: label, makeup: false };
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
 * The check behind the Advisor's reason, as { ok, text } (null when the record can't show it):
 *  - makeup eligibility: makeups used out of 2 (Eligible while one is left)
 *  - over 157 hours: the completed hours against 157 (Eligible when over)
 *  - restricted course pair, other reason: nothing on the record shows it (the Coordinator judges the advisor's explanation)
 */
function eligibilityOf(type, student, history) {
  if (type === 'wrong_designation_makeup' && history) {
    const used = Math.min(history.filter((a) => attemptName(a.label).makeup).length, MAKEUPS_ALLOWED);
    return { ok: used < MAKEUPS_ALLOWED, text: `has used ${used} of ${MAKEUPS_ALLOWED} makeups` };
  }
  if (type === 'deferral_over_157_hours' && student?.completedHours != null) {
    return { ok: student.completedHours > HOURS_LIMIT, text: `has completed ${student.completedHours} credit hours (the limit is ${HOURS_LIMIT})` };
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
 *   student: name, ID · major · semester, View profile
 *   reason:  the reason type (with its detail as a tag), the Advisor's words, who wrote it and when
 *   why:     "Failed the exam and the first makeup", the check behind the reason (makeups used / hours), and
 *            every attempt on a path that ends in the step this request asks for
 * The Coordinator approves or rejects a pending one with a REQUIRED reply (req 69); an Advisor sees it read-only.
 */
/** One removal request (also used by the page to open the first one together with its list). */
export const loadRemovalDetail = (id) => fetchRemovalRequest(id).then((res) => res.request);

export default function RemovalTriage({ id, onDecided }) {
  const backLink = useBackLink('Removals'); // the student page's breadcrumb returns here
  const { user } = useAuth();
  const canDecide = user?.role === 'coordinator';
  const toast = useToast();
  const q = useTriageDetail('removal', id, loadRemovalDetail);
  const request = q.data ?? null;
  const [note, setNote] = useState('');
  const [confirm, setConfirm] = useState(null); // 'Approved' | 'Rejected'
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState(''); // the server refused: the red box
  const [noteError, setNoteError] = useState(''); // the reply is missing: under the reply field

  if (!q.ready || q.error) return <TriageMessage error={q.error} onRetry={q.retry} />;

  const r = request;
  const course = r.course ?? { code: r.courseCode ?? '—', name: null, creditHours: null }; // a request whose course was deleted still opens
  const s = r.student;
  const m = r.mandatory;
  const pending = r.status === 'Pending';
  const advisorName = r.advisor?.fullName ?? 'the Advisor';
  const advisorIsMe = Boolean(r.advisor?._id) && String(r.advisor._id) === String(user?._id); // an Advisor reading their own request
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
      : r.reasonType === 'other'
        ? 'Removal'
        : 'Deferred';
  const next = pending
    ? { key: 'next', name: askedStep, term: r.term?.name, tone: 'is-waiting', result: canDecide ? 'Awaiting your decision' : "Awaiting the Coordinator's decision", icon: 'clock' }
    : r.status === 'Approved'
      ? { key: 'next', name: askedStep, term: r.term?.name, tone: 'is-passed', result: 'Approved: no longer mandatory', icon: 'check' }
      : null;

  // "CSEN 202 is mandatory: Ali failed the exam and the first makeup, and has used 1 of 2 makeups."
  const check = eligibilityOf(r.reasonType, s, m?.history);
  const summary = attemptSummary(history);
  const lowerFirst = (t) => (t ? t.charAt(0).toLowerCase() + t.slice(1) : t);
  const sentence = [`${course.code} is mandatory: ${firstName}`, lowerFirst(summary)].filter(Boolean).join(' ') + (check ? `, and ${check.text}.` : '.');

  const ask = (decision) => {
    setActionError('');
    if (!note.trim()) {
      setNoteError('Write a reply to the advisor');
      return;
    }
    setNoteError('');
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
            Reply to <b>{advisorName}</b> · required
          </span>
        }
        note={note}
        onNote={(v) => {
          setNote(v);
          if (actionError) setActionError('');
          if (noteError) setNoteError('');
        }}
        required
        maxLength={DECISION_NOTE_MAX}
        placeholder={`Explain your decision so the advisor can tell ${firstName}`}
        error={actionError}
        noteError={noteError}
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
      <TriageRefreshing active={q.refreshing}>
      <TriageDetail decision={decision}>
        <div className="m09-rm">
        {/* the student: name, status, View profile, then ID · major · semester */}
        <RequestHeader
          name={s?.fullName ?? 'Unknown student'}
          status={<StatusBadge status={pending ? 'Pending Approval' : r.status} />}
          profile={studentLink ? { to: studentLink, state: backLink } : null}
          meta={[s?.studentId && <span className="ot-mono">{s.studentId}</span>, s?.major && majorLabel(s.major), s?.currentSemester && `Semester ${s.currentSemester}`]}
          divider={false}
        />

        {/* the request: the course, then who asked and when */}
        <section className="m09-rq">
          <h3 className="m09-rq__title">{course.name ?? course.code} Removal</h3>
          <p className="m09-rq__sub">
            {course.creditHours != null && `${course.creditHours} credit hours · `}Requested by <b>{advisorIsMe ? 'you' : advisorName}</b>, on {formatDate(r.createdAt)}
          </p>
        </section>

        <div className="m09-rows">
          {/* why the course is mandatory, and whether the Advisor's reason holds */}
          <div className="m09-row">
            <div className="m09-row__label">
              <span className="m09-rq__eyebrow">Eligibility</span>
              {check && <span className={`m09-rm-tag ${check.ok ? 'is-ok' : 'is-bad'}`}>{check.ok ? 'Eligible' : 'Not eligible'}</span>}
            </div>
            <div className="m09-row__body">
              {!m ? (
                <Note>The student's academic record could not be read.</Note>
              ) : m.isCandidate ? (
                <>
                  <p className="m09-row__text">{sentence}</p>
                  <AttemptPath history={history} next={next} />
                </>
              ) : (
                <Note>Not currently a mandatory candidate: {m.explanation}</Note>
              )}
            </div>
          </div>

          {/* the Advisor's reason */}
          <div className="m09-row">
            <div className="m09-row__label">
              <span className="m09-rq__eyebrow">Advisor's reason</span>
              {reasonTag && <span className="m09-rm-tag is-teal">{reasonTag}</span>}
            </div>
            <div className="m09-row__body">
              <b className="m09-row__lead">{reasonMain}</b>
              {r.reason ? <p className="m09-row__text">{r.reason}</p> : <span className="ot-muted">No written reason.</span>}
            </div>
          </div>

        </div>

        {/* the shared decision summary, like the extra-hours requests, graduation plans and exit exams */}
        {!pending && r.status !== 'Withdrawn' && (
          <DecisionSummary
            approved={r.status === 'Approved'}
            by={r.reviewedBy?.fullName}
            byMe={Boolean(r.reviewedBy?._id) && r.reviewedBy._id === user?._id}
            at={formatDateTime(r.reviewedAt)}
            replyLabel={canDecide ? `Reply to ${advisorName}` : `Reply from ${r.reviewedBy?.fullName ?? 'the Coordinator'}`}
            reply={r.coordinatorNotes}
          />
        )}
        </div>
      </TriageDetail>
      </TriageRefreshing>

      <DecisionConfirm
        open={confirm !== null}
        onClose={() => setConfirm(null)}
        onConfirm={submit}
        loading={busy}
        tone={confirm === 'Approved' ? 'primary' : 'danger'}
        title={confirm === 'Approved' ? `Approve removing ${course.code}?` : `Reject removing ${course.code}?`}
        confirmLabel={confirm === 'Approved' ? 'Approve removal' : 'Reject request'}
      >
        <p style={{ margin: 0 }}>
          {confirm === 'Approved'
            ? `${course.code} stops being mandatory for ${s?.fullName ?? 'the student'} this term and is taken out of their draft or ready-for-review schedule, if it is there.`
            : `${course.code} stays mandatory for ${s?.fullName ?? 'the student'}.`}
        </p>
        <p style={{ margin: 0 }} className="ot-muted">
          Your reply: "{note.trim()}"
        </p>
      </DecisionConfirm>
    </>
  );
}
