import { useCallback, useEffect, useState } from "react";
import { Link, useLocation, useParams, useSearchParams } from "react-router-dom";
import { Alert, BackLink, Button, PageHeader, Spinner } from "../../../components/ui";
import { useAuth } from "../../../context/AuthContext";
import useStudentRecord from "../useStudentRecord";
import { fetchEligibility } from "../api";
import GraduationPlanBuilder from "../components/GraduationPlanBuilder";
import GraduationPlanOverview from "../components/GraduationPlanOverview";
import BachelorProjectControl from "../components/BachelorProjectControl";
import ExitExamCard from "../components/ExitExamCard";
import { GRADUATION_PLAN_SEMESTER } from "../planRules";
import "../academic-record.css";

/**
 * MODULE 10 (reqs 60, 103-109): one advising student's graduation plan AND exit exam on one page, opened from the
 * "Graduation plan" button on the student's page (they used to be a tab of the Academic history, which is only the
 * courses taken, being taken and left). The exit exam is part of the plan: an approved one lets the plan leave the one
 * failed course unassigned (req 107).
 *   /advising-students/:id/graduation-plan   (advisor, coordinator)
 *   /students/:id/graduation-plan            (coordinator)
 * The Advisor builds, saves as a private draft and submits the plan (?planView=builder shows the builder); the
 * Coordinator only reads it here and decides on submitted plans in Decisions > Graduation plans (req 113).
 * Under the plan: the exit exam (request, status and answer), then the bachelor project (req 60).
 */
export default function StudentGraduationPlanPage() {
  const { id } = useParams();
  const { pathname } = useLocation();
  const { user } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const record = useStudentRecord(id);
  const [eligibility, setEligibility] = useState(null);
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    let cancelled = false;
    fetchEligibility(id)
      .then((d) => !cancelled && setEligibility(d))
      .catch(() => !cancelled && setEligibility(null));
    return () => {
      cancelled = true;
    };
  }, [id, reloadKey]);

  const isAdvisor = user?.role === "advisor";
  const parent = pathname.startsWith("/students/") ? `/students/${id}` : `/advising-students/${id}`;
  const setBuilder = (on) =>
    setSearchParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        if (on) next.set("planView", "builder");
        else next.delete("planView");
        return next;
      },
      { replace: true },
    );

  // the builder is done (the plan was submitted, or is no longer a draft): back to the plan overview
  const closeBuilder = useCallback(() => setBuilder(false), [setSearchParams]); // eslint-disable-line react-hooks/exhaustive-deps

  const { history, current } = record;
  const student = history?.student;
  const semester = history?.student?.currentSemester ?? null;
  const canStart = semester == null || semester === GRADUATION_PLAN_SEMESTER; // a plan is made in semester 8
  const first = student?.fullName?.split(" ")[0] ?? "This student";
  const unavailable = canStart
    ? undefined
    : semester > GRADUATION_PLAN_SEMESTER
      ? { title: "Too late to make a plan", text: `${first} is in semester ${semester} and has no plan. Plans are made in semester ${GRADUATION_PLAN_SEMESTER}.` }
      : { title: "Too early to make a plan", text: `${first} is in semester ${semester}. A plan can be made in semester ${GRADUATION_PLAN_SEMESTER}, when three terms are left.` };
  const building = isAdvisor && searchParams.get("planView") === "builder";

  return (
    <div className="m10-s-sheet">
      <div className="ot-backhead">
        {/* in the builder the one back link goes back to the plan; otherwise to the student */}
        {building ? (
          <Link className="ot-backlink" to={pathname}>
            <span aria-hidden="true">←</span> Back to the plan
          </Link>
        ) : (
          <BackLink to={parent} label={student?.fullName ?? "Student"} />
        )}
        <PageHeader
          title="Graduation Plan and Exit Exam"
          subtitle={isAdvisor ? undefined : "Read-only. Submitted plans and exit-exam requests are decided under Decisions."}
          actions={
            !isAdvisor && student?.studentId ? (
              <>
                <Button as={Link} to={`/graduation-plans?search=${encodeURIComponent(student.studentId)}`} variant="secondary" icon="grad">
                  Graduation plans
                </Button>
                <Button as={Link} to={`/exit-exams?search=${encodeURIComponent(student.studentId)}`} variant="secondary" icon="file">
                  Exit exams
                </Button>
              </>
            ) : undefined
          }
        />
      </div>

      {record.loading && <Spinner />}
      {record.error && <Alert tone="danger">{record.error}</Alert>}

      {history && (
        <div className="ot-col">
          {building ? (
            <>
              <GraduationPlanBuilder history={history} studentId={id} canStart={canStart} onDone={closeBuilder} />
            </>
          ) : (
            <>
              <GraduationPlanOverview studentId={id} history={history} nowLabel={current?.label} onEdit={isAdvisor ? () => setBuilder(true) : undefined} unavailable={unavailable} />
              <ExitExamCard studentId={id} />
              {eligibility && <BachelorProjectControl studentId={id} eligibility={eligibility} onChanged={() => setReloadKey((k) => k + 1)} />}
            </>
          )}
        </div>
      )}
    </div>
  );
}
