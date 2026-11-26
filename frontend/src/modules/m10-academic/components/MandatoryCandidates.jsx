import { useEffect, useState } from "react";
import {
  Card,
  DataTable,
  Badge,
  Note,
  Alert,
  EmptyState,
  Button,
  Modal,
  Select,
  Tag,
  useToast,
} from "../../../components/ui";
import { errorMessage } from "../../../api/client";
import { useAuth } from "../../../context/AuthContext";
import { fetchMandatoryCandidates, requestMandatoryRemoval } from "../api";

/**
 * MODULE 10, reqs 61 + 64 (advisors and coordinators): courses the student never passed whose latest
 * attempt was failed or unattended. The advisor can request the removal of a mandatory course with a reason (req 64);
 * the Coordinator decides (req 69). A course with an approved removal is no longer listed.
 * onLoaded (optional, stable) receives the number of candidates, for the tab count.
 */

const REASON_TONE = { Failed: "danger", Unattended: "warning" };

const REMOVAL_REASONS = [
  {
    value: "wrong_designation_makeup",
    label: "Wrongly mandatory: still eligible for a first or second makeup",
  },
  {
    value: "deferral_over_157_hours",
    label: "Deferral: the student completed more than 157 hours",
  },
  {
    value: "deferral_restricted_pair",
    label: "Deferral: restricted CS, Math or Physics courses in the same term",
  },
  { value: "other", label: "Other reason" },
];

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

export default function MandatoryCandidates({ studentId, onLoaded }) {
  const toast = useToast();
  const { user } = useAuth();
  const isAdvisor = user?.role === "advisor";

  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [reloadKey, setReloadKey] = useState(0);

  const [target, setTarget] = useState(null); // the candidate row being removed
  const [reasonType, setReasonType] = useState(REMOVAL_REASONS[0].value);
  const [text, setText] = useState("");
  const [saving, setSaving] = useState(false);
  const [errors, setErrors] = useState([]);

  useEffect(() => {
    let cancelled = false; // ignore an old answer that arrives after a newer request
    setLoading(true);
    setError("");
    fetchMandatoryCandidates(studentId)
      .then((result) => {
        if (cancelled) return;
        setData(result);
        onLoaded?.(result.total);
      })
      .catch((err) => {
        if (!cancelled) setError(errorMessage(err));
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [studentId, onLoaded, reloadKey]);

  const openModal = (row) => {
    setTarget(row);
    setReasonType(REMOVAL_REASONS[0].value);
    setText("");
    setErrors([]);
  };

  const otherShort = reasonType === "other" && text.trim().length < 10; // "Other reason" must be explained (at least 10 characters)

  const send = async () => {
    if (otherShort) {
      setErrors(["Explain why this course should be removed (at least 10 characters)."]);
      return;
    }
    setSaving(true);
    setErrors([]);
    try {
      await requestMandatoryRemoval(studentId, {
        courseCode: target.courseCode,
        reasonType,
        reason: text,
      });
      toast("Removal request sent to the Coordinator");
      setTarget(null);
      setReloadKey((k) => k + 1);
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

  // Req 64: only the student's own advisor can request a removal (the backend also refuses anyone else).
  // Older backends don't send the flag, so treat a missing one as allowed and let the backend decide.
  const canRequest = isAdvisor && data?.canRequestRemoval !== false;
  const notYoursText = data?.advisor?.fullName
    ? `Only ${data.advisor.fullName}, this student's advisor, can request a removal.`
    : "Only this student's own advisor can request a removal.";

  const columns = [
    {
      key: "courseCode",
      header: "Code",
      width: 120,
      render: (r) => <span className="ot-mono">{r.courseCode}</span>,
    },
    { key: "courseName", header: "Course" },
    { key: "creditHours", header: "Credit hours", align: "right", width: 120 },
    {
      key: "reason",
      header: "Reason",
      width: 130,
      render: (r) => (
        <Badge tone={REASON_TONE[r.reason]} dot={false}>
          {r.reason}
        </Badge>
      ),
    },
    { key: "whenLabel", header: "When" },
    {
      key: "removal",
      header: "Removal",
      width: 190,
      render: (r) => {
        if (r.removal?.status === "Pending") return <Tag>Removal pending</Tag>;
        return (
          <div
            className="ot-row"
            style={{ gap: "var(--space-2)", flexWrap: "wrap" }}
          >
            {r.removal?.status === "Rejected" && <Tag>Removal rejected</Tag>}
            {isAdvisor && (
              <Button
                size="sm"
                disabled={!canRequest}
                title={canRequest ? undefined : notYoursText}
                onClick={() => canRequest && openModal(r)}
              >
                Request removal
              </Button>
            )}
          </div>
        );
      },
    },
  ];

  return (
    <Card>
      <div className="ot-col">
        {error && <Alert tone="danger">{error}</Alert>}
        {isAdvisor && data && !canRequest && data.total > 0 && (
          <Alert tone="info" title="You're not this student's advisor">
            {notYoursText} You can still see their mandatory courses.
          </Alert>
        )}
        {!error && (
          <DataTable
            caption="Mandatory-course candidates"
            loading={loading}
            rows={data?.items ?? []}
            rowKey="courseCode"
            columns={columns}
            empty={
              <EmptyState
                icon="checkCircle"
                title="No mandatory-course candidates"
                description="The student has no failed or unattended courses left."
              />
            }
          />
        )}
      </div>

      <Modal
        open={target !== null}
        onClose={() => setTarget(null)}
        title={
          target ? `Request removal of ${target.courseCode}` : "Request removal"
        }
        description="The Coordinator decides. Until then the course stays mandatory."
        width={500}
        footer={
          <>
            <Button variant="ghost" onClick={() => setTarget(null)}>
              Cancel
            </Button>
            <Button
              variant="primary"
              icon="check"
              loading={saving}
              disabled={otherShort}
              onClick={send}
            >
              Send request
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
            label="Reason"
            options={REMOVAL_REASONS}
            value={reasonType}
            onChange={setReasonType}
          />
          <textarea
            style={textareaStyle}
            aria-label={reasonType === "other" ? "Explain the reason" : "Explanation"}
            placeholder="Explain why this course should not be mandatory…"
            value={text}
            onChange={(e) => setText(e.target.value)}
          />
          <Note>
            A second makeup is available only when the student has one or two
            failed courses. The first makeup is always available.
          </Note>
        </div>
      </Modal>
    </Card>
  );
}
