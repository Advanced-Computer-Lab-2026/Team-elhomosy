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

  // not eligible yet: nothing to do here, so no box (the reasons are not repeated)
  if (!bachelorEligible) return null;

  let body;
  if (!bachelorEligible) {
    body = (
      <Note>
        Not eligible for the bachelor project yet:
        <ul style={{ margin: "6px 0 0", paddingLeft: 18 }}>
          {bachelorReasons.map((r) => (
            <li key={r}>{r}</li>
          ))}
        </ul>
      </Note>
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
        <span className="m10-gp__label">Bachelor project</span>
        {body}
      </section>

      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title="Add the bachelor project"
        description="Choose the term in which the student will take the bachelor project."
        width={460}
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
        <div className="ot-col">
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
          <Note>
            With the project, a student may take up to four other courses: at
            most two core and two humanities. Humanities courses count as extra
            hours and go through the extra-hours approval and payment flow.
          </Note>
        </div>
      </Modal>
    </>
  );
}
