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
import { decideExitExam, fetchExitExam, requestExitExam } from "../api";

/**
 * MODULE 10, reqs 108 + 109: the advisor requests an exit exam when exactly one failed course remains and cannot be
 * placed in a next term; the coordinator approves or rejects it with a response note.
 * An approved exit exam lets that course stay unassigned in the graduation plan.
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

const textareaStyle = {
  width: "100%",
  minHeight: 90,
  padding: "8px 10px",
  borderRadius: 8,
  border: "1px solid var(--border, #d6dad9)",
  background: "var(--surface, #fff)",
  font: "inherit",
  boxSizing: "border-box",
};

export default function ExitExamCard({ studentId }) {
  const toast = useToast();
  const { user } = useAuth();
  const isAdvisor = user?.role === "advisor";
  const isCoordinator = user?.role === "coordinator";

  const [data, setData] = useState(null);
  const [modal, setModal] = useState(null); // 'request' | 'Approved' | 'Rejected' | null
  const [reasonType, setReasonType] = useState("no_valid_placement");
  const [text, setText] = useState("");
  const [saving, setSaving] = useState(false);
  const [errors, setErrors] = useState([]);

  const load = useCallback(() => {
    fetchExitExam(studentId)
      .then(setData)
      .catch(() => setData(null)); // the card simply stays hidden if it cannot load
  }, [studentId]);
  useEffect(() => {
    load();
  }, [load]);

  if (!data) return null;
  const { request, candidate } = data;

  const open = (kind) => {
    setModal(kind);
    setText("");
    setErrors([]);
  };

  const submit = async () => {
    setSaving(true);
    setErrors([]);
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
    } catch (err) {
      const body = err?.response?.data;
      setErrors(
        err?.response?.status === 422 && Array.isArray(body?.errors)
          ? body.errors
          : [errorMessage(err)],
      );
    } finally {
      setSaving(false);
    }
  };

  const TONE = { Approved: "success", Rejected: "danger", Pending: "warning" };
  const ICON = { Approved: "check", Rejected: "x", Pending: "clock" };

  let body;
  if (!request) {
    body =
      isAdvisor && candidate ? (
        <div className="m10-xe__empty">
          <p className="m10-xe__text">
            {candidate.courseCode} ({candidate.courseName}) is the student's only remaining failed course. If it cannot
            be placed in a next term, request an exit exam.
          </p>
          <Button variant="primary" icon="file" onClick={() => open("request")}>
            Request exit exam
          </Button>
        </div>
      ) : (
        <p className="m10-xe__text is-muted">No exit-exam request.</p>
      );
  } else {
    const tone = TONE[request.status] ?? "neutral";
    body = (
      <>
        <div className="m10-xe__status">
          <span className={`m10-xe__icon is-${tone}`}>
            <Icon name={ICON[request.status] ?? "clock"} size={18} />
          </span>
          <strong className={`m10-xe__word is-${tone}`}>{request.status}</strong>
          <Tag>{request.courseCode}</Tag>
        </div>
        <div className="m10-xe__cols">
          <div>
            <span className="m10-xe__label">Coordinator's response</span>
            <p className="m10-xe__text">
              {request.coordinatorNotes || (request.status === "Pending" ? "Waiting for the Coordinator." : "No note.")}
            </p>
          </div>
          <div>
            <span className="m10-xe__label">Advisor's suggestion</span>
            <p className="m10-xe__text is-small">
              {reasonLabel(request.reasonType) && <b>{reasonLabel(request.reasonType)}. </b>}
              {request.reason || "No explanation."}
            </p>
          </div>
        </div>
        {request.status === "Approved" && (
          <p className="m10-xe__hint">
            {request.courseCode} can stay unassigned in the graduation plan: it is covered by the exit exam.
          </p>
        )}
        {request.status === "Rejected" && isAdvisor && (
          <p className="m10-xe__hint">Place {request.courseCode} in a valid term before submitting the graduation plan.</p>
        )}
        {request.status === "Pending" && isCoordinator && (
          <div className="ot-row" style={{ gap: "var(--space-2)" }}>
            <Button variant="primary" icon="check" onClick={() => open("Approved")}>
              Approve
            </Button>
            <Button variant="danger" icon="x" onClick={() => open("Rejected")}>
              Reject
            </Button>
          </div>
        )}
      </>
    );
  }

  return (
    <>
      <section className="m10-xe" aria-label="Exit exam">
        <span className="m10-gp__label">Exit exam</span>
        {body}
      </section>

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
          <textarea
            style={textareaStyle}
            aria-label={modal === "request" ? "Explanation" : "Response note"}
            placeholder={
              modal === "request" ? "Explain the situation…" : "Response note…"
            }
            value={text}
            onChange={(e) => setText(e.target.value)}
          />
        </div>
      </Modal>
    </>
  );
}
