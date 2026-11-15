import { useState } from "react";
import { Link } from "react-router-dom";
import {
  Button,
  DecisionBar,
  DecisionConfirm,
  KeyValue,
  StatusBadge,
  TriageDetail,
  TriageMessage,
  TriageSection,
  useToast,
} from "../../../components/ui";
import { errorMessage } from "../../../api/client";
import { decideGraduationPlan } from "../api";

const SEASON_ORDER = { Winter: 0, Spring: 1, Summer: 2 };
const dateLabel = (d) => (d ? new Date(d).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" }) : "—");

/** Terms in time order: by academic year, then Winter, Spring, Summer. */
const sortTerms = (terms = []) =>
  [...terms].sort((a, b) => String(a.year).localeCompare(String(b.year)) || (SEASON_ORDER[a.season] ?? 9) - (SEASON_ORDER[b.season] ?? 9));

/**
 * MODULE 10, reqs 110-113: one submitted graduation plan in the triage view: the student, the Advisor and the plan
 * term by term. The Coordinator accepts or rejects a submitted plan with a required reply (rejecting returns it to
 * the Advisor as a draft); an Advisor sees their plan read-only.
 */
export default function GraduationPlanTriage({ plan: p, isCoordinator, onDecided }) {
  const toast = useToast();
  const [note, setNote] = useState("");
  const [confirm, setConfirm] = useState(null); // 'Accepted' | 'Rejected'
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState("");

  if (!p) return <TriageMessage error="This plan is not in the list on the left. Clear the search or filters to find it." title="Plan not found" />;

  const s = p.student;
  const pending = p.status === "Submitted";
  const terms = sortTerms(p.terms);
  const courseCount = terms.reduce((n, t) => n + (t.plannedCourses?.length ?? 0), 0);
  const academicLink = s?._id ? (isCoordinator ? `/students/${s._id}/academic-history` : `/advising-students/${s._id}/academic-history`) : null;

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
        placeholder={`Reply to ${p.advisor?.fullName ?? "the Advisor"} (required)`}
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
        crumb={`Graduation plans / ${s?.fullName ?? "Plan"}`}
        title={`${s?.fullName ?? "Student"}'s graduation plan`}
        subtitle={`${terms.length} ${terms.length === 1 ? "term" : "terms"} · ${courseCount} ${courseCount === 1 ? "course" : "courses"} · submitted ${dateLabel(p.submittedAt)}`}
        status={<StatusBadge status={p.status} />}
        decision={decision}
      >
        <TriageSection title="Plan, term by term">
          {terms.length ? (
            <div className="ot-tri-terms">
              {terms.map((t) => (
                <div key={`${t.season}-${t.year}`} className="ot-tri-term">
                  <span className="ot-tri-term__name">
                    {t.season} {t.year}
                  </span>
                  <span className="ot-tri-term__courses">
                    {t.plannedCourses?.length ? (
                      t.plannedCourses.map((code) => (
                        <span key={code} className="ot-tri-chip">
                          {code}
                        </span>
                      ))
                    ) : (
                      <span className="ot-muted">No courses</span>
                    )}
                  </span>
                </div>
              ))}
            </div>
          ) : (
            <span className="ot-muted">No terms recorded.</span>
          )}
          {pending && isCoordinator && (
            <span className="ot-muted" style={{ fontSize: 13 }}>
              Accepting confirms the student is expected to graduate within one year. Rejecting returns the plan to the Advisor as a private draft.
            </span>
          )}
        </TriageSection>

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
          <div className="ot-tri-panel ot-tri-facts">
            <KeyValue label="Name" value={s?.fullName ?? "—"} />
            <KeyValue label="Student ID" value={<span className="ot-mono">{s?.student?.studentId ?? "—"}</span>} />
            <KeyValue label="Major" value={s?.student?.major ?? "—"} />
            <KeyValue label="Advisor" value={p.advisor?.fullName ?? "—"} />
            {!pending && <KeyValue label="Last updated" value={dateLabel(p.updatedAt)} />}
          </div>
        </TriageSection>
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
            ? `${s?.fullName ?? "The student"} is expected to graduate within one year with this plan.`
            : `The plan goes back to ${p.advisor?.fullName ?? "the Advisor"} as a private draft for revision.`}
        </p>
        <p style={{ margin: 0 }} className="ot-muted">
          Your reply: "{note.trim()}"
        </p>
      </DecisionConfirm>
    </>
  );
}
