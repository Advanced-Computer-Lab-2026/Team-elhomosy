import { useState } from "react";
import {
  Alert,
  Button,
  Modal,
  Note,
  Select,
  Tag,
  useToast,
} from "../../../components/ui";
import { errorMessage } from "../../../api/client";
import { setBachelorProject } from "../api";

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
 * eligibility = the response of GET .../eligibility. onChanged reloads it after a save.
 */
export default function BachelorProjectControl({
  studentId,
  eligibility,
  onChanged,
}) {
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [season, setSeason] = useState("Winter");
  const [saving, setSaving] = useState(false);
  const [errors, setErrors] = useState([]);
  const [showCodes, setShowCodes] = useState(false);
  if (!eligibility) return null;

  const {
    bachelorEligible,
    bachelorReasons = [],
    hasDraftSchedule,
    bachelorProjectSeason,
  } = eligibility;

  const openModal = () => {
    setSeason(bachelorProjectSeason ?? "Winter");
    setErrors([]);
    setOpen(true);
  };

  const save = async () => {
    setSaving(true);
    setErrors([]);
    try {
      await setBachelorProject(studentId, season);
      toast(
        bachelorProjectSeason
          ? "Bachelor project season changed"
          : "Bachelor project added to the schedule",
      );
      setOpen(false);
      onChanged?.();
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
      <div
        className="ot-row"
        style={{
          justifyContent: "space-between",
          flexWrap: "wrap",
          gap: "var(--space-3)",
        }}
      >
        <div className="ot-row" style={{ gap: "var(--space-2)" }}>
          {bachelorProjectSeason ? (
            <Tag>Taken in {bachelorProjectSeason}</Tag>
          ) : (
            <Tag>Not added yet</Tag>
          )}
        </div>
        <Button variant="secondary" icon="check" onClick={openModal}>
          {bachelorProjectSeason ? "Change season" : "Add bachelor project"}
        </Button>
      </div>
    );
  }

  return (
    <>
      {/* a plain section under the exit exam (same look), not a box */}
      <section className="m10-xe" aria-label="Bachelor project">
        <span className="m10-bp__head">
          <span className="m10-gp__label">Bachelor project</span>
          {!bachelorEligible && <Tag>Not eligible</Tag>}
        </span>
        {body}
      </section>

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
    </>
  );
}
