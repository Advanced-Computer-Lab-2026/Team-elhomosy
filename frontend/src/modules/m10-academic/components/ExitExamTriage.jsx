import { useState } from "react";
import { Link } from "react-router-dom";
import { useBackLink } from "../../../hooks/useCameFrom";
import { useAuth } from "../../../context/AuthContext";
import "../../m05-advisors/slot-changes.css"; // the student card shared with the other request pages
import "./exit-exam.css";
import {
  Button,
  DecisionBar,
  DecisionConfirm,
  DecisionSummary,
  Icon,
  StatusBadge,
  RequestHeader,
  TriageDetail,
  TriageMessage,
  TriageRefreshing,
  useTriageDetail,
  TriageSection,
  useToast,
} from "../../../components/ui";
import { errorMessage } from "../../../api/client";
import { decideExitExam, fetchExitExam, fetchSubmittedGraduationPlans } from "../api";
import { majorLabel } from "../../m05-advisors/utils";

const REASON_LABELS = {
  not_offered: "The course is not offered in the next terms",
  no_valid_placement: "No valid placement remains before graduation",
};
const dateLabel = (d) => (d ? new Date(d).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" }) : "—");

/*
 * The student's exit-exam context (remaining failed course) and graduation plan, loaded TOGETHER so the right side opens
 * complete instead of filling in piece by piece. Loaded for the request that is open (and, for the first view, by the page together
 * with its list): nothing is fetched in the background for the other requests.
 */
export function loadExitExamDetails(r, isCoordinator) {
  const studentId = r?.student?._id;
  if (!studentId) return Promise.resolve(null);
  const studentCode = r.student.student?.studentId;
  return Promise.all([
    fetchExitExam(studentId).catch(() => null), // the request itself still shows
    // the latest submitted or accepted plan (drafts stay private to their Advisor, req 106)
    fetchSubmittedGraduationPlans(isCoordinator && studentCode ? { search: studentCode, limit: 20 } : { limit: 50 })
      .then((res) => (res.items ?? []).find((x) => x.student?._id === studentId) ?? null)
      .catch(() => null),
  ]).then(([context, plan]) => ({ context, plan }));
}

const dateTime = (d) =>
  d
    ? new Date(d).toLocaleString("en-GB", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" })
    : "—";

/**
 * MODULE 10, reqs 108-109: one exit-exam request in the triage view. The request comes from the list row; the
 * student's exit-exam status (their remaining failed course) is loaded for context. The Coordinator approves or
 * rejects a pending one with a required reply; an Advisor sees their request read-only.
 */
export default function ExitExamTriage({ request: r, isCoordinator, onDecided }) {
  const backLink = useBackLink("Exit exams"); // the profile's breadcrumb returns here
  const { user } = useAuth();
  const toast = useToast();
  const [note, setNote] = useState("");
  const [confirm, setConfirm] = useState(null); // 'Approved' | 'Rejected'
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState(""); // the server refused: the red box
  const [noteError, setNoteError] = useState(""); // the reply is missing: under the reply field

  const studentId = r?.student?._id;
  const studentCode = r?.student?.student?.studentId;
  const q = useTriageDetail("exit-exam", r?._id ?? null, () => loadExitExamDetails(r, isCoordinator), { keepPrevious: false }); // its header is this request's, so the old context must not sit under it
  const details = q.data ?? null;
  const context = details?.context ?? null;
  const plan = details?.plan ?? null;

  if (!r) return <TriageMessage error="This request is not in the list on the left. Clear the search or filters to find it." title="Request not found" />;

  // one loader for the whole right side until everything is here, then it opens complete
  if (!q.ready || q.error) return <TriageMessage error={q.error} onRetry={q.retry} />;

  const s = r.student;
  const pending = r.status === "Pending";
  const profileLink = s?._id ? (isCoordinator ? `/students/${s._id}` : `/advising-students/${s._id}`) : null;
  const advisorName = r.advisor?.fullName ?? "the Advisor";
  const advisorIsMe = Boolean(r.advisor?._id) && String(r.advisor._id) === String(user?._id); // an Advisor reading their own request
  const decidedByMe = Boolean(r.decidedBy) && String(r.decidedBy._id) === String(user?._id);

  const ask = (decision) => {
    setActionError("");
    if (!note.trim()) {
      setNoteError("Write a reply to the advisor");
      return;
    }
    setNoteError("");
    setConfirm(decision);
  };

  const submit = async () => {
    setBusy(true);
    try {
      await decideExitExam(s._id, r._id, confirm, note.trim());
      toast(confirm === "Approved" ? "Exit-exam request approved" : "Exit-exam request rejected");
      setConfirm(null);
      onDecided?.();
    } catch (err) {
      const body = err?.response?.data;
      setActionError(Array.isArray(body?.errors) ? body.errors.join(" ") : errorMessage(err));
      setConfirm(null);
    } finally {
      setBusy(false);
    }
  };

  const decision =
    pending &&
    (isCoordinator ? (
      <DecisionBar
        note={note}
        onNote={(v) => {
          setNote(v);
          if (actionError) setActionError("");
          if (noteError) setNoteError("");
        }}
        required
        placeholder={`Reply to ${r.advisor?.fullName ?? "the Advisor"} (required)`}
        error={actionError}
        noteError={noteError}
      >
        <Button onClick={() => ask("Rejected")}>Reject</Button>
        <Button variant="primary" data-triage-approve onClick={() => ask("Approved")}>
          Approve exit exam
        </Button>
      </DecisionBar>
    ) : (
      <DecisionBar hint="Waiting for the Coordinator's decision." />
    ));

  const candidate = context?.candidate;
  const courseName = candidate?.courseCode === r.courseCode ? candidate.courseName : null;
  const eligible = context?.failedRemaining === 1 && candidate?.courseCode === r.courseCode;
  return (
    <>
      <TriageRefreshing active={q.refreshing}>
      <TriageDetail decision={decision}>
        {/* the shared request header: who, the status, View profile, ID · major · semester · sent by whom and when */}
        <RequestHeader
          name={s?.fullName ?? "Student"}
          status={<StatusBadge status={r.status} />}
          profile={profileLink ? { to: profileLink, state: backLink } : null}
          meta={[
            s?.student?.studentId && <span className="ot-mono">{s.student.studentId}</span>,
            s?.student?.major && majorLabel(s.student.major),
            s?.student?.currentSemester && `Semester ${s.student.currentSemester}`,
            `Sent ${dateLabel(r.createdAt)}${isCoordinator ? ` by ${advisorName}` : ""}`,
          ]}
        />

        {/* req 108: the course, and why it can't be placed in the next Winter, Spring or Summer term */}
        <TriageSection title={<span className="m10-ee-title">Request</span>}>
          <dl className="m10-ee">
            <div className="m10-ee__row">
              <dt>Course</dt>
              <dd className="m10-ee__course">
                <span className="ot-mono">{r.courseCode}</span>
                {courseName && <span>{courseName}</span>}
              </dd>
            </div>
            <div className="m10-ee__row">
              <dt>Why it cannot be placed</dt>
              <dd>
                <span className="m10-ee__tag">{REASON_LABELS[r.reasonType] ?? "Not given"}</span>
                <blockquote className="m10-ee__quote">
                  {r.reason ? r.reason : <span className="ot-muted">No explanation was added.</span>}
                  <cite>{advisorIsMe ? "You" : advisorName}</cite>
                </blockquote>
              </dd>
            </div>
            {/* the rule of req 108, checked live while the request waits: exactly one remaining failed course, this one */}
            {pending && context && (
              <div className="m10-ee__row">
                <dt>Eligibility</dt>
                <dd className={eligible ? "m10-ee__check is-ok" : "m10-ee__check is-bad"}>
                  <Icon name={eligible ? "checkCircle" : "alert"} size={16} />
                  {eligible
                    ? `${r.courseCode} is the student's only remaining failed course`
                    : context.failedRemaining === 1 && candidate
                      ? `The only remaining failed course is ${candidate.courseCode}, not ${r.courseCode}`
                      : `The student has ${context.failedRemaining} remaining failed courses (an exit exam needs exactly one)`}
                </dd>
              </div>
            )}
            {/* the full plan lives on the Graduation plans page; here only its status and a link */}
            <div className="m10-ee__row">
              <dt>Graduation plan</dt>
              <dd className="m10-ee__plan">
                {plan ? (
                  <>
                    <StatusBadge status={plan.status} />
                    {/* the full plan opens on the Graduation plans page */}
                    <Button
                      size="sm"
                      variant="ghost"
                      as={Link}
                      to={`/graduation-plans?open=${plan._id}${studentCode ? `&search=${encodeURIComponent(studentCode)}` : ""}`}
                      state={backLink}
                      iconRight="arrowRight"
                      className="m10-ee__planlink"
                    >
                      View plan
                    </Button>
                  </>
                ) : (
                  <span className="ot-muted">None submitted yet</span>
                )}
              </dd>
            </div>
          </dl>
        </TriageSection>

        {/* req 109: the shared decision summary, like the extra-hours requests and graduation plans */}
        {!pending && (
          <>
            <DecisionSummary
              approved={r.status === "Approved"}
              by={r.decidedBy?.fullName}
              byMe={decidedByMe}
              at={dateTime(r.decidedAt)}
              replyLabel={isCoordinator ? `Reply to ${advisorName}` : `Reply from ${r.decidedBy?.fullName ?? "the Coordinator"}`}
              reply={r.coordinatorNotes}
            />
          </>
        )}
      </TriageDetail>
      </TriageRefreshing>

      <DecisionConfirm
        open={confirm !== null}
        onClose={() => setConfirm(null)}
        onConfirm={submit}
        loading={busy}
        tone={confirm === "Approved" ? "primary" : "danger"}
        title={confirm === "Approved" ? `Approve the ${r.courseCode} exit exam?` : `Reject the ${r.courseCode} exit exam?`}
        confirmLabel={confirm === "Approved" ? "Approve" : "Reject"}
      >
        <p style={{ margin: 0 }}>
          {confirm === "Approved"
            ? `${r.courseCode} can stay unassigned in ${s?.fullName ?? "the student"}'s graduation plan.`
            : `${r.courseCode} has to be placed in a term of ${s?.fullName ?? "the student"}'s graduation plan.`}
        </p>
        <p style={{ margin: 0 }} className="ot-muted">
          Your reply: "{note.trim()}"
        </p>
      </DecisionConfirm>
    </>
  );
}
