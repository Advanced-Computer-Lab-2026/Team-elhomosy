import { useMemo, useState } from "react";
import {
  Alert,
  Button,
  Card,
  DataTable,
  EmptyState,
  Note,
  Tag,
  useToast,
} from "../../../components/ui";
import { errorMessage } from "../../../api/client";
import { createGraduationPlan } from "../api";

/**
 * MODULE 10, req 103: the advisor assigns every remaining course to a future Winter, Spring or Summer term.
 * history = the object from the history API (remaining, current, completed). The server re-checks every rule
 * (offering seasons, prerequisites, credit-hour limit, exit exam); this page only collects the choices
 * and shows the server's list of problems.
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
  const terms = useMemo(() => nextTerms(history), [history]);
  const [assignment, setAssignment] = useState({}); // planKey -> "Season|Year"
  const [saving, setSaving] = useState(false);
  const [errors, setErrors] = useState([]);
  const [created, setCreated] = useState(null);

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
  if (created) {
    return (
      <Card>
        <Note>
          Graduation plan saved as a private draft: {created.summary.courses}{" "}
          courses across {created.summary.terms} terms
          {created.summary.exitExamCourse
            ? `, with ${created.summary.exitExamCourse} covered by an approved exit exam`
            : ""}
          .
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

  const assign = (planKey, value) =>
    setAssignment((prev) => ({ ...prev, [planKey]: value }));

  const submit = async () => {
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
    setSaving(true);
    setErrors([]);
    try {
      const result = await createGraduationPlan(studentId, payload);
      setCreated(result);
      toast("Graduation plan saved as a draft");
    } catch (err) {
      const data = err?.response?.data;
      setErrors(
        err?.response?.status === 422 && Array.isArray(data?.errors)
          ? data.errors
          : [errorMessage(err)],
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="ot-col">
      <Card>
        <Note>
          Assign every remaining course to a future term. Only terms in which
          the course is offered can be chosen. The plan is saved as a private
          draft that only you can see.
        </Note>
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
          <Button
            variant="primary"
            icon="check"
            loading={saving}
            onClick={submit}
          >
            Create plan
          </Button>
        </div>
      </Card>
    </div>
  );
}
