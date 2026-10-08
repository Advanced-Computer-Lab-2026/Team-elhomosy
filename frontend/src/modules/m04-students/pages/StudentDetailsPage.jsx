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
import WeekGrid from "../../m08-templates/components/WeekGrid";
import api, { errorMessage } from "../../../api/client";
import { useAuth } from "../../../context/AuthContext";
import AssignAdvisorModal from "../../m05-advisors/components/AssignAdvisorModal";

export default function StudentDetailsPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { user } = useAuth();

  const [student, setStudent] = useState(null);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState("Overview");
  const [scheduleData, setScheduleData] = useState(null);
  const [scheduleLoading, setScheduleLoading] = useState(false);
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
    if (activeTab === "Schedule" && student) {
      async function fetchSchedule() {
        setScheduleLoading(true);
        try {
          const { data } = await api.get(`/schedules/student/${student._id || id}`);
          setScheduleData(data.data);
        } catch (err) {
          console.error("Error fetching student schedule:", err);
        } finally {
          setScheduleLoading(false);
        }
      }
      fetchSchedule();
    }
  }, [activeTab, student, id]);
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

  // Map backend schedule data to WeekGrid format
  const GUC_SLOTS = [
    { slot: 1, start: '08:00', end: '10:00' },
    { slot: 2, start: '10:00', end: '12:00' },
    { slot: 3, start: '12:00', end: '14:00' },
    { slot: 4, start: '14:00', end: '16:00' },
    { slot: 5, start: '16:00', end: '18:00' },
  ];

  const finalSessions = scheduleData?.courses.flatMap((course, courseIdx) =>
    course.slots.map(slot => {
      const slotConfig = GUC_SLOTS[slot.slot - 1] || GUC_SLOTS[0];
      return {
        day: slot.day,
        startTime: slotConfig.start,
        endTime: slotConfig.end,
        room: slot.room,
        code: course.courseCode,
        type: slot.type,
        color: courseIdx % 5,
      };
    })
  ) || [];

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

      {activeTab === "Schedule" && (
        <div className="ot-card" style={{ padding: "24px" }}>
          {scheduleLoading ? (
            <div className="ot-loading">Loading schedule...</div>
          ) : scheduleData ? (
            <div className="ot-schedule-container">
              <WeekGrid sessions={finalSessions} showRooms />
            </div>
          ) : (
            <div
              style={{
                padding: "48px",
                textAlign: "center",
                color: "var(--muted)",
              }}
            >
              <div
                style={{
                  fontWeight: 600,
                  fontSize: "16px",
                  color: "var(--text)",
                  marginBottom: "8px",
                }}
              >
                No Schedule Available
              </div>
              {student.studentType === "Advising"
                ? "Your advisor hasn't finished your schedule yet."
                : "You haven't been assigned to a schedule group yet."}
            </div>
          )}
        </div>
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
