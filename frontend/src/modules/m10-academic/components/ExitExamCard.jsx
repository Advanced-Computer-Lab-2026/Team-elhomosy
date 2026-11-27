import { useCallback, useEffect, useState } from "react";
import {
  Alert,
  Button,
  Icon,
  Modal,
  Note,
  Select,
  Tag,
  useToast,
} from "../../../components/ui";
import { errorMessage } from "../../../api/client";
import { useAuth } from "../../../context/AuthContext";
import { toneForStatus } from "../../../config/statusTones";
import { decideExitExam, fetchExitExam, requestExitExam } from "../api";

/**
 * MODULE 10, reqs 108 + 109: the advisor requests an exit exam when exactly one failed course remains and cannot be
 * placed in a next term; the coordinator approves or rejects it with a response note.
 * An approved exit exam lets that course stay unassigned in the graduation plan.
 * Shown as a list of the student's requests: the course and its status on the left, the Coordinator's answer (who and
 * when) on the right, like the student's own Graduation plan page.
 */

const REASONS = [
  {
    value: "not_offered",
    label: "The course is not offered in the next terms",
  },
  {
    value: "no_valid_placement",
    label: "No valid placement remains before graduation",
  },
];
const reasonLabel = (v) => REASONS.find((r) => r.value === v)?.label ?? "";

const TONE = { Approved: toneForStatus("Approved"), Rejected: toneForStatus("Rejected"), Pending: toneForStatus("Pending") };
const ICON = { Approved: "checkCircle", Rejected: "x", Pending: "clock" };

const textareaStyle = {
  width: "100%",
  minHeight: 90,
  padding: "8px 10px",
  borderRadius: 8,
  border: "1px solid var(--border)",
  background: "var(--surface)",
  font: "inherit",
  boxSizing: "border-box",
};

export default function ExitExamCard({ studentId, onChanged, openRequest = 0, modalOnly = false }) {
  const toast = useToast();
  const { user } = useAuth();
  const isAdvisor = user?.role === "advisor";
  const isCoordinator = user?.role === "coordinator";

  const [data, setData] = useState(null);
  const [modal, setModal] = useState(null); // 'request' | 'Approved' | 'Rejected' | null
  const [target, setTarget] = useState(null); // the request an Approve / Reject is for
  const [reasonType, setReasonType] = useState("no_valid_placement");
  const [text, setText] = useState("");
  const [saving, setSaving] = useState(false);
  const [errors, setErrors] = useState([]);
  const [textError, setTextError] = useState(""); // about the note / explanation box: shown under it

  const load = useCallback(() => {
    fetchExitExam(studentId)
      .then(setData)
      .catch(() => setData(null)); // the card simply stays hidden if it cannot load
  }, [studentId]);
  useEffect(() => {
    load();
  }, [load]);

  // the plan builder's "Request exit exam" button opens the same request form
  useEffect(() => {
    if (!openRequest || !data?.candidate) return;
    setTarget(null);
    setModal("request");
    setText("");
    setErrors([]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [openRequest]);

  if (!data) return null;
  const { candidate } = data;
  const requests = data.requests ?? (data.request ? [data.request] : []);
  const request = requests.find((r) => String(r._id) === String(target)) ?? data.request;

  const open = (kind, id = null) => {
    setTarget(id);
    setModal(kind);
    setText("");
    setErrors([]);
    setTextError("");
  };

  const submit = async () => {
    setSaving(true);
    setErrors([]);
    setTextError("");
    try {
      if (modal === "request") {
        await requestExitExam(studentId, {
          courseCode: candidate.courseCode,
          reasonType,
          reason: text,
        });
        toast("Exit-exam request sent to the Coordinator");
      } else {
        await decideExitExam(studentId, request._id, modal, text);
        toast(
          modal === "Approved"
            ? "Exit-exam request approved"
            : "Exit-exam request rejected",
        );
      }
      setModal(null);
      load();
      onChanged?.();
    } catch (err) {
      const body = err?.response?.data;
      // a missing note / explanation is about the text box: shown under it, not in the red box
      if (err?.response?.status === 400 && /note|reason|explain/i.test(errorMessage(err))) {
        setTextError(errorMessage(err));
        return;
      }
      setErrors(
        err?.response?.status === 422 && Array.isArray(body?.errors)
          ? body.errors
          : [errorMessage(err)],
      );
    } finally {
      setSaving(false);
    }
  };

  // the advisor can ask when exactly one failed course remains and no request exists for it yet
  const canAsk = isAdvisor && candidate && !requests.some((r) => r.courseCode === candidate.courseCode);
  const when = (d) => (d ? new Date(d).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" , timeZone: 'Africa/Cairo' }) : "");

  const body = (
    <>
      {canAsk && (
        <div className="m10-xe__empty">
          <p className="m10-xe__text">
            {candidate.courseCode} ({candidate.courseName}) is the student's only remaining failed course. If it cannot
            be placed in a next term, request an exit exam.
          </p>
          <Button variant="primary" icon="file" onClick={() => open("request")}>
            Request exit exam
          </Button>
        </div>
      )}
      {requests.length === 0 && !canAsk && <p className="m10-xe__text is-muted">No exit-exam request.</p>}
      {requests.length > 0 && (
        <ul className="m10-xl">
          {requests.map((r) => {
            const tone = TONE[r.status] ?? "neutral";
            const decided = r.status !== "Pending";
            return (
              <li key={r._id} className="m10-xl__row">
                <div className="m10-xl__course">
                  <b>
                    {r.courseCode}
                    {r.courseName ? ` ${r.courseName}` : ""}
                  </b>
                  <span className={`m10-xl__status is-${tone}`}>
                    <Icon name={ICON[r.status] ?? "clock"} size={15} />
                    {r.status === "Pending" ? "Waiting for the Coordinator" : r.status}
                  </span>
                </div>
                <div className="m10-xl__answer">
                  {decided ? (
                    <>
                      <p className="m10-xl__text">{r.coordinatorNotes || "No note."}</p>
                      <span className="m10-xl__by">
                        {String(r.decidedBy?._id) === String(user?._id) ? "You" : r.decidedBy?.fullName ?? "The Coordinator"}
                        {r.decidedBy?.role === "coordinator" && String(r.decidedBy._id) !== String(user?._id) ? ", Coordinator" : ""}
                        {r.decidedAt ? ` · ${when(r.decidedAt)}` : ""}
                      </span>
                    </>
                  ) : (
                    <p className="m10-xl__text is-muted">
                      {isCoordinator ? "Waiting for your answer." : "No answer yet. You get a notification when the Coordinator decides."}
                    </p>
                  )}
                  {(reasonLabel(r.reasonType) || r.reason) && (
                    <p className="m10-xl__why">
                      <b>Advisor's suggestion: </b>
                      {reasonLabel(r.reasonType) && `${reasonLabel(r.reasonType)}. `}
                      {r.reason || ""}
                    </p>
                  )}
                  {r.status === "Approved" && <p className="m10-xl__why">{r.courseCode} can stay unassigned in the graduation plan: it is covered by the exit exam.</p>}
                  {r.status === "Rejected" && isAdvisor && <p className="m10-xl__why">Place {r.courseCode} in a valid term before submitting the graduation plan.</p>}
                  {r.status === "Pending" && isCoordinator && (
                    <div className="ot-row" style={{ gap: "var(--space-2)", marginTop: 8 }}>
                      <Button variant="primary" icon="check" onClick={() => open("Approved", r._id)}>
                        Approve
                      </Button>
                      <Button variant="danger" icon="x" onClick={() => open("Rejected", r._id)}>
                        Reject
                      </Button>
                    </div>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </>
  );

  return (
    <>
      {/* modalOnly: the plan builder's Exit exam lane shows the status and only needs the request form */}
      {!modalOnly && (
        <section className="m10-xe" aria-label="Exit exam">
          <span className="m10-gp__label">Exit exam</span>
          {body}
        </section>
      )}

      <Modal
        open={modal !== null}
        onClose={() => setModal(null)}
        title={
          modal === "request"
            ? "Request an exit exam"
            : modal === "Approved"
              ? "Approve the exit exam"
              : "Reject the exit exam"
        }
        description={
          modal === "request"
            ? "Explain why the failed course cannot be placed in the next Winter, Spring or Summer term."
            : "Add a response note for the advisor."
        }
        width={480}
        footer={
          <>
            <Button variant="ghost" onClick={() => setModal(null)}>
              Cancel
            </Button>
            <Button
              variant={modal === "Rejected" ? "danger" : "primary"}
              icon="check"
              loading={saving}
              onClick={submit}
            >
              {modal === "request"
                ? "Send request"
                : modal === "Approved"
                  ? "Approve"
                  : "Reject"}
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
          {modal === "request" && (
            <Select
              label="Why can't it be placed?"
              options={REASONS}
              value={reasonType}
              onChange={setReasonType}
            />
          )}
          <div>
            <textarea
              style={textError ? { ...textareaStyle, borderColor: "var(--danger)" } : textareaStyle}
              aria-label={modal === "request" ? "Explanation" : "Response note"}
              aria-invalid={textError ? true : undefined}
              placeholder={
                modal === "request" ? "Explain the situation…" : "Response note…"
              }
              value={text}
              onChange={(e) => {
                setText(e.target.value);
                setTextError("");
              }}
            />
            {textError && (
              <p className="ot-field-error" role="alert">
                {textError}
              </p>
            )}
          </div>
        </div>
      </Modal>
    </>
  );
}
