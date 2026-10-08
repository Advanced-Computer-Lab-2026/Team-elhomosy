import React, { useState, useEffect, useRef } from "react";
import { useNavigate } from "react-router-dom";
import {
  PageHeader,
  SearchBar,
  FilterBar,
  DataTable,
  NameCell,
  Tag,
  StatusBadge,
  Pagination,
  EmptyState,
  Button,
  Badge,
  Alert,
} from "../../../components/ui";
import { useUrlFilters } from "../../../hooks";
import { useAuth } from "../../../context/AuthContext";
import AssignAdvisorModal from "../../m05-advisors/components/AssignAdvisorModal";

const FILTER_KEYS = [
  "studentType",
  "advisor",
  "major",
  "semester",
  "standing",
  "status",
  "blockingStep",
  "isActive",
];

// Helper to prevent wide columns from breaking the layout
const Wrap = ({ width, children }) => (
  <span
    style={{
      display: "block",
      whiteSpace: "normal",
      minWidth: width,
      maxWidth: width + 40,
    }}
  >
    {children}
  </span>
);

// Helper to generate descriptive blocking step text based on the workflow state
const formatBlockingStep = (step, status) => {
  if (!step || step === "None" || step === "—") return "—";

  if (step === "Advisor") {
    if (status === "Draft" || status === "Not Started")
      return "Advisor must create the draft schedule";
    if (status === "Change Request Pending")
      return "Advisor must review change request";
    return "Waiting on Advisor";
  }
  if (step === "Student Review") return "Student must review the schedule";
  if (step === "Coordinator Approval")
    return "Coordinator must approve request";
  if (step === "Payment Choice") return "Student must select payment option";

  return step;
};

export default function StudentsPage() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const isCoordinator = user?.role === "coordinator";

  const {
    filters,
    search,
    page,
    setSearch,
    setFilters,
    clearAll,
    setPage,
    queryString,
  } = useUrlFilters(FILTER_KEYS, { defaultLimit: 20 });

  const [localSearch, setLocalSearch] = useState(search || "");
  const debounceTimer = useRef(null);

  const handleSearchChange = (val) => {
    setLocalSearch(val);
    if (debounceTimer.current) clearTimeout(debounceTimer.current);
    debounceTimer.current = setTimeout(() => {
      setSearch(val);
    }, 300);
  };

  const [data, setData] = useState({ items: [], total: 0, page: 1, limit: 20 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const [assigning, setAssigning] = useState(null);
  const [refresh, setRefresh] = useState(0);

  useEffect(() => {
    let isMounted = true;
    setLoading(true);
    setError("");

    fetch(`/api/students?${queryString}`)
      .then((res) => {
        if (!res.ok) throw new Error("Failed to fetch students");
        return res.json();
      })
      .then((result) => {
        if (isMounted) {
          setData(result || { items: [], total: 0, page: 1, limit: 20 });
          setLoading(false);
        }
      })
      .catch((err) => {
        if (isMounted) {
          setError(err.message || "Error loading directory.");
          setLoading(false);
        }
      });

    return () => {
      isMounted = false;
    };
  }, [queryString, refresh]);

  const filterDefinitions = [
    {
      id: "studentType",
      label: "Student type",
      options: [
        { label: "Normal", value: "Normal" },
        { label: "Advising", value: "Advising" },
      ],
      multiple: true,
    },
    {
      id: "advisor",
      label: "Advisor",
      options: [
        { label: "Dr. Karim Adel", value: "Dr. Karim Adel" },
        { label: "Dr. Omar Sherif", value: "Dr. Omar Sherif" },
        { label: "Unassigned", value: "—" },
      ],
      multiple: true,
    },
    {
      id: "major",
      label: "Major",
      options: [
        { label: "CS", value: "CS" },
        { label: "DMET", value: "DMET" },
        { label: "BI", value: "BI" },
      ],
      multiple: true,
    },
    {
      id: "semester",
      label: "Semester",
      options: ["3", "4", "5", "6", "7", "8", "9"].map((sem) => ({
        label: `Semester ${sem}`,
        value: sem,
      })),
      multiple: true,
    },
    {
      id: "standing",
      label: "Academic standing",
      options: [
        { label: "Good", value: "good" },
        { label: "Probation", value: "probation" },
        { label: "Regular", value: "Regular" },
      ],
      multiple: true,
    },
    {
      id: "status",
      label: "Workflow status",
      options: [
        { label: "Schedule Assigned", value: "Schedule Assigned" },
        { label: "Swap Request Open", value: "Swap Request Open" },
        { label: "Draft", value: "Draft" },
        { label: "Ready for Review", value: "Ready for Student Review" },
        { label: "Pending Approval", value: "Pending Approval" },
        { label: "Processed", value: "Processed" },
        { label: "Not Started", value: "Not Started" },
      ],
      multiple: true,
    },
    {
      id: "blockingStep",
      label: "Blocking step",
      options: [
        { label: "Advisor", value: "Advisor" },
        { label: "Coordinator Approval", value: "Coordinator Approval" },
        { label: "Student Review", value: "Student Review" },
        { label: "Payment Choice", value: "Payment Choice" },
        { label: "None", value: "None" },
      ],
      multiple: true,
    },
    {
      id: "isActive",
      label: "Account status",
      options: [
        { label: "Active", value: "true" },
        { label: "Deactivated", value: "false" },
      ],
      multiple: true,
    },
  ];

  const columns = [
    {
      key: "fullName",
      header: "STUDENT",
      render: (row) => <NameCell name={row.fullName} sub={row.gucEmail} />,
    },
    {
      key: "studentId",
      header: "ID",
      render: (row) => <span className="ot-mono">{row.studentId || "—"}</span>,
    },
    {
      key: "studentType",
      header: "TYPE",
      render: (row) => {
        const typeStr = row.studentType
          ? String(row.studentType).charAt(0).toUpperCase() +
            String(row.studentType).slice(1).toLowerCase()
          : "Normal";
        return (
          <span className="ot-tag" style={{ textTransform: "capitalize" }}>
            <Tag label={typeStr}>{typeStr}</Tag>
          </span>
        );
      },
    },
    {
      key: "major",
      header: "MAJOR · SEM",
      render: (row) => (
        <Wrap
          width={60}
        >{`${row.major || "—"} · ${row.currentSemester ?? "—"}`}</Wrap>
      ),
    },
    {
      key: "assignedAdvisor",
      header: "ADVISOR",
      render: (row) => {
        if (String(row.studentType).toLowerCase() === "normal")
          return <span className="ot-muted">—</span>;
        return row.assignedAdvisor && row.assignedAdvisor !== "—" ? (
          row.assignedAdvisor
        ) : (
          <Badge tone="warning">Unassigned</Badge>
        );
      },
    },
    {
      key: "workflowStatus",
      header: "WORKFLOW STATUS",
      render: (row) => (
        <StatusBadge status={row.workflowStatus || "Not Started"} />
      ),
    },
    {
      key: "blockingStep",
      header: "BLOCKING STEP",
      render: (row) => {
        if (String(row.studentType).toLowerCase() === "normal")
          return <span className="ot-muted">—</span>;
        return (
          <Wrap width={isCoordinator ? 100 : 145}>
            {formatBlockingStep(row.blockingStep, row.workflowStatus)}
          </Wrap>
        );
      },
    },
    {
      key: "lastUpdate",
      header: "LAST UPDATE",
      render: (row) => (
        <span style={{ fontSize: "12px", color: "var(--muted)" }}>
          {row.lastUpdate || "—"}
        </span>
      ),
    },
    ...(isCoordinator
      ? [
          {
            key: "assign",
            header: "",
            align: "right",
            render: (row) => {
              if (String(row.studentType).toLowerCase() === "normal")
                return null;
              const hasAdvisor =
                row.assignedAdvisor && row.assignedAdvisor !== "—";
              return (
                <span
                  onClick={(e) => e.stopPropagation()}
                  onKeyDown={(e) => e.stopPropagation()}
                >
                  <Button
                    size="sm"
                    variant={hasAdvisor ? "secondary" : "primary"}
                    icon={hasAdvisor ? "swap" : "userPlus"}
                    style={{ width: 102 }}
                    onClick={() => setAssigning(row)}
                  >
                    {hasAdvisor ? "Reassign" : "Assign"}
                  </Button>
                </span>
              );
            },
          },
        ]
      : []),
  ];

  const items = Array.isArray(data.items) ? data.items : [];
  const hasActiveFilters =
    Object.keys(filters || {}).length > 0 || search?.length > 0;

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
        title="Students Directory"
        subtitle="Unified view of all Normal and Advising students. Assign advisors and track scheduling workflows."
      />

      <div style={{ display: "flex", gap: "12px", alignItems: "center" }}>
        <div style={{ flex: 1 }}>
          <SearchBar
            value={localSearch}
            onChange={handleSearchChange}
            onSearch={setSearch}
            placeholder="Search by student ID, full name or GUC email"
          />
        </div>
        {hasActiveFilters && (
          <Button
            variant="secondary"
            onClick={() => {
              setLocalSearch("");
              clearAll();
            }}
          >
            Clear all filters
          </Button>
        )}
      </div>

      <FilterBar
        filters={filterDefinitions}
        values={filters}
        onChange={setFilters}
        resultLabel={
          loading ? "Loading…" : `Showing ${items.length} of ${data.total || 0}`
        }
      />

      {error && <Alert tone="danger">{error}</Alert>}

      <div className="m05-compact-table">
        <DataTable
          caption="Students"
          loading={loading}
          rows={items}
          columns={columns}
          onRowClick={(row) =>
            navigate(`/students/${row.studentId || row._id}`)
          }
          empty={
            <EmptyState
              title="No students match"
              description={
                hasActiveFilters
                  ? "Try another search or clear a filter."
                  : "Student records will appear here."
              }
              action={
                hasActiveFilters ? (
                  <Button
                    size="sm"
                    onClick={() => {
                      setLocalSearch("");
                      clearAll();
                    }}
                  >
                    Clear filters
                  </Button>
                ) : null
              }
            />
          }
        />
      </div>

      {data.total > 0 && (
        <Pagination
          page={page}
          total={data.total}
          pageSize={data.limit}
          onChange={setPage}
        />
      )}

      {isCoordinator && assigning && (
        <AssignAdvisorModal
          student={assigning}
          open={Boolean(assigning)}
          onClose={() => setAssigning(null)}
          onDone={() => setRefresh((n) => n + 1)}
        />
      )}
    </div>
  );
}
