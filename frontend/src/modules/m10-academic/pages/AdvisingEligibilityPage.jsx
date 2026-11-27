import React, { useState, useEffect } from "react";
import { StatusBadge } from "../../../components/ui";

// TODO: swap this for the same helper AcademicHistoryView uses to call the backend.
// It must send the login token, otherwise the endpoint answers 401.
async function loadEligibility(studentId) {
  const res = await fetch(`/api/academic/${studentId}/eligibility`, {
    credentials: "include",
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok)
    throw new Error(body.message || "Could not load advising eligibility");
  return body;
}

const labelStyle = {
  fontSize: "11px",
  fontWeight: 700,
  textTransform: "uppercase",
  color: "var(--muted)",
};
const listStyle = { margin: "6px 0 0", paddingLeft: "18px", fontSize: "13px" };

function InfoCard({ label, children }) {
  return (
    <div className="ot-card" style={{ padding: "16px" }}>
      <div style={labelStyle}>{label}</div>
      <div style={{ marginTop: "8px" }}>{children}</div>
    </div>
  );
}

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

  if (loading)
    return (
      <div className="ot-card" style={{ padding: "16px" }}>
        Loading advising eligibility…
      </div>
    );
  if (error)
    return (
      <div
        className="ot-card"
        style={{ padding: "16px", color: "var(--danger)" }}
      >
        {error}
      </div>
    );

  const { advisingReasons, creditAllowance, workflowStatus, bachelorProject } =
    data;

  return (
    <div
      style={{
        display: "grid",
        gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))",
        gap: "14px",
      }}
    >
      <InfoCard label="Workflow status">
        <StatusBadge status={workflowStatus} />
      </InfoCard>

      <InfoCard label="Advising reason">
        {advisingReasons.length === 0 ? (
          <div style={{ fontSize: "16px", fontWeight: 700 }}>None</div>
        ) : (
          <ul style={{ ...listStyle, marginTop: 0, fontWeight: 600 }}>
            {advisingReasons.map((r) => (
              <li key={r}>{r}</li>
            ))}
          </ul>
        )}
      </InfoCard>

      <InfoCard label="Credit-hour allowance">
        <div style={{ fontSize: "16px", fontWeight: 700 }}>
          {creditAllowance.hours} credit hours
        </div>
        <div
          style={{ fontSize: "13px", color: "var(--muted)", marginTop: "4px" }}
        >
          {creditAllowance.onProbation
            ? `Standard ${creditAllowance.standardHours} credit hours, reduced by 25% for probation. No increase allowed.`
            : "Standard allowance for this semester."}
        </div>
      </InfoCard>

      <InfoCard label="Bachelor project">
        <div
          style={{
            fontSize: "14px",
            fontWeight: 700,
            color: bachelorProject.eligible
              ? "var(--success)"
              : "var(--danger)",
          }}
        >
          {bachelorProject.status}
        </div>
        {bachelorProject.reasons.length > 0 && (
          <ul style={listStyle}>
            {bachelorProject.reasons.map((r) => (
              <li key={r}>{r}</li>
            ))}
          </ul>
        )}
      </InfoCard>
    </div>
  );
}
