import React, { useState, useEffect } from "react";
import { useParams } from "react-router-dom";
import { PageHeader } from "../../../components/ui";
import AcademicHistoryView from "../components/AcademicHistoryView";
import EligibilityCards from "../components/EligibilityCards";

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
      <PageHeader title="Academic history" subtitle="Your completed, current and remaining courses." />
      <EligibilityCards eligibility={eligibility} />
      <AcademicHistoryView studentId="me" />
    </>
  );
}
