import React from "react";
import { Stat, StatusBadge } from "../../../components/ui";

/**
 * The student's advising eligibility at a glance: workflow status, advising reason, credit-hour allowance and
 * bachelor-project eligibility, as one flat row of figures (no boxes).
 */
export default function EligibilityCards({ eligibility }) {
  if (!eligibility) return null;
  const { workflowStatus, advisingReason, creditAllowance, bachelorEligibility, bachelorEligible } = eligibility;

  return (
    <div className="ot-stats">
      <Stat label="Workflow status" value={<StatusBadge status={workflowStatus} />} />
      <Stat label="Advising reason" value={<span className="ot-text-lg">{advisingReason}</span>} />
      <Stat label="Credit-hour allowance" value={`${creditAllowance} h`} />
      <Stat
        label="Bachelor project"
        value={<span className={`ot-text-lg ${bachelorEligible || bachelorEligibility === "Eligible" ? "ot-success-text" : "ot-danger-text"}`}>{bachelorEligibility}</span>}
      />
    </div>
  );
}
