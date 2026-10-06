import React, { useState, useEffect } from "react";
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
} from "../../../components/ui";
import { useUrlFilters } from "../../../hooks";

const FILTER_KEYS = [
  "studentType",
  "major",
  "semester",
  "standing",
  "status",
  "blockingStep",
  "isActive",
];

export default function StudentsPage() {
  const navigate = useNavigate();

  const {
    filters,
    search,
    page,
    setSearch,
    setFilter,
    clearFilter,
    clearAll,
    setPage,
    queryString,
  } = useUrlFilters(FILTER_KEYS, { defaultLimit: 20 });

  const [data, setData] = useState({ items: [], total: 0, page: 1, limit: 20 });
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    let isMounted = true;
    setLoading(true);

    fetch(`/api/students?${queryString}`)
      .then((res) => {
        if (!res.ok) throw new Error("Failed to fetch students directory");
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
          console.error("Error fetching students:", err);
          setLoading(false);
        }
      });

    return () => {
      isMounted = false;
    };
  }, [queryString]);

  const filterDefinitions = [
    {
      id: "studentType",
      label: "Student type",
      options: [
        { label: "Normal", value: "Normal" },
        { label: "Advising", value: "Advising" },
      ],
    },
    {
      id: "major",
      label: "Major",
      options: [
        { label: "CS", value: "CS" },
        { label: "DMET", value: "DMET" },
        { label: "BI", value: "BI" },
      ],
    },
    {
      id: "semester",
      label: "Semester",
      options: ["3", "4", "5", "6", "7", "8", "9"].map((sem) => ({
        label: `Semester ${sem}`,
        value: sem,
      })),
    },
    {
      id: "standing",
      label: "Academic standing",
      options: [
        { label: "Good", value: "good" },
        { label: "Probation", value: "probation" },
        { label: "Regular", value: "Regular" },
      ],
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
    },
    {
      id: "isActive",
      label: "Account status",
      options: [
        { label: "Active", value: "true" },
        { label: "Deactivated", value: "false" },
      ],
    },
  ];

  const columns = [
    {
      key: "fullName",
      header: "STUDENT",
      cell: (row) => row.fullName || "—",
    },
    {
      key: "gucEmail",
      header: "GUC EMAIL",
      cell: (row) => (
        <span style={{ fontSize: "13px", color: "var(--muted)" }}>
          {row.gucEmail || "—"}
        </span>
      ),
    },
    {
      key: "studentId",
      header: "ID",
      cell: (row) => <span className="ot-mono">{row.studentId || "—"}</span>,
    },
    {
      key: "studentType",
      header: "TYPE",
      cell: (row) => <Tag label={row.studentType || "Normal"} />,
    },
    {
      key: "major",
      header: "MAJOR",
      cell: (row) => row.major || "—",
    },
    {
      key: "currentSemester",
      header: "SEM",
      cell: (row) => row.currentSemester ?? "—",
    },
    {
      key: "assignedAdvisor",
      header: "ADVISOR",
      cell: (row) => row.assignedAdvisor || "—",
    },
    {
      key: "workflowStatus",
      header: "WORKFLOW STATUS",
      cell: (row) => (
        <StatusBadge status={row.workflowStatus || "Not Started"} />
      ),
    },
    {
      key: "blockingStep",
      header: "BLOCKING STEP",
      cell: (row) => row.blockingStep || "—",
    },
    {
      key: "lastUpdate",
      header: "LAST UPDATE",
      cell: (row) => (
        <span style={{ fontSize: "12px", color: "var(--muted)" }}>
          {row.lastUpdate || "—"}
        </span>
      ),
    },
  ];
  const items = Array.isArray(data.items) ? data.items : [];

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
        title="Students"
        description="All GUC students and where each one is in the scheduling workflow"
        reqs={["6", "7", "8", "9"]}
      />

      <SearchBar
        value={search}
        onChange={(val) => setSearch(val)}
        onSearch={(val) => setSearch(val)}
        placeholder="Search by student ID, full name or GUC email"
      />

      <FilterBar
        definitions={filterDefinitions}
        values={filters}
        onChange={setFilter}
        onClear={clearFilter}
        onClearAll={clearAll}
        totalCount={data.total || 0}
        filteredCount={items.length}
      />

      <DataTable
        columns={columns}
        rows={items}
        data={items}
        loading={loading}
        emptyMessage="No students match"
        onRowClick={(row) => navigate(`/students/${row.studentId || row._id}`)}
      />

      {data.total > 0 && (
        <Pagination
          page={page}
          current={page}
          total={data.total}
          limit={data.limit || 20}
          onPageChange={setPage}
        />
      )}
    </div>
  );
}
