import React from "react";
import { StatusBadge } from "../../../components/ui";

const labelStyle = {
  fontSize: "11px",
  fontWeight: 700,
  textTransform: "uppercase",
  color: "var(--muted)",
};

function Card({ label, children }) {
  return (
    <div className="ot-card" style={{ padding: "16px" }}>
      <div style={labelStyle}>{label}</div>
      <div style={{ marginTop: "8px" }}>{children}</div>
    </div>
  );
}

export default function EligibilityCards({ eligibility }) {
  if (!eligibility) return null;
  const {
    workflowStatus,
    advisingReason,
    creditAllowance,
    bachelorEligibility,
    bachelorEligible,
  } = eligibility;

  return (
    <div
      style={{
        display: "grid",
        gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))",
        gap: "14px",
      }}
    >
      <Card label="Workflow status">
        <StatusBadge status={workflowStatus} />
      </Card>
      <Card label="Advising reason">
        <div style={{ fontSize: "16px", fontWeight: 700 }}>
          {advisingReason}
        </div>
      </Card>
      <Card label="Credit-hour allowance">
        <div style={{ fontSize: "16px", fontWeight: 700 }}>
          {creditAllowance} credit hours
        </div>
      </Card>
      <Card label="Bachelor project">
        <div
          style={{
            fontSize: "14px",
            fontWeight: 700,
            color: bachelorEligible ? "var(--success)" : "var(--danger)",
          }}
        >
          {bachelorEligibility}
        </div>
      </Card>
    </div>
  );
}
