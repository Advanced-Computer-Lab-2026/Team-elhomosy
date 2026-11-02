import React, { useState, useEffect } from "react";
import { useParams } from "react-router-dom";
import { PageHeader, StatusBadge } from "../../../components/ui";
// CRITICAL: This was missing, causing the white screen crash
import AcademicHistoryView from "../components/AcademicHistoryView";

export default function AcademicHistoryPage() {
  const { id } = useParams();
  const [eligibility, setEligibility] = useState(null);

  useEffect(() => {
    if (!id) return;

    fetch(`/api/academic/${id}/eligibility`)
      .then((res) => {
        if (!res.ok) throw new Error("Fetch failed");
        return res.json();
      })
      .then((data) => setEligibility(data))
      .catch((err) => console.error(err));
  }, [id]);

  return (
    <>
      <PageHeader
        title="Academic history"
        subtitle="Your completed, current and remaining courses"
      />

      {eligibility && (
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(4, 1fr)",
            gap: "14px",
            marginBottom: "24px",
          }}
        >
          <div className="ot-card" style={{ padding: "16px" }}>
            <div
              style={{
                fontSize: "11px",
                fontWeight: 700,
                textTransform: "uppercase",
                color: "var(--muted)",
              }}
            >
              Workflow status
            </div>
            <div style={{ marginTop: "8px" }}>
              <StatusBadge status={eligibility.workflowStatus} />
            </div>
          </div>
          <div className="ot-card" style={{ padding: "16px" }}>
            <div
              style={{
                fontSize: "11px",
                fontWeight: 700,
                textTransform: "uppercase",
                color: "var(--muted)",
              }}
            >
              Advising Reason
            </div>
            <div
              style={{ fontSize: "16px", fontWeight: 700, marginTop: "8px" }}
            >
              {eligibility.advisingReason}
            </div>
          </div>
          <div className="ot-card" style={{ padding: "16px" }}>
            <div
              style={{
                fontSize: "11px",
                fontWeight: 700,
                textTransform: "uppercase",
                color: "var(--muted)",
              }}
            >
              Credit Allowance
            </div>
            <div
              style={{ fontSize: "16px", fontWeight: 700, marginTop: "8px" }}
            >
              {eligibility.creditAllowance} hrs
            </div>
          </div>
          <div className="ot-card" style={{ padding: "16px" }}>
            <div
              style={{
                fontSize: "11px",
                fontWeight: 700,
                textTransform: "uppercase",
                color: "var(--muted)",
              }}
            >
              Bachelor Project
            </div>
            <div
              style={{
                fontSize: "14px",
                fontWeight: 700,
                marginTop: "8px",
                color:
                  eligibility.bachelorEligibility === "Eligible"
                    ? "var(--success)"
                    : "var(--danger)",
              }}
            >
              {eligibility.bachelorEligibility}
            </div>
          </div>
        </div>
      )}

      <AcademicHistoryView studentId="me" />
    </>
  );
}
