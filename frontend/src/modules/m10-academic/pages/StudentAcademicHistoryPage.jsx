import { useEffect, useState } from "react";
import {
  Navigate,
  useLocation,
  useParams,
  useSearchParams,
} from "react-router-dom";
import { PageHeader } from "../../../components/ui";
import { useAuth } from "../../../context/AuthContext";
import AcademicHistoryView from "../components/AcademicHistoryView";
import EligibilityCards from "../components/EligibilityCards";
import BachelorProjectControl from "../components/BachelorProjectControl";
import { fetchEligibility } from "../api";
import ExitExamCard from "../components/ExitExamCard";
/**
 * MODULE 10 (reqs 54, 55, 56, 59, 60, 61, 103, 106): an advising student's academic history, for advisors and coordinators.
 *   /advising-students/:id/academic-history   (link from Module 5's student page; advisor, coordinator)
 *   /students/:id/academic-history            (link from Module 4's student page; coordinator)
 * The path decides the breadcrumb, so it leads back to the page the user came from (no browser back button
 * needed) and the sidebar highlights the matching section.
 * Old Module 4 links (/advising-students/:id/academic-history?from=students) are redirected to the /students
 * URL for coordinators. Advisors cannot open /students/..., so they are never redirected.
 */

function backTrail(underStudents, id) {
  return underStudents
    ? {
        list: { label: "Students", to: "/students" },
        details: `/students/${id}`,
      }
    : {
        list: { label: "Advising students", to: "/advising-students" },
        details: `/advising-students/${id}`,
      };
}

export default function StudentAcademicHistoryPage() {
  const { id } = useParams();
  const { pathname } = useLocation();
  const [searchParams] = useSearchParams();
  const { user } = useAuth();
  const [history, setHistory] = useState(null);
  const [eligibility, setEligibility] = useState(null);
  const [eligibilityError, setEligibilityError] = useState("");
  const [reloadKey, setReloadKey] = useState(0);

  // Req 59: advising reason, credit-hour allowance, workflow status, bachelor-project eligibility.
  useEffect(() => {
    let cancelled = false;
    setEligibilityError("");
    fetchEligibility(id)
      .then((d) => !cancelled && setEligibility(d))
      .catch(
        (e) =>
          !cancelled &&
          setEligibilityError(
            e.message || "Could not load advising eligibility",
          ),
      );
    return () => {
      cancelled = true;
    };
  }, [id, reloadKey]);

  const underStudents = pathname.startsWith("/students/");

  if (
    !underStudents &&
    searchParams.get("from") === "students" &&
    user?.role === "coordinator"
  ) {
    const tab = searchParams.get("tab");
    return (
      <Navigate
        replace
        to={`/students/${id}/academic-history${tab ? `?tab=${encodeURIComponent(tab)}` : ""}`}
      />
    );
  }

  const student = history?.student;
  const trail = backTrail(underStudents, id);

  return (
    <>
      <PageHeader
        title="Academic history"
        subtitle={
          student ? `${student.fullName} · ${student.studentId}` : undefined
        }
        breadcrumbs={[
          trail.list,
          { label: student?.fullName ?? "Student", to: trail.details },
          { label: "Academic history" },
        ]}
      />
      {eligibilityError && (
        <div
          className="ot-card"
          style={{
            padding: "16px",
            color: "var(--danger)",
            marginBottom: "16px",
          }}
        >
          {eligibilityError}
        </div>
      )}
      {eligibility && (
        <div className="ot-col" style={{ marginBottom: "16px" }}>
          <EligibilityCards eligibility={eligibility} />
          <BachelorProjectControl
            studentId={id}
            eligibility={eligibility}
            onChanged={() => setReloadKey((k) => k + 1)}
          />
          <BachelorProjectControl
            studentId={id}
            eligibility={eligibility}
            onChanged={() => setReloadKey((k) => k + 1)}
          />
          <ExitExamCard studentId={id} />
        </div>
      )}

      <AcademicHistoryView studentId={id} staff onLoaded={setHistory} />
    </>
  );
}
