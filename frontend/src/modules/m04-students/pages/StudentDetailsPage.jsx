import React, { useState, useEffect, useCallback } from "react";
import { useParams, useNavigate, Link } from "react-router-dom";
import {
  PageHeader,
  Button,
  Card,
  CardHeader,
  KeyValue,
  Tag,
  Badge,
  StatusBadge,
  DataTable,
  EmptyState,
  Alert,
  Spinner,
} from "../../../components/ui";
import { useAuth } from "../../../context/AuthContext";
import AssignAdvisorModal from "../../m05-advisors/components/AssignAdvisorModal";

export default function StudentDetailsPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { user } = useAuth();

  const [student, setStudent] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [assigning, setAssigning] = useState(false);

  const loadStudent = useCallback(() => {
    setLoading(true);
    setError("");

    fetch(`/api/students/${id}`)
      .then((res) => {
        if (!res.ok) throw new Error("Student not found or failed to load");
        return res.json();
      })
      .then((data) => {
        // Safely normalize nested MongoDB records
        const s = data.student || {};
        const typeVal = data.studentType || s.studentType || "Normal";

        // CRITICAL FIX: Safe extraction of advisor object to prevent React child rendering crashes
        let advisorName = null;
        let advisorEmail = null;
        let advisorId = null;

        const rawAdv = data.assignedAdvisor || s.assignedAdvisor;
        if (rawAdv) {
          if (typeof rawAdv === "string") {
            advisorName = rawAdv;
          } else {
            advisorName = rawAdv.fullName || rawAdv.name;
            advisorEmail = rawAdv.email || rawAdv.gucEmail;
            advisorId = rawAdv._id;
          }
        }

        setStudent({
          _id: data._id || id,
          studentId: data.studentId || s.studentId || id,
          fullName:
            data.fullName ||
            data.name ||
            s.fullName ||
            s.name ||
            "Unknown Student",
          gucEmail:
            data.gucEmail ||
            data.email ||
            s.gucEmail ||
            s.email ||
            `${id}@student.guc.edu.eg`,
          studentType:
            typeVal.charAt(0).toUpperCase() + typeVal.slice(1).toLowerCase(),
          major: data.major || s.major || "—",
          faculty: data.faculty || s.faculty || "—",
          currentSemester: data.currentSemester || s.currentSemester || "—",
          gpa:
            data.gpa !== undefined
              ? data.gpa
              : s.gpa !== undefined
                ? s.gpa
                : null,
          academicStanding:
            data.academicStanding || s.academicStanding || "Regular",
          isActive: data.isActive !== false,

          // Workflow / Advising fields
          workflowStatus:
            data.workflowStatus ||
            s.workflowStatus ||
            (typeVal.toLowerCase() === "normal"
              ? "Schedule Assigned"
              : "Not Started"),
          blockingStep: data.blockingStep || s.blockingStep || "None",
          lastUpdate: data.updatedAt || data.lastUpdate || "Just now",
          advisor: advisorName
            ? { _id: advisorId, fullName: advisorName, email: advisorEmail }
            : null,
          advisorHistory: data.advisorHistory || [],
        });
      })
      .catch((err) => setError(err.message))
      .finally(() => setLoading(false));
  }, [id]);

  useEffect(() => {
    loadStudent();
  }, [loadStudent]);

  if (loading)
    return (
      <div
        style={{ padding: "40px", display: "flex", justifyContent: "center" }}
      >
        <Spinner />
      </div>
    );
  if (error || !student) {
    return (
      <div style={{ padding: "24px" }}>
        <Alert tone="danger">{error || "Student not found."}</Alert>
        <Button
          as={Link}
          to="/students"
          icon="arrowLeft"
          style={{ marginTop: "16px" }}
        >
          Back to Directory
        </Button>
      </div>
    );
  }

  const isAdvising = student.studentType === "Advising";
  const isCoordinator = user?.role === "coordinator";
  const crumbs = [
    { label: "Students", to: "/students" },
    { label: student.fullName },
  ];

  return (
    <div
      style={{
        padding: "20px 24px",
        display: "flex",
        flexDirection: "column",
        gap: "24px",
      }}
    >
      <PageHeader
        title={student.fullName}
        breadcrumbs={crumbs}
        subtitle={`${student.studentId} · ${student.gucEmail}`}
        reqs={["9", "10", "14"]}
        actions={
          <>
            {isCoordinator && isAdvising && (
              <Button
                icon={student.advisor ? "swap" : "userPlus"}
                onClick={() => setAssigning(true)}
              >
                {student.advisor ? "Reassign advisor" : "Assign advisor"}
              </Button>
            )}

            {isAdvising && (
              <Button
                icon="sliders"
                as={Link}
                to={`/students/${student.studentId || student._id}/preferences`}
              >
                Preferences
              </Button>
            )}

            {/* Academic History exclusively mapped as an action button per requirements */}
            <Button
              variant="primary"
              icon="grad"
              onClick={() =>
                navigate(
                  `/students/${student.studentId || student._id}/academic-history?from=students`,
                )
              }
            >
              Academic history
            </Button>
          </>
        }
      />

      <Card>
        <CardHeader title="Student Profile" icon="user" />
        <div className="ot-grid ot-grid--4">
          <KeyValue
            label="Student ID"
            value={<span className="ot-mono">{student.studentId}</span>}
          />
          <KeyValue
            label="Type"
            value={<Tag label={student.studentType}>{student.studentType}</Tag>}
          />
          <KeyValue
            label="GUC email"
            value={
              <span style={{ overflowWrap: "anywhere" }}>
                {student.gucEmail}
              </span>
            }
          />
          <KeyValue label="Major" value={student.major} />

          <KeyValue label="Current semester" value={student.currentSemester} />
          <KeyValue
            label="GPA"
            value={student.gpa != null ? Number(student.gpa).toFixed(2) : "—"}
          />
          <KeyValue
            label="Academic standing"
            value={
              <Badge
                tone={
                  student.academicStanding.toLowerCase() === "probation"
                    ? "danger"
                    : "success"
                }
              >
                {student.academicStanding}
              </Badge>
            }
          />
          <KeyValue
            label="Account status"
            value={
              student.isActive ? (
                "Active"
              ) : (
                <Badge tone="neutral">Deactivated</Badge>
              )
            }
          />
        </div>
      </Card>

      <Card>
        <CardHeader title="Workflow Status" icon="gitMerge" />
        <div className="ot-grid ot-grid--4">
          <KeyValue
            label="Workflow status"
            value={<StatusBadge status={student.workflowStatus} />}
          />
          <KeyValue
            label="Blocking step"
            value={!isAdvising ? "—" : student.blockingStep}
          />

          {isAdvising && (
            <>
              <KeyValue
                label="Assigned advisor"
                value={
                  student.advisor ? (
                    student.advisor.fullName
                  ) : (
                    <Badge tone="warning">Unassigned</Badge>
                  )
                }
              />
              <KeyValue
                label="Advisor email"
                value={student.advisor?.email || "—"}
              />
            </>
          )}
        </div>
      </Card>

      {/* Conditionally render Advisor History only for Advising Students */}
      {isAdvising && (
        <Card>
          <CardHeader title="Advisor history" icon="clock" />
          <DataTable
            caption="Advisor history"
            rows={student.advisorHistory}
            columns={[
              {
                key: "date",
                header: "Date",
                render: (h) => h.date || h.createdAt || "—",
              },
              {
                key: "action",
                header: "Action",
                render: (h) => h.action || "Assigned",
              },
              {
                key: "advisor",
                header: "Advisor",
                render: (h) => h.advisorName || h.advisor?.fullName || "—",
              },
              {
                key: "assignedBy",
                header: "Assigned by",
                render: (h) =>
                  h.assignedByName || h.performedBy?.fullName || "—",
              },
            ]}
            empty={
              <EmptyState
                icon="clock"
                title="No advisor history"
                description="Assignments and reassignments will appear here."
              />
            }
          />
        </Card>
      )}

      {isCoordinator && isAdvising && (
        <AssignAdvisorModal
          student={student}
          open={assigning}
          onClose={() => setAssigning(false)}
          onDone={loadStudent}
        />
      )}
    </div>
  );
}
