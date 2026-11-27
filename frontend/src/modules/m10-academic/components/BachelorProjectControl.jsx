import { useEffect, useState } from "react";
import {
  Alert,
  Button,
  ConfirmDialog,
  Note,
  Tag,
  useToast,
} from "../../../components/ui";
import api, { errorMessage } from "../../../api/client";
import "../academic-record.css";

/** Req 60: take the bachelor project out of the student's draft schedule (draft only; same permissions as adding it). */
const removeBachelorProject = (studentId, dryRun = false) =>
  api.delete(`/academic/${studentId}/bachelor-project`, dryRun ? { params: { dryRun: 1 } } : undefined).then((r) => r.data);

/** Req 60: add the bachelor project to the current term's draft. Its season is that term's season (the server decides). */
const addBachelorProject = (studentId) => api.put(`/academic/${studentId}/bachelor-project`).then((r) => r.data);

/** "A", "A and B", "A, B and C" */
const joinCodes = (codes) => (codes.length < 2 ? codes.join("") : `${codes.slice(0, -1).join(", ")} and ${codes.at(-1)}`);

/** "Semester 1-6 courses not completed: A, B" -> { text: "2 semester 1–6 courses not completed", codes: [A, B] } (counts parsed from the reasons). */
function summariseReasons(reasons) {
  return reasons
    .map((r) => {
      const [label, list = ""] = String(r).split(":");
      const codes = list.split(",").map((c) => c.trim()).filter(Boolean);
      if (!codes.length) return null;
      const n = codes.length;
      const l = label.toLowerCase();
      let text;
      if (l.startsWith("semester 1-6")) text = `${n} semester 1–6 ${n === 1 ? "course" : "courses"} not completed`;
      else if (l.startsWith("english")) text = `${n} English ${n === 1 ? "course" : "courses"} not completed`;
      else if (l.startsWith("more than two failed")) text = `More than two failed semester 1–6 courses (${n})`;
      else text = `${label.trim()} (${n})`;
      return { text, codes };
    })
    .filter(Boolean);
}

/**
 * MODULE 10, req 60: add the bachelor project to an eligible student's draft schedule and choose Winter or Spring.
 * eligibility = the response of GET .../eligibility, or the same four fields built from the draft schedule
 *   ({ bachelorEligible, bachelorReasons, hasDraftSchedule, bachelorProjectSeason, student }).
 * onChanged reloads it after a save or a removal.
 * bare: no title and no top rule, padded like a course row, for a page that already draws its own box (Choose courses).
 * hours: the project's credit hours, shown in the row ("Bachelor project · Spring 2026/2027 · 2 h").
 * term: the current term ({ name, season }); read from the server when the page does not pass it. The project is added to THIS term
 *   and takes its season (no Winter / Spring choice); in a Summer term it can't be added.
 * guard(fn): optional; the page may ask something before a change (a Coordinator editing an Advisor's draft).
 */
export default function BachelorProjectControl({
  studentId,
  eligibility,
  onChanged,
  bare = false,
  hours = null,
  term: termProp = null,
  guard = (fn) => fn(),
}) {
  const toast = useToast();
  const [saving, setSaving] = useState(false);
  const [errors, setErrors] = useState([]);
  const [showCodes, setShowCodes] = useState(false);
  const [confirmRemove, setConfirmRemove] = useState(false);
  const [removing, setRemoving] = useState(false);
  const [removeError, setRemoveError] = useState("");
  const [fetchedTerm, setFetchedTerm] = useState(null);
  const term = termProp ?? fetchedTerm;
  useEffect(() => {
    if (termProp) return undefined;
    let alive = true;
    api.get("/catalogue/terms/current").then((r) => alive && setFetchedTerm(r.data.term)).catch(() => {});
    return () => {
      alive = false;
    };
  }, [termProp]);
  const [preview, setPreview] = useState(null); // what a removal will do (the server's dry run): { removedCourses, withdrawnRequests }
  if (!eligibility) return null;

  const {
    bachelorEligible,
    bachelorReasons = [],
    hasDraftSchedule,
    bachelorProjectSeason,
  } = eligibility;

  // Remove: ask the server what would happen first (nothing changes), then list it in the dialog; a refusal is shown there too
  const askRemove = () => {
    setRemoveError("");
    setPreview(null);
    setConfirmRemove(true);
    removeBachelorProject(studentId, true)
      .then(setPreview)
      .catch((err) => setRemoveError(errorMessage(err)));
  };

  const remove = async () => {
    setRemoving(true);
    setRemoveError("");
    try {
      const done = await removeBachelorProject(studentId);
      const courses = done.removedCourses ?? [];
      toast(courses.length ? `Bachelor project removed, with ${joinCodes(courses)}.` : "Bachelor project removed.");
      setConfirmRemove(false);
      onChanged?.();
    } catch (err) {
      setRemoveError(errorMessage(err));
    } finally {
      setRemoving(false);
    }
  };

  // One click adds the project to the current term's schedule; its season is the term's
  const add = () => {
    if (saving) return;
    guard(async () => {
      setSaving(true);
      setErrors([]);
      try {
        const done = await addBachelorProject(studentId);
        const first = String(eligibility.student?.fullName ?? "").trim().split(/\s+/)[0] || "the student";
        toast(`Bachelor project added to ${first}'s ${done.term ?? term?.name ?? ""} schedule.`.replace("  ", " "));
        onChanged?.();
      } catch (err) {
        const data = err?.response?.data;
        setErrors(err?.response?.status === 422 && Array.isArray(data?.errors) ? data.errors : [errorMessage(err)]);
      } finally {
        setSaving(false);
      }
    });
  };
  const termLabel = term?.name ?? bachelorProjectSeason;
  const canAddInTerm = !term || ["Winter", "Spring"].includes(term.season);

  let body;
  if (!bachelorEligible) {
    const summary = summariseReasons(bachelorReasons);
    const first = String(eligibility.student?.fullName ?? "").trim().split(/\s+/)[0] || "The student";
    const undeclared = bachelorReasons.some((r) => /major not declared/i.test(r));
    const codes = summary.flatMap((r) => r.codes);
    body = (
      <div className="m10-bp">
        <p className="m10-bp__sentence">
          {undeclared ? "Declare a major first." : `${first} needs to finish the semester 1-6 courses and the English courses first.`}
        </p>
        {!undeclared && summary.length > 0 && (
          <ul className="m10-bp__lines">
            {summary.map((r) => (
              <li key={r.text}>{r.text}</li>
            ))}
          </ul>
        )}
        {codes.length > 0 && (
          <>
            <button
              type="button"
              className="m10-bp__toggle"
              aria-expanded={showCodes}
              aria-controls="m10-bp-codes"
              onClick={() => setShowCodes((v) => !v)}
            >
              {showCodes ? "Hide courses" : "Show courses"}
            </button>
            {showCodes && (
              <div id="m10-bp-codes" className="m10-bp__codes">
                {[...new Set(codes)].map((c) => (
                  <Tag key={c}>{c}</Tag>
                ))}
              </div>
            )}
          </>
        )}
      </div>
    );
  } else if (!hasDraftSchedule) {
    body = (
      <Note>
        Create this student's draft schedule first, then the bachelor project
        can be added to it.
      </Note>
    );
  } else {
    body = (
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: "var(--space-3)", minHeight: bare ? 44 : undefined }}>
        <div className="ot-row" style={{ gap: "var(--space-2)" }}>
          <span style={{ font: "600 14px var(--font-sans)", color: "var(--text)" }}>
            {bachelorProjectSeason
              ? `${bare ? "" : "Bachelor project · "}${termLabel}${hours != null ? ` · ${hours} h` : ""}`
              : canAddInTerm
                ? `${bare ? "" : "Bachelor project · "}Not added yet`
                : "Can only be added in a Winter or Spring term"}
          </span>
        </div>
        <div className="ot-row" style={{ gap: "var(--space-2)" }}>
          {bachelorProjectSeason ? (
            <Button variant="ghost" onClick={() => guard(askRemove)}>
              Remove
            </Button>
          ) : (
            canAddInTerm && (
              <Button variant="secondary" loading={saving} onClick={add}>
                {termLabel ? `Add to ${termLabel}` : "Add"}
              </Button>
            )
          )}
        </div>
      </div>
    );
  }

  return (
    <>
      {/* a plain section under the exit exam (same look), not a box */}
      <section
        className="m10-xe"
        aria-label="Bachelor project"
        style={bare ? { borderTop: "none", padding: "var(--space-3) var(--space-4)" } : undefined}
      >
        {!bare && (
          <span className="m10-bp__head">
            <span className="m10-gp__label">Bachelor project</span>
            {!bachelorEligible && <Tag>Not eligible</Tag>}
          </span>
        )}
        {body}
        {errors.length > 0 && (
          <Alert tone="danger">
            <ul style={{ margin: 0, paddingLeft: 18 }}>
              {errors.map((e) => (
                <li key={e}>{e}</li>
              ))}
            </ul>
          </Alert>
        )}
      </section>

<<<<<<< Updated upstream
      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title="Add the Bachelor Project"
        description="Choose the term in which the student will take the bachelor project."
        width={460}
        className="m10-bpm"
        footer={
          <>
            <Button variant="ghost" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button
              variant="primary"
              icon="check"
              loading={saving}
              onClick={save}
            >
              Save
            </Button>
          </>
        }
      >
        <div className="m10-bpm__body">
          {errors.length > 0 && (
            <Alert tone="danger">
              <ul style={{ margin: 0, paddingLeft: 18 }}>
                {errors.map((e) => (
                  <li key={e}>{e}</li>
                ))}
              </ul>
            </Alert>
          )}
          <Select
            label="Season"
            options={["Winter", "Spring"]}
            value={season}
            onChange={setSeason}
          />
          <p className="m10-bpm__fine">
            With the project, a student may take up to four other courses: at
            most two core and two humanities. Humanities courses count as extra
            hours and go through the extra hours approval and payment flow.
          </p>
        </div>
      </Modal>
=======
      <ConfirmDialog
        open={confirmRemove}
        onClose={() => !removing && setConfirmRemove(false)}
        onConfirm={remove}
        loading={removing}
        title="Remove the bachelor project?"
        confirmLabel="Remove"
      >
        {removeError ? (
          <Alert tone="danger">{removeError}</Alert>
        ) : !preview ? (
          "Checking…"
        ) : (
          <ul style={{ margin: 0, paddingLeft: 18 }}>
            <li>The bachelor project will be removed.</li>
            {preview.removedCourses?.length > 0 && <li>{`${joinCodes(preview.removedCourses)} will be removed from the draft.`}</li>}
            {preview.withdrawnRequests?.map((ref) => (
              <li key={ref}>{`Request ${ref} will be withdrawn.`}</li>
            ))}
          </ul>
        )}
      </ConfirmDialog>
>>>>>>> Stashed changes
    </>
  );
}
