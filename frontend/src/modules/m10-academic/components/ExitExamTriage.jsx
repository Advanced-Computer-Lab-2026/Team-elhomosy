import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import {
  Button,
  DecisionBar,
  DecisionConfirm,
  KeyValue,
  Note,
  Quote,
  StatusBadge,
  TriageDetail,
  TriageMessage,
  TriageSection,
  useToast,
} from "../../../components/ui";
import { errorMessage } from "../../../api/client";
import { decideExitExam, fetchExitExam } from "../api";

const REASON_LABELS = {
  not_offered: "The course is not offered in the next terms",
  no_valid_placement: "No valid placement remains before graduation",
};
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
  const toast = useToast();
  const [context, setContext] = useState(null);
  const [note, setNote] = useState("");
  const [confirm, setConfirm] = useState(null); // 'Approved' | 'Rejected'
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState("");

  const studentId = r?.student?._id;
  useEffect(() => {
    if (!studentId) return undefined;
    let alive = true;
    fetchExitExam(studentId)
      .then((res) => alive && setContext(res))
      .catch(() => alive && setContext(null)); // the request itself still shows
    return () => {
      alive = false;
    };
  }, [studentId]);

  if (!r) return <TriageMessage error="This request is not in the list on the left. Clear the search or filters to find it." title="Request not found" />;

  const s = r.student;
  const pending = r.status === "Pending";
  const academicLink = s?._id
    ? isCoordinator
      ? `/students/${s._id}/academic-history`
      : `/advising-students/${s._id}/academic-history`
    : null;

  const ask = (decision) => {
    if (!note.trim()) {
      setActionError("Write a reply for the Advisor first. It is required for this decision.");
      return;
    }
    setActionError("");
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
        }}
        required
        placeholder={`Reply to ${r.advisor?.fullName ?? "the Advisor"} (required)`}
        error={actionError}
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
  return (
    <>
      <TriageDetail
        crumb={`Exit exams / ${s?.fullName ?? "Request"}`}
        title={`${r.courseCode} exit exam`}
        subtitle={candidate?.courseCode === r.courseCode ? candidate.courseName : `Requested by ${r.advisor?.fullName ?? "the Advisor"}`}
        status={<StatusBadge status={r.status} />}
        decision={decision}
      >
        <Quote label={`${r.advisor?.fullName ?? "Advisor"}'s explanation`} text={r.reason} emptyText="No explanation was added." />

        <div className="ot-tri-panel ot-tri-facts">
          <KeyValue label="Why it cannot be placed" value={REASON_LABELS[r.reasonType] ?? "—"} />
          <KeyValue label="Course" value={<span className="ot-mono">{r.courseCode}</span>} />
          <KeyValue label="Requested by" value={r.advisor?.fullName ?? "—"} />
          <KeyValue label="Sent" value={dateTime(r.createdAt)} />
        </div>

        <TriageSection
          title="Student"
          aside={
            academicLink && (
              <Button size="sm" variant="ghost" as={Link} to={academicLink} iconRight="arrowRight">
                Academic history
              </Button>
            )
          }
        >
          <div className="ot-tri-panel ot-col">
            <div className="ot-tri-facts">
              <KeyValue label="Name" value={s?.fullName ?? "—"} />
              <KeyValue label="Student ID" value={<span className="ot-mono">{s?.student?.studentId ?? "—"}</span>} />
              {context && <KeyValue label="Failed courses left" value={context.failedRemaining} />}
            </div>
            {context && pending && (
              <span className="ot-muted" style={{ fontSize: 13 }}>
                {context.failedRemaining === 1 && candidate?.courseCode === r.courseCode
                  ? `${r.courseCode} is the student's only remaining failed course. Approving lets it stay unassigned in the graduation plan.`
                  : `An exit exam needs exactly one remaining failed course; the student has ${context.failedRemaining}.`}
              </span>
            )}
          </div>
        </TriageSection>

        {!pending && (
          <TriageSection title="Decision">
            <div className="ot-tri-panel ot-col">
              <div className="ot-tri-facts">
                <KeyValue label="Decided by" value={r.decidedBy?.fullName ?? "—"} />
                <KeyValue label="Decided at" value={dateTime(r.decidedAt)} />
              </div>
              <Quote label="Coordinator's reply" text={r.coordinatorNotes} />
              {r.status === "Approved" && <Note>{r.courseCode} can stay unassigned in the graduation plan: it is covered by the exit exam.</Note>}
              {r.status === "Rejected" && <Note>{r.courseCode} has to be placed in a valid term before the graduation plan is submitted.</Note>}
            </div>
          </TriageSection>
        )}
      </TriageDetail>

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
