import { useEffect, useState } from "react";
import {
  Navigate,
  useLocation,
  useParams,
  useSearchParams,
} from "react-router-dom";
import { Alert, BackLink, PageHeader } from "../../../components/ui";
import { useAuth } from "../../../context/AuthContext";
import AcademicHistoryView from "../components/AcademicHistoryView";
import BachelorProjectControl from "../components/BachelorProjectControl";
import { fetchEligibility } from "../api";
import ExitExamCard from "../components/ExitExamCard";
import "../academic-record.css";
/**
 * MODULE 10 (reqs 54, 55, 56, 59, 60, 61, 103, 106): an advising student's academic history, for advisors and coordinators.
 *   /advising-students/:id/academic-history   (link from Module 5's student page; advisor, coordinator)
 *   /students/:id/academic-history            (link from Module 4's student page; coordinator)
 * The path decides the breadcrumb, so it leads back to the page the user came from (no browser back button
 * needed) and the sidebar highlights the matching section.
 * Old Module 4 links (/advising-students/:id/academic-history?from=students) are redirected to the /students
 * URL for coordinators. Advisors cannot open /students/..., so they are never redirected.
 */

/** Level 2: the parent is the student's own page (/students/:id or /advising-students/:id). */
const parentOf = (underStudents, id) => (underStudents ? `/students/${id}` : `/advising-students/${id}`);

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

  const stats = eligibility && (
    <div className="m10-s-stats">
      <div className="m10-s-stat">
        <span>Advising reason</span>
        <strong>{eligibility.advisingReason ?? "—"}</strong>
      </div>
      <div className="m10-s-stat">
        <span>Credit-hour allowance</span>
        <strong>{eligibility.creditAllowance != null ? `${eligibility.creditAllowance} hrs` : "—"}</strong>
      </div>
    </div>
  );

  return (
    <div className="m10-s-sheet">
      <div className="ot-backhead">
        <BackLink to={parentOf(underStudents, id)} label={student?.fullName ?? "Student"} />
        <PageHeader title="Academic history" actions={stats || undefined} />
      </div>
      {eligibilityError && <Alert tone="danger">{eligibilityError}</Alert>}

      <AcademicHistoryView
        studentId={id}
        staff
        onLoaded={setHistory}
        remainingPageSize={6} /* like the student's own page: pages, no page scroll at 1440 x 900 */
        planExtras={
          eligibility && (
            <>
              <ExitExamCard studentId={id} />
              <BachelorProjectControl studentId={id} eligibility={eligibility} onChanged={() => setReloadKey((k) => k + 1)} />
            </>
          )
        }
      />
    </div>
  );
}
