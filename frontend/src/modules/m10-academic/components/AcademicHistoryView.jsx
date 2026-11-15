import { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { Tabs, Alert, Spinner, Card } from "../../../components/ui";
import { errorMessage } from "../../../api/client";
import { useAuth } from "../../../context/AuthContext";
import { fetchHistory } from "../api";
import SummaryCard from "./SummaryCard";
import CompletedCourses from "./CompletedCourses";
import CurrentCourses from "./CurrentCourses";
import RemainingCourses from "./RemainingCourses";
import TranscriptPanel from "./TranscriptPanel";
import MandatoryCandidates from "./MandatoryCandidates";
import GraduationPlanBuilder from "./GraduationPlanBuilder";
import SubmittedGraduationPlans from "./SubmittedGraduationPlans";

/**
 * MODULE 10: the body shared by the student page and the staff page.
 *   <AcademicHistoryView studentId="me" />                             advising student
 *   <AcademicHistoryView studentId={id} staff onLoaded={setStudent} /> advisor / coordinator
 * onLoaded (optional, should be stable, e.g. a useState setter) receives the loaded history.
 * The open tab is kept in the URL (?tab=), so a refresh keeps it and other query params survive.
 * staff adds the "Mandatory candidates" tab (req 61); students never get it, so its API is never called for them.
 * Advisors and coordinators get the "Graduation plan" tab (reqs 103, 110-113).
 */

const TAB_IDS = ["completed", "current", "remaining", "transcript"];
const STAFF_TAB_IDS = [...TAB_IDS, "mandatory"];

export default function AcademicHistoryView({
  studentId,
  staff = false,
  onLoaded,
  hideTranscript = false, // the student's Academics hub shows the transcript as its own tab
}) {
  const [history, setHistory] = useState(null);
  const [mandatoryCount, setMandatoryCount] = useState(null); // known once the tab has been opened
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [searchParams, setSearchParams] = useSearchParams();
  const { user } = useAuth();
  const canBuildPlan = staff && user?.role === "advisor";
  const canViewPlans =
    staff && ["advisor", "coordinator"].includes(user?.role);

  useEffect(() => {
    let cancelled = false; // ignore an old answer that arrives after a newer request
    setLoading(true);
    setError("");
    setMandatoryCount(null);
    fetchHistory(studentId)
      .then((data) => {
        if (cancelled) return;
        setHistory(data);
        onLoaded?.(data);
      })
      .catch((err) => {
        if (!cancelled) setError(errorMessage(err));
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [studentId, onLoaded]);

  const tabParam = searchParams.get("tab");
  const tabIds = staff
    ? canViewPlans
      ? [...STAFF_TAB_IDS, "plan"]
      : STAFF_TAB_IDS
    : hideTranscript
      ? TAB_IDS.filter((t) => t !== "transcript")
      : TAB_IDS;
  const tab = tabIds.includes(tabParam) ? tabParam : tabIds[0];
  const setTab = (id) =>
    setSearchParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        next.set("tab", id);
        return next;
      },
      { replace: true },
    );
  const planView =
    searchParams.get("planView") === "submitted" || !canBuildPlan
      ? "submitted"
      : "builder";
  const setPlanView = (id) =>
    setSearchParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        next.set("tab", "plan");
        next.set("planView", id);
        return next;
      },
      { replace: true },
    );

  if (loading) {
    return (
      <Card>
        <Spinner />
      </Card>
    );
  }
  if (error) return <Alert tone="danger">{error}</Alert>;
  if (!history) return null;

  const { student, completed, current, remaining, transcriptYears } = history;
  const tabs = [
    {
      id: "completed",
      label: "Completed",
      icon: "checkCircle",
      count: completed.length,
    },
    { id: "current", label: "Current", icon: "clock", count: current.length },
    {
      id: "remaining",
      label: "Remaining",
      icon: "book",
      count: remaining.declared ? remaining.items.length : undefined,
    },
    ...(hideTranscript ? [] : [{ id: "transcript", label: "Transcript", icon: "file" }]),
  ];
  if (staff)
    tabs.push({
      id: "mandatory",
      label: "Mandatory candidates",
      icon: "alert",
      count: mandatoryCount ?? undefined,
    });
  if (canViewPlans)
    tabs.push({ id: "plan", label: "Graduation plan", icon: "file" });

  return (
    <div className="ot-col">
      <SummaryCard student={student} />
      <Tabs
        label="Academic history sections"
        tabs={tabs}
        value={tab}
        onChange={setTab}
      />
      {tab === "completed" && <CompletedCourses rows={completed} />}
      {tab === "current" && <CurrentCourses rows={current} />}
      {tab === "remaining" && <RemainingCourses remaining={remaining} />}
      {tab === "transcript" && (
        <TranscriptPanel studentId={studentId} years={transcriptYears} />
      )}
      {staff && tab === "mandatory" && (
        <MandatoryCandidates
          studentId={studentId}
          onLoaded={setMandatoryCount}
        />
      )}
      {canViewPlans && tab === "plan" && (
        <div className="ot-col">
          {canBuildPlan && (
            <Tabs
              label="Graduation plan sections"
              tabs={[
                { id: "builder", label: "Plan builder", icon: "pencil" },
                { id: "submitted", label: "Submitted plans", icon: "file" },
              ]}
              value={planView}
              onChange={setPlanView}
            />
          )}
          {canBuildPlan && planView === "builder" ? (
            <GraduationPlanBuilder history={history} studentId={studentId} />
          ) : (
            <SubmittedGraduationPlans />
          )}
        </div>
      )}
    </div>
  );
}
