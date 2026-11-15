import React, { useState, useEffect } from "react";
import { Alert, Spinner, Stat, StatusBadge } from "../../../components/ui";

// TODO: swap this for the same helper AcademicHistoryView uses to call the backend.
// It must send the login token, otherwise the endpoint answers 401.
async function loadEligibility(studentId) {
  const res = await fetch(`/api/academic/${studentId}/eligibility`, {
    credentials: "include",
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(body.message || "Could not load advising eligibility");
  return body;
}

/** A student's advising eligibility as one flat row of figures, with the reasons under each one. */
export default function AdvisingEligibilityPanel({ studentId }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError("");
    loadEligibility(studentId)
      .then((d) => !cancelled && setData(d))
      .catch((e) => !cancelled && setError(e.message))
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, [studentId]);

  if (loading) return <Spinner label="Loading advising eligibility…" />;
  if (error) return <Alert tone="danger" title="Could not load the advising eligibility">{error}</Alert>;

  const { advisingReasons, creditAllowance, workflowStatus, bachelorProject } = data;

  return (
    <div className="ot-stats">
      <Stat label="Workflow status" value={<StatusBadge status={workflowStatus} />} />
      <Stat
        label="Advising reason"
        value={
          advisingReasons.length === 0 ? (
            <span className="ot-text-lg">None</span>
          ) : (
            <ul className="ot-bullets ot-text-sm ot-semibold">
              {advisingReasons.map((r) => (
                <li key={r}>{r}</li>
              ))}
            </ul>
          )
        }
      />
      <Stat
        label="Credit-hour allowance"
        value={`${creditAllowance.hours} h`}
        hint={
          creditAllowance.onProbation
            ? `Standard ${creditAllowance.standardHours} h, reduced by 25% for probation. No increase allowed.`
            : "Standard allowance for this semester."
        }
      />
      <Stat
        label="Bachelor project"
        value={<span className={`ot-text-lg ${bachelorProject.eligible ? "ot-success-text" : "ot-danger-text"}`}>{bachelorProject.status}</span>}
        hint={
          bachelorProject.reasons.length > 0 && (
            <ul className="ot-bullets">
              {bachelorProject.reasons.map((r) => (
                <li key={r}>{r}</li>
              ))}
            </ul>
          )
        }
      />
    </div>
  );
}
