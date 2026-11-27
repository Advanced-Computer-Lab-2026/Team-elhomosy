import { useEffect, useState } from "react";
import { Alert, Button, EmptyState, Icon, Spinner, StatusBadge, Tooltip } from "../../../components/ui";
import { errorMessage } from "../../../api/client";
import { fetchExitExam, fetchGraduationPlan } from "../api";

/**
 * MODULE 10, reqs 103-107: the student's newest graduation plan as a road, read-only.
 *   Now (the running term) -> 1, 2, 3 … (each planned term, its courses and hours) -> Graduation.
 * The plan comes from GET /academic/:id/graduation-plan (what this user may see: a draft is the advisor's own);
 * the courses are looked up by plan key in history.remaining. The advisor's "Build plan" / "Edit plan" button
 * (onEdit) opens the plan builder. Under the road: the plan's status.
 *   studentId, history (the loaded academic history), nowLabel (the running term's name or undefined), onEdit (advisors)
 */

// A graduation plan always reads Winter, Spring, Summer; the plan graduates after the latest term by date.
const SEASONS = ["Winter", "Spring", "Summer"];
const SHORT = { Winter: "W", Spring: "Sp", Summer: "Su" };
const TONE = { Winter: 2, Spring: 1, Summer: 0 };
const termIndex = (t) => Number(String(t.year).slice(0, 4)) * 3 + SEASONS.indexOf(t.season);
const bySeason = (a, b) => SEASONS.indexOf(a.season) - SEASONS.indexOf(b.season) || String(a.year).localeCompare(String(b.year));
const termLabel = (t) => `${t.season} ${t.year}`;

export default function GraduationPlanOverview({ studentId, history, nowLabel, onEdit, unavailable }) {
  const [plan, setPlan] = useState(undefined); // undefined = loading, null = none
  const [exam, setExam] = useState(null);
  const [error, setError] = useState("");

  useEffect(() => {
    let alive = true;
    setPlan(undefined);
    setError("");
    fetchGraduationPlan(studentId)
      .then((r) => alive && setPlan(r.plan ?? null))
      .catch((err) => alive && setError(errorMessage(err)));
    fetchExitExam(studentId)
      .then((r) => alive && setExam(r))
      .catch(() => {}); // the road still shows without the exit-exam line
    return () => {
      alive = false;
    };
  }, [studentId]);

  if (error) return <Alert tone="danger">{error}</Alert>;
  if (plan === undefined) return <Spinner />;

  const byKey = new Map((history.remaining?.items ?? []).map((i) => [i.planKey, i]));
  const terms = [...(plan?.terms ?? [])].sort(bySeason);
  const latest = terms.reduce((m, x) => (!m || termIndex(x) > termIndex(m) ? x : m), null);
  const request = exam?.request;
  const examLine = request ? `Exit exam ${request.status.toLowerCase()}.` : "No exit-exam request.";

  return (
    <section className="m10-gp" aria-label="Graduation plan">
      <div className="m10-gp__top">
        <span className="m10-gp__label">Graduation plan</span>
        <span className="m10-gp__top-right">
          {plan && <StatusBadge status={plan.status} />}
          {onEdit && (plan || !unavailable) && (plan && plan.status !== "Draft" ? (
            // a submitted or accepted plan is read-only: the button stays focusable and says why on hover / focus
            <Tooltip
              placement="bottom"
              align="end"
              text={
                plan.status === "Submitted"
                  ? "Can't edit: the plan is submitted and waiting for the Coordinator's decision. A submitted plan is read-only."
                  : `Can't edit: the plan is ${plan.status.toLowerCase()}. Only a draft can be edited.`
              }
            >
              <Button size="sm" icon="pencil" className="m10-gp__blocked" aria-disabled="true">
                Open plan builder
              </Button>
            </Tooltip>
          ) : (
            <Button size="sm" icon="pencil" onClick={onEdit}>
              {!plan ? "Build plan" : "Edit plan"}
            </Button>
          ))}
        </span>
      </div>

      {!plan ? (
        <EmptyState
          icon="grad"
          title={unavailable?.title ?? "No graduation plan yet"}
          description={unavailable?.text ?? (onEdit ? "Build one to place every remaining course in a future term." : "The student's advisor has not built a plan yet.")}
        />
      ) : (
        <>
          {plan.status === "Draft" && plan.coordinatorNotes && (
            <Alert tone="warning" title="Coordinator feedback">
              {plan.coordinatorNotes}
            </Alert>
          )}
          <div className="m10-gp__scroll">
            <ol className="m10-gp__road" style={{ gridTemplateColumns: `repeat(${terms.length + 2}, minmax(170px, 1fr))` }}>
              <li className="m10-gp__step is-now">
                <div className="m10-gp__head">
                  <span className="m10-gp__dot is-done">
                    <Icon name="check" size={14} />
                  </span>
                </div>
                <strong>{nowLabel ? `Now · ${nowLabel}` : "Now"}</strong>
                <span className="m10-gp__note">{examLine}</span>
              </li>

              {terms.map((t, i) => {
                const rows = (t.plannedCourses ?? []).map((key) => byKey.get(key) ?? { planKey: key });
                const hours = rows.reduce((n, r) => n + (r.creditHours ?? 0), 0);
                return (
                  <li key={`${t.season}-${t.year}`} className={`m10-gp__step tone-${TONE[t.season] ?? i % 3}`}>
                    <div className="m10-gp__head">
                      <span className="m10-gp__dot" title={t.season}>{SHORT[t.season] ?? i + 1}</span>
                    </div>
                    <strong className="m10-gp__term">
                      {termLabel(t)}
                      <span>{hours} h</span>
                    </strong>
                    <ul className="m10-gp__chips">
                      {rows.map((r) => (
                        <li key={r.planKey} className="m10-gp__chip">
                          {r.courseCode && r.courseCode !== "—" ? (
                            <>
                              <b>
                                {r.courseCode} · {r.creditHours} h
                              </b>
                              <span>{r.courseName}</span>
                            </>
                          ) : (
                            <b>{r.planKey}</b>
                          )}
                        </li>
                      ))}
                    </ul>
                  </li>
                );
              })}

              <li className="m10-gp__step is-end">
                <div className="m10-gp__head">
                  <span className="m10-gp__dot is-end">
                    <Icon name="grad" size={14} />
                  </span>
                </div>
                <strong>Graduation</strong>
                <span className="m10-gp__note">
                  {latest ? `After ${termLabel(latest)}, once every course is passed.` : "Once every course is passed."}
                </span>
              </li>
            </ol>
          </div>
        </>
      )}
    </section>
  );
}
