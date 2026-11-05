import { useEffect, useMemo, useState } from "react";
import {
  Alert,
  Button,
  Card,
  DataTable,
  EmptyState,
  Note,
  Spinner,
  Tag,
  useToast,
} from "../../../components/ui";
import { errorMessage } from "../../../api/client";
import { createGraduationPlan, fetchGraduationPlan } from "../api";

/**
 * MODULE 10, reqs 103 + 106: the advisor assigns remaining courses to future Winter, Spring or Summer terms.
 * "Save draft" keeps an unfinished plan; "Create plan" needs every rule to hold. Both are saved as a PRIVATE draft
 * that only this advisor can see. The server re-checks every rule; this page only collects the choices.
 */

const SEASON_SEQ = ["Winter", "Spring", "Summer"];
const termIndex = (year, season) =>
  Number(String(year).slice(0, 4)) * 3 + SEASON_SEQ.indexOf(season);
const termFromIndex = (i) => {
  const start = Math.floor(i / 3);
  return { season: SEASON_SEQ[i % 3], year: `${start}/${start + 1}` };
};
const termValue = (t) => `${t.season}|${t.year}`;
const termLabel = (t) => `${t.season} ${t.year}`;
const NEXT_TERMS = 6;

/** The next terms after the latest one on record (in-progress courses first, else the latest completed). */
function nextTerms(history) {
  const rows = [...history.current, ...history.completed].filter((r) =>
    SEASON_SEQ.includes(r.season),
  );
  if (rows.length === 0) return [];
  const latest = Math.max(
    ...rows.map((r) => termIndex(r.academicYear, r.season)),
  );
  return Array.from({ length: NEXT_TERMS }, (_, k) =>
    termFromIndex(latest + 1 + k),
  );
}

const selectStyle = {
  padding: "6px 8px",
  borderRadius: 8,
  border: "1px solid var(--border, #d6dad9)",
  background: "var(--surface, #fff)",
  font: "inherit",
  minWidth: 190,
};

export default function GraduationPlanBuilder({ history, studentId }) {
  const toast = useToast();
  const { remaining } = history;
  const [existing, setExisting] = useState(null); // the newest plan this advisor may see, or null
  const [loadingPlan, setLoadingPlan] = useState(true);
  const [assignment, setAssignment] = useState({}); // planKey -> "Season|Year"
  const [saving, setSaving] = useState(null); // 'draft' | 'full' | null
  const [errors, setErrors] = useState([]);
  const [warnings, setWarnings] = useState([]);
  const [savedNote, setSavedNote] = useState("");

  useEffect(() => {
    let cancelled = false;
    setLoadingPlan(true);
    fetchGraduationPlan(studentId)
      .then(({ plan }) => {
        if (cancelled) return;
        setExisting(plan);
        if (plan?.status === "Draft") {
          const next = {};
          for (const t of plan.terms)
            for (const key of t.plannedCourses)
              next[key] = `${t.season}|${t.year}`;
          setAssignment(next);
        }
      })
      .catch((err) => {
        if (!cancelled) setErrors([errorMessage(err)]);
      })
      .finally(() => {
        if (!cancelled) setLoadingPlan(false);
      });
    return () => {
      cancelled = true;
    };
  }, [studentId]);

  // The next terms, plus any term already used by the saved draft.
  const terms = useMemo(() => {
    const extra =
      existing?.status === "Draft"
        ? existing.terms.map(({ season, year }) => ({ season, year }))
        : [];
    const seen = new Set();
    return [...nextTerms(history), ...extra]
      .filter((t) => !seen.has(termValue(t)) && seen.add(termValue(t)))
      .sort(
        (a, b) => termIndex(a.year, a.season) - termIndex(b.year, b.season),
      );
  }, [history, existing]);

  if (loadingPlan) {
    return (
      <Card>
        <Spinner />
      </Card>
    );
  }
  if (!remaining.declared) {
    return (
      <Card>
        <Note>
          A graduation plan can be created once the student has declared a
          major.
        </Note>
      </Card>
    );
  }
  if (existing && existing.status !== "Draft") {
    return (
      <Card>
        <Note>
          This student's graduation plan is {existing.status.toLowerCase()} and
          can no longer be edited here.
        </Note>
        <div className="ot-col" style={{ marginTop: 12 }}>
          {existing.terms.map((t) => (
            <div key={termValue(t)}>
              <strong>{termLabel(t)}:</strong> {t.plannedCourses.join(", ")}
            </div>
          ))}
        </div>
      </Card>
    );
  }
  if (terms.length === 0) {
    return (
      <Card>
        <Note>
          No term on record for this student yet, so there is no "next term" to
          plan.
        </Note>
      </Card>
    );
  }

  const items = remaining.items;
  const unassigned = items.filter((r) => !assignment[r.planKey]).length;

  const hoursPerTerm = terms
    .map((t) => ({
      term: t,
      hours: items
        .filter((r) => assignment[r.planKey] === termValue(t))
        .reduce((sum, r) => sum + r.creditHours, 0),
    }))
    .filter((x) => x.hours > 0);

  const assign = (planKey, value) => {
    setAssignment((prev) => ({ ...prev, [planKey]: value }));
    setSavedNote("");
  };

  const save = async (draft) => {
    const payload = terms
      .map((t) => ({
        season: t.season,
        year: t.year,
        courses: items
          .filter((r) => assignment[r.planKey] === termValue(t))
          .map((r) => r.planKey),
      }))
      .filter((t) => t.courses.length > 0);
    if (payload.length === 0) {
      setErrors(["Assign at least one course to a term."]);
      return;
    }
    setSaving(draft ? "draft" : "full");
    setErrors([]);
    setWarnings([]);
    setSavedNote("");
    try {
      const result = await createGraduationPlan(studentId, payload, { draft });
      setExisting(result.plan);
      setWarnings(result.warnings ?? []);
      const s = result.summary;
      setSavedNote(
        draft
          ? `Draft saved: ${s.courses} courses planned, ${s.unassigned} still not assigned.`
          : `Plan saved as a private draft: all ${s.courses} remaining courses are assigned.`,
      );
      toast(draft ? "Draft saved" : "Graduation plan saved as a draft");
    } catch (err) {
      const data = err?.response?.data;
      setErrors(
        err?.response?.status === 422 && Array.isArray(data?.errors)
          ? data.errors
          : [errorMessage(err)],
      );
    } finally {
      setSaving(null);
    }
  };

  return (
    <div className="ot-col">
      <Card>
        <Note>
          Assign every remaining course to a future term. Only terms in which
          the course is offered can be chosen. Use <strong>Save draft</strong>{" "}
          to keep an unfinished plan. A draft is visible only to you until it is
          submitted.
        </Note>
        {existing?.status === "Draft" && (
          <div style={{ marginTop: 8 }}>
            <Tag>Private draft, only you can see it</Tag>
          </div>
        )}
      </Card>

      {errors.length > 0 && (
        <Alert tone="danger">
          <strong>The plan is not valid yet:</strong>
          <ul style={{ margin: "6px 0 0", paddingLeft: 18 }}>
            {errors.map((e) => (
              <li key={e}>{e}</li>
            ))}
          </ul>
        </Alert>
      )}
      {savedNote && (
        <Card>
          <Note>{savedNote}</Note>
        </Card>
      )}
      {warnings.length > 0 && (
        <Card>
          <Note>
            <strong>Fix these before submitting:</strong>
            <ul style={{ margin: "6px 0 0", paddingLeft: 18 }}>
              {warnings.map((w) => (
                <li key={w}>{w}</li>
              ))}
            </ul>
          </Note>
        </Card>
      )}

      <Card>
        <DataTable
          caption="Assign remaining courses to terms"
          rows={items}
          rowKey={(r) => r.planKey}
          columns={[
            { key: "semester", header: "Semester", width: 100 },
            {
              key: "courseCode",
              header: "Code",
              width: 120,
              render: (r) => <span className="ot-mono">{r.courseCode}</span>,
            },
            { key: "courseName", header: "Course" },
            {
              key: "creditHours",
              header: "Credit hours",
              align: "right",
              width: 110,
            },
            {
              key: "prerequisites",
              header: "Prerequisites",
              render: (r) =>
                r.prerequisites.length === 0 ? (
                  <span className="ot-muted">None</span>
                ) : (
                  <div className="ot-row" style={{ gap: "var(--space-1)" }}>
                    {r.prerequisites.map((code) => (
                      <Tag key={code}>{code}</Tag>
                    ))}
                  </div>
                ),
            },
            {
              key: "term",
              header: "Term",
              render: (r) => (
                <select
                  style={selectStyle}
                  aria-label={`Term for ${r.courseName}`}
                  value={assignment[r.planKey] ?? ""}
                  onChange={(e) => assign(r.planKey, e.target.value)}
                >
                  <option value="">Not assigned</option>
                  {terms
                    .filter((t) => r.offeringSeasons.includes(t.season))
                    .map((t) => (
                      <option key={termValue(t)} value={termValue(t)}>
                        {termLabel(t)}
                      </option>
                    ))}
                </select>
              ),
            },
          ]}
          empty={<EmptyState icon="checkCircle" title="No remaining courses" />}
        />
      </Card>

      <Card>
        <div
          className="ot-row"
          style={{
            justifyContent: "space-between",
            flexWrap: "wrap",
            gap: "var(--space-3)",
          }}
        >
          <div
            className="ot-row"
            style={{ gap: "var(--space-2)", flexWrap: "wrap" }}
          >
            <Tag>{unassigned} not assigned</Tag>
            {hoursPerTerm.map(({ term, hours }) => (
              <Tag key={termValue(term)}>
                {termLabel(term)}: {hours} hrs
              </Tag>
            ))}
          </div>
          <div className="ot-row" style={{ gap: "var(--space-2)" }}>
            <Button
              icon="file"
              loading={saving === "draft"}
              disabled={saving === "full"}
              onClick={() => save(true)}
            >
              Save draft
            </Button>
            <Button
              variant="primary"
              icon="check"
              loading={saving === "full"}
              disabled={saving === "draft"}
              onClick={() => save(false)}
            >
              Create plan
            </Button>
          </div>
        </div>
      </Card>
    </div>
  );
}
