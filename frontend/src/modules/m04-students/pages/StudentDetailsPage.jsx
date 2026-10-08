import React, { useState, useEffect } from "react";
import { useParams, useNavigate } from "react-router-dom";
import { useAuth } from "../../../context/AuthContext";
import {
  PageHeader,
  StatusBadge,
  Tag,
  Avatar,
  Button,
  Icon,
} from "../../../components/ui";
import WeekGrid from "../../m08-templates/components/WeekGrid";
import api, { errorMessage } from "../../../api/client";

export default function StudentDetailsPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { user } = useAuth();

  const [student, setStudent] = useState(null);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState("Overview");
  const [scheduleData, setScheduleData] = useState(null);
  const [scheduleLoading, setScheduleLoading] = useState(false);

  useEffect(() => {
    let isMounted = true;
    setLoading(true);

    fetch(`/api/students/${id}`)
      .then((res) => {
        if (!res.ok) throw new Error("Student not found");
        return res.json();
      })
      .then((data) => {
        if (isMounted) {
          const s = data.student || {};
          const studentTypeVal = data.studentType || s.studentType || "Normal";
          const displayName =
            data.fullName || data.name || s.fullName || s.name || "Student";
          const displayEmail =
            data.gucEmail ||
            data.email ||
            s.gucEmail ||
            s.email ||
            `${id}@student.guc.edu.eg`;
          const displayGpa =
            data.gpa !== undefined
              ? data.gpa
              : s.gpa !== undefined
                ? s.gpa
                : 3.25;

          setStudent({
            ...data,
            fullName: displayName,
            gucEmail: displayEmail,
            studentId: data.studentId || s.studentId || id,
            studentType:
              studentTypeVal.charAt(0).toUpperCase() +
              studentTypeVal.slice(1).toLowerCase(),
            major: data.major || s.major || "CS",
            currentSemester: data.currentSemester || s.currentSemester || 5,
            gpa: displayGpa,
            academicStanding:
              data.academicStanding || s.academicStanding || "Good",
            workflowStatus:
              data.workflowStatus ||
              s.workflowStatus ||
              (studentTypeVal.toLowerCase() === "normal"
                ? "Schedule Assigned"
                : "Not Started"),
            blockingStep: data.blockingStep || s.blockingStep || "None",
            assignedAdvisor:
              data.assignedAdvisor || s.assignedAdvisor || "Unassigned",
            isActive: data.isActive !== false,
          });
          setLoading(false);
        }
      })
      .catch((err) => {
        if (isMounted) {
          console.error(err);
          setLoading(false);
        }
      });

    return () => {
      isMounted = false;
    };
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

  if (loading)
    return <div style={{ padding: "24px" }}>Loading student details...</div>;
  if (!student)
    return <div style={{ padding: "24px" }}>Student not found.</div>;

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
        gap: "14px",
      }}
    >
      <PageHeader
        title="Student Details"
        reqs={["9", "10", "14"]}
        onBack={() => navigate("/students")}
        actions={
          user?.role?.toLowerCase() === "coordinator" &&
          student.studentType === "Advising" ? (
            <Button
              variant="secondary"
              onClick={() =>
                navigate(
                  `/advising-students/${student._id || id}/academic-history?from=students`,
                )
              }
            >
              <Icon name="grad" /> Academic history
            </Button>
          ) : null
        }
      />

      {/* Main Student Header Card */}
      <div
        className="ot-card"
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: "16px" }}>
          <Avatar name={student.fullName} size="lg" />
          <div>
            <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
              <h2 style={{ fontSize: "18px", fontWeight: 700, margin: 0 }}>
                {student.fullName}
              </h2>
              <span
                className="ot-mono"
                style={{
                  fontSize: "13px",
                  background: "var(--surface-alt)",
                  padding: "2px 6px",
                  borderRadius: "4px",
                }}
              >
                {student.studentId}
              </span>
              <Tag label={student.studentType} />
            </div>
            <div
              style={{
                fontSize: "13px",
                color: "var(--muted)",
                marginTop: "4px",
              }}
            >
              {student.gucEmail} • {student.major} • Semester{" "}
              {student.currentSemester}
            </div>
          </div>
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
          <span style={{ fontSize: "13px", fontWeight: 600 }}>
            Account active
          </span>
          <input
            type="checkbox"
            checked={student.isActive}
            readOnly
            title="Module 3 handles this toggle"
            style={{
              width: "18px",
              height: "18px",
              accentColor: "var(--primary)",
              cursor: "not-allowed",
            }}
          />
        </div>
      </div>

      {/* Navigation Tabs */}
      <div
        style={{
          display: "flex",
          gap: "20px",
          borderBottom: "1px solid var(--border)",
          paddingBottom: "8px",
          marginBottom: "8px",
        }}
      >
        {[
          "Overview",
          "Schedule",
          student.studentType === "Advising" ? "Preferences" : null,
        ]
          .filter(Boolean)
          .map((tab) => (
            <button
              key={tab}
              type="button"
              onClick={() => setActiveTab(tab)}
              style={{
                background: "none",
                border: "none",
                padding: "4px 0",
                fontSize: "14px",
                fontWeight: activeTab === tab ? 700 : 500,
                color: activeTab === tab ? "var(--primary)" : "var(--muted)",
                borderBottom:
                  activeTab === tab ? "2px solid var(--primary)" : "none",
                cursor: "pointer",
              }}
            >
              {tab}
            </button>
          ))}
      </div>

      {/* Conditional Tab Content */}
      {activeTab === "Overview" && (
        <div style={{ display: "flex", flexDirection: "column", gap: "14px" }}>
          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(4, 1fr)",
              gap: "14px",
            }}
          >
            <div className="ot-card" style={{ padding: "16px" }}>
              <div
                style={{
                  fontSize: "11px",
                  fontWeight: 700,
                  textTransform: "uppercase",
                  color: "var(--muted)",
                }}
              >
                Workflow status
              </div>
              <div style={{ marginTop: "8px" }}>
                <StatusBadge status={student.workflowStatus} />
              </div>
            </div>
            <div className="ot-card" style={{ padding: "16px" }}>
              <div
                style={{
                  fontSize: "11px",
                  fontWeight: 700,
                  textTransform: "uppercase",
                  color: "var(--muted)",
                }}
              >
                Blocking step
              </div>
              <div
                style={{ fontSize: "16px", fontWeight: 700, marginTop: "8px" }}
              >
                {student.blockingStep}
              </div>
            </div>
            <div className="ot-card" style={{ padding: "16px" }}>
              <div
                style={{
                  fontSize: "11px",
                  fontWeight: 700,
                  textTransform: "uppercase",
                  color: "var(--muted)",
                }}
              >
                Last update
              </div>
              <div
                style={{ fontSize: "16px", fontWeight: 700, marginTop: "8px" }}
              >
                Just now
              </div>
            </div>
            <div className="ot-card" style={{ padding: "16px" }}>
              <div
                style={{
                  fontSize: "11px",
                  fontWeight: 700,
                  textTransform: "uppercase",
                  color: "var(--muted)",
                }}
              >
                GPA / Standing
              </div>
              <div
                style={{ fontSize: "16px", fontWeight: 700, marginTop: "8px" }}
              >
                {Number(student.gpa).toFixed(2)} ({student.academicStanding})
              </div>
            </div>
          </div>

          {/* Scaffold for Module 5: Advisor Assignment (Req 14) */}
          <div
            style={{
              display: "grid",
              gridTemplateColumns: "1.4fr 1fr",
              gap: "14px",
            }}
          >
            <div className="ot-card">
              <div
                style={{
                  fontSize: "14px",
                  fontWeight: 700,
                  marginBottom: "12px",
                }}
              >
                Advisor history
              </div>
              <div className="ot-data-table-container">
                <table className="ot-data-table">
                  <thead>
                    <tr>
                      <th>Advisor</th>
                      <th>Assigned by</th>
                      <th>Date</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr>
                      <td
                        colSpan={3}
                        style={{
                          textAlign: "center",
                          padding: "24px",
                          color: "var(--muted)",
                        }}
                      >
                        No advisor history recorded
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </div>

            <div
              className="ot-card"
              style={{ display: "flex", flexDirection: "column", gap: "12px" }}
            >
              <div style={{ fontSize: "14px", fontWeight: 700 }}>
                Assigned advisor
              </div>
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: "10px",
                  padding: "10px",
                  backgroundColor: "var(--surface-alt)",
                  borderRadius: "var(--radius-control)",
                }}
              >
                <Avatar name={student.assignedAdvisor} size="sm" />
                <div>
                  <div style={{ fontSize: "13px", fontWeight: 600 }}>
                    {student.assignedAdvisor}
                  </div>
                </div>
              </div>

              <div>
                <label
                  style={{
                    display: "block",
                    fontSize: "12px",
                    fontWeight: 600,
                    marginBottom: "6px",
                  }}
                >
                  Reassign to
                </label>
                <select
                  disabled
                  title="Module 5 will populate this dropdown"
                  style={{
                    width: "100%",
                    padding: "8px 12px",
                    borderRadius: "var(--radius-control)",
                    border: "1px solid var(--border)",
                    cursor: "not-allowed",
                  }}
                >
                  <option>Waiting for Module 5...</option>
                </select>
              </div>

              <button
                type="button"
                disabled
                className="ot-button ot-button-primary"
                style={{
                  width: "100%",
                  marginTop: "auto",
                  cursor: "not-allowed",
                }}
              >
                Save assignment
              </button>
            </div>
          </div>
        </div>
      )}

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
      )}

      {activeTab === "Preferences" && (
        <div
          className="ot-card"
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
            Module 8: Preferences
          </div>
          Your teammate will render the student's slot preferences here.
        </div>
      )}
    </div>
  );
}
