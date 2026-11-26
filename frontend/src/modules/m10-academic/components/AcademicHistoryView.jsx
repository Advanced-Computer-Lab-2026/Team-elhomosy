import { useEffect } from "react";
import { useSearchParams } from "react-router-dom";
import { Alert, Button, Spinner, EmptyState, DataTable } from "../../../components/ui";
import { useAuth } from "../../../context/AuthContext";
import useStudentRecord from "../useStudentRecord";
import SemesterCards from "./SemesterCards";
import RemainingCourses from "./RemainingCourses";
import MandatoryCandidates from "./MandatoryCandidates";
import GraduationPlanBuilder from "./GraduationPlanBuilder";
import GraduationPlanOverview from "./GraduationPlanOverview";

/**
 * MODULE 10: the staff view of one advising student's academic history (advisor, coordinator), inside the page's sheet.
 *   <AcademicHistoryView studentId={id} staff onLoaded={setHistory} planExtras={<>…</>} />
 * Tabs: Transcript (one term at a time, with its totals and the year's PDF; this is the former Completed + Transcript
 * pair, they showed the same grades) · Current · Remaining · Mandatory candidates (req 61) · Graduation plan and exit exam.
 * planExtras (optional) is shown at the top of the last tab (the bachelor project and the exit exam controls).
 * onLoaded (optional, should be stable, e.g. a useState setter) receives the loaded history, then the whole record
 * from useStudentRecord ({ history, transcripts, sections, current, … }) as a second argument.
 * Without `staff` (the student's own page, studentId="me") the tabs are Transcript, Current, Remaining.
 * remainingPageSize (optional): rows per page on the Remaining tab (RemainingCourses' default, 9, when left out).
 * The open tab is kept in the URL (?tab=transcript|current|remaining|mandatory|plan) and the selected term in ?selected=.
 */

const BASE_TABS = [
  { id: "transcript", label: "Transcript" },
  { id: "current", label: "Current" },
  { id: "remaining", label: "Remaining" },
];
const LEGACY_TABS = { completed: "transcript" }; // old links

function CurrentCourses({ current }) {
  if (!current) return <EmptyState icon="clock" title="No courses in progress" />;
  return (
    <section className="m10-s-sec" aria-label="Current courses">
      <h2 className="m10-s-h2">{current.label}</h2>
      <DataTable
        caption="Current courses"
        rows={current.rows}
        rowKey="courseCode"
        columns={[
          { key: "courseCode", header: "Code", width: 120, render: (r) => <span className="ot-mono">{r.courseCode}</span> },
          { key: "courseName", header: "Course" },
          { key: "creditHours", header: "Credit hours", align: "right", width: 120 },
        ]}
      />
    </section>
  );
}

export default function AcademicHistoryView({ studentId, staff = false, onLoaded, planExtras = null, remainingPageSize }) {
  const record = useStudentRecord(studentId);
  const [searchParams, setSearchParams] = useSearchParams();
  const { user } = useAuth();
  const canBuildPlan = staff && user?.role === "advisor";
  const canViewPlans = staff && ["advisor", "coordinator"].includes(user?.role);

  useEffect(() => {
    if (record.history) onLoaded?.(record.history, record);
  }, [record.history, onLoaded]);

  const setParam = (key, value, fallback) =>
    setSearchParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        if (value && value !== fallback) next.set(key, value);
        else next.delete(key);
        return next;
      },
      { replace: true },
    );

  const tabs = [
    ...BASE_TABS,
    ...(staff ? [{ id: "mandatory", label: "Mandatory candidates" }] : []),
    ...(canViewPlans ? [{ id: "plan", label: "Graduation plan and exit exam" }] : []),
  ];
  const raw = searchParams.get("tab");
  const wanted = LEGACY_TABS[raw] ?? raw;
  const tab = tabs.some((t) => t.id === wanted) ? wanted : "transcript";
  const planView = searchParams.get("planView") === "builder" && canBuildPlan ? "builder" : "overview";

  if (record.loading) return <Spinner />;
  if (record.error) return <Alert tone="danger">{record.error}</Alert>;

  const { history, transcripts, sections, current, mustRetake } = record;

  return (
    <div className="m10-s-view">
      <div className="m10-x-tabs m10-s-tabs" role="tablist" aria-label="Academic history sections">
        {tabs.map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            id={`m10-s-tab-${t.id}`}
            aria-selected={tab === t.id}
            aria-controls={`m10-s-panel-${t.id}`}
            className="m10-x-tabs__tab"
            onClick={() => setParam("tab", t.id, "transcript")}
          >
            {t.label}
          </button>
        ))}
      </div>

      <div className="m10-s-body" role="tabpanel" id={`m10-s-panel-${tab}`} aria-labelledby={`m10-s-tab-${tab}`}>
        {tab === "transcript" && (
          <SemesterCards
            variant="staff"
            sections={sections}
            current={current}
            mustRetake={mustRetake}
            transcripts={transcripts}
            value={searchParams.get("selected")}
            onChange={(id) => setParam("selected", id)}
          />
        )}
        {tab === "current" && <CurrentCourses current={current} />}
        {tab === "remaining" && <RemainingCourses remaining={history.remaining} pageSize={remainingPageSize} />}
        {staff && tab === "mandatory" && <MandatoryCandidates studentId={studentId} />}
        {canViewPlans && tab === "plan" && (
          <div className="ot-col">
            {canBuildPlan && planView === "builder" ? (
              <>
                <div>
                  <Button size="sm" variant="ghost" icon="chevLeft" onClick={() => setParam("planView", "builder", "builder")}>
                    Back to the plan
                  </Button>
                </div>
                <GraduationPlanBuilder history={history} studentId={studentId} />
              </>
            ) : (
              <>
                <GraduationPlanOverview
                  studentId={studentId}
                  history={history}
                  nowLabel={current?.label}
                  onEdit={canBuildPlan ? () => setParam("planView", "builder") : undefined}
                />
                {planExtras}
              </>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
