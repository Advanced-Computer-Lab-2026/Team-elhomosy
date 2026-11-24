import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { useBackLink } from "../../../hooks/useCameFrom";
import {
  Button,
  DecisionBar,
  DecisionConfirm,
  DecisionSummary,
  StatusBadge,
  TriageDetail,
  TriageMessage,
  TriageSection,
  useToast,
} from "../../../components/ui";
import api, { errorMessage } from "../../../api/client";
import { useAuth } from "../../../context/AuthContext";
import { decideGraduationPlan } from "../api";
import { majorLabel } from "../../m05-advisors/utils";
import GraduationRoad, { sortTerms } from "../../m02-notifications/components/GraduationRoad";
import "../../m05-advisors/slot-changes.css"; // the student card shared with the other request pages

const dateLabel = (d) => (d ? new Date(d).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" }) : "—");

/** "Winter 2026/2027": the current term, for the road's "Now" stop (loaded once). */
let currentTermLabel = null;
function useCurrentTermLabel() {
  const [label, setLabel] = useState(currentTermLabel);
  useEffect(() => {
    if (currentTermLabel) return undefined;
    let alive = true;
    api
      .get("/catalogue/terms/current")
      .then(({ data }) => {
        const t = data?.term;
        currentTermLabel = t ? `${t.season} ${t.academicYear}` : "";
        if (alive) setLabel(currentTermLabel);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, []);
  return label;
}

/**
 * MODULE 10, reqs 110-113: one submitted graduation plan in the triage view, laid out like the other request pages:
 *   the student (the same compact card, with a link to their profile), the plan as a road (Now with the student's
 *   exit-exam requests, reqs 108-109 -> every planned term with its courses and hours -> Graduation), and the decision.
 * The Coordinator accepts or rejects a submitted plan with a required reply (req 113): accepting confirms the student
 * can graduate within one year; rejecting returns it to the Advisor as a private draft (req 106). An Advisor sees the
 * plans they submitted, read-only (req 110).
 */
export default function GraduationPlanTriage({ plan: p, isCoordinator, onDecided }) {
  const backLink = useBackLink("Graduation plans"); // the profile's breadcrumb returns here
  const toast = useToast();
  const { user } = useAuth();
  const nowLabel = useCurrentTermLabel();
  const [note, setNote] = useState("");
  const [confirm, setConfirm] = useState(null); // 'Accepted' | 'Rejected'
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState("");

  if (!p) return <TriageMessage error="This plan is not in the list on the left. Clear the search or filters to find it." title="Plan not found" />;

  const s = p.student;
  const pending = p.status === "Submitted";
  const terms = sortTerms(p.terms);
  const advisorName = p.advisor?.fullName ?? "the Advisor";
  const decidedByMe = Boolean(p.decidedBy) && String(p.decidedBy._id) === String(user?._id);
  const profileLink = s?._id ? (isCoordinator ? `/students/${s._id}` : `/advising-students/${s._id}`) : null;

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
      await decideGraduationPlan(p._id, confirm, note.trim());
      toast(confirm === "Accepted" ? "Graduation plan accepted" : "Graduation plan rejected and returned to the advisor as a draft");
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
    (isCoordinator ? (
      <DecisionBar
        note={note}
        onNote={(v) => {
          setNote(v);
          if (actionError) setActionError("");
        }}
        required
        placeholder={`Reply to ${advisorName} (required)`}
        error={actionError}
      >
        <Button onClick={() => ask("Rejected")}>Reject</Button>
        <Button variant="primary" data-triage-approve onClick={() => ask("Accepted")}>
          Accept plan
        </Button>
      </DecisionBar>
    ) : (
      <DecisionBar hint="Waiting for the Coordinator's decision." />
    ));

  return (
    <>
      <TriageDetail
        title={`${s?.fullName ?? "Student"}'s graduation plan`}
        subtitle={[
          isCoordinator ? `sent by ${advisorName}` : null,
          `submitted ${dateLabel(p.submittedAt)}`,
        ]
          .filter(Boolean)
          .join(" · ")}
        status={<StatusBadge status={p.status} />}
        decision={decision}
      >
        {/* the student: the same card as the slot-change, removal and extra-hours requests */}
        {s && (
          <div className="m05-sc-student">
            <div className="m05-sc-student__row">
              <span className="m05-sc-student__text">
                <b>{s.fullName}</b>
                <span>
                  <span className="ot-mono">{s.student?.studentId ?? "—"}</span>
                  {s.student?.major ? ` · ${majorLabel(s.student.major)}` : ""}
                </span>
              </span>
              {profileLink && (
                <Button size="sm" variant="ghost" as={Link} to={profileLink} state={backLink} iconRight="arrowRight" className="m05-sc-student__link">
                  View profile
                </Button>
              )}
            </div>
          </div>
        )}

        {/* req 113: the plan the Coordinator decides on, as the student will see it once accepted (req 114) */}
        <TriageSection>
          {terms.length ? (
            <GraduationRoad
              viewer="staff"
              title="Road to graduation"
              nowLabel={nowLabel}
              exams={p.exitExams ?? []}
              terms={terms.map((t) => ({
                season: t.season,
                year: t.year,
                hours: t.hours ?? null,
                courses: t.courses ?? (t.plannedCourses ?? []).map((code) => ({ code, name: null, creditHours: null })),
              }))}
            />
          ) : (
            <span className="ot-muted">No terms recorded.</span>
          )}
          {pending && isCoordinator && (
            <span className="ot-muted" style={{ fontSize: 13 }}>
              Accepting confirms the student can graduate within one year and shows the plan to the student. Rejecting returns it to{" "}
              {advisorName} as a private draft.
            </span>
          )}
        </TriageSection>

        {/* Accepted (or an older Rejected one): the shared decision summary, like the extra-hours requests */}
        {!pending && (
          <DecisionSummary
            approved={p.status === "Accepted"}
            approvedLabel="Accepted"
            by={p.decidedBy?.fullName}
            byMe={decidedByMe}
            at={dateLabel(p.decidedAt ?? p.updatedAt)}
            // written from the reader's side: the Coordinator wrote it to the Advisor
            replyLabel={isCoordinator ? `Reply to ${advisorName}` : `Reply from ${p.decidedBy?.fullName ?? "the Coordinator"}`}
            reply={p.coordinatorNotes}
          />
        )}
      </TriageDetail>

      <DecisionConfirm
        open={confirm !== null}
        onClose={() => setConfirm(null)}
        onConfirm={submit}
        loading={busy}
        tone={confirm === "Accepted" ? "primary" : "danger"}
        title={confirm === "Accepted" ? "Accept this graduation plan?" : "Reject this graduation plan?"}
        confirmLabel={confirm === "Accepted" ? "Accept plan" : "Reject plan"}
      >
        <p style={{ margin: 0 }}>
          {confirm === "Accepted"
            ? `${s?.fullName ?? "The student"} is expected to graduate within one year with this plan, and will see it.`
            : `The plan goes back to ${advisorName} as a private draft for revision.`}
        </p>
        <p style={{ margin: 0 }} className="ot-muted">
          Your reply: "{note.trim()}"
        </p>
      </DecisionConfirm>
    </>
  );
}
