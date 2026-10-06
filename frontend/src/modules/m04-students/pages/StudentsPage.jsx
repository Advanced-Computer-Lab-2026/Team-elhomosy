import Placeholder from "../../../components/common/Placeholder";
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
export default function StudentsPage() {
  const navigate = useNavigate();
  const FILTER_KEYS = [
    "studentType",
    "major",
    "semester",
    "standing",
    "status",
    "blockingStep",
    "isActive",
  ];
  // useUrlFilters synchronizes search, active filter chips, and pagination into the URL query string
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

  // Fetch student directory data when query parameters change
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
          setData(result);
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

  // Req 8: 8 filter categories specified in SRS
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
      options: ["3", "4", "5", "6", "7", "8"].map((sem) => ({
        label: `Semester ${sem}`,
        value: sem,
      })),
    },
    {
      id: "standing",
      label: "Academic standing",
      options: [
        { label: "Regular", value: "Regular" },
        { label: "Probation", value: "Probation" },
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

  // Req 6: Table column mapping matching UI guidelines
  const columns = [
    {
      id: "student",
      key: "student",
      header: "Student",
      cell: (row) => <NameCell name={row.fullName} email={row.gucEmail} />,
      render: (row) => <NameCell name={row.fullName} email={row.gucEmail} />,
    },
    {
      id: "studentId",
      key: "studentId",
      header: "ID",
      cell: (row) => <span className="ot-mono">{row.studentId}</span>,
      render: (row) => <span className="ot-mono">{row.studentId}</span>,
    },
    {
      id: "studentType",
      key: "studentType",
      header: "Type",
      cell: (row) => <Tag label={row.studentType} />,
      render: (row) => <Tag label={row.studentType} />,
    },
    {
      id: "major",
      key: "major",
      header: "Major",
      cell: (row) => row.major,
      render: (row) => row.major,
    },
    {
      id: "currentSemester",
      key: "currentSemester",
      header: "Sem",
      cell: (row) => row.currentSemester,
      render: (row) => row.currentSemester,
    },
    {
      id: "assignedAdvisor",
      key: "assignedAdvisor",
      header: "Advisor",
      cell: (row) => row.assignedAdvisor || "—",
      render: (row) => row.assignedAdvisor || "—",
    },
    {
      id: "workflowStatus",
      key: "workflowStatus",
      header: "Workflow Status",
      cell: (row) => <StatusBadge status={row.workflowStatus} />,
      render: (row) => <StatusBadge status={row.workflowStatus} />,
    },
  ];

  return (
    <div
      style={{
        padding: "20px 24px",
        display: "flex",
        flexDirection: "column",
        gap: "14px",
      }}
    >
      {/* Top Page Header */}
      <PageHeader
        title="Students"
        description="All GUC students and where each one is in the scheduling workflow"
        reqs={["6", "7", "8", "9"]}
      />

      {/* Req 7: Live search box with 300ms debounce */}
      <SearchBar
        value={search}
        onChange={(val) => setSearch(val)}
        onSearch={(val) => setSearch(val)}
        placeholder="Search by student ID, full name or GUC email"
      />

      {/* Req 8: Dynamic multi-choice filter chips */}
      <FilterBar
        definitions={filterDefinitions}
        values={filters}
        onChange={setFilter}
        onClear={clearFilter}
        onClearAll={clearAll}
        totalCount={data.total}
        filteredCount={data.items.length}
      />

      {/* Req 6 & Req 9: Data table with clickable rows navigating to student details */}
      <DataTable
        columns={columns}
        rows={data.items || []}
        data={data.items || []}
        loading={loading}
        emptyMessage="No results"
        onRowClick={(row) => navigate(`/students/${row.studentId || row._id}`)}
      />

      {/* Pagination controls */}
      {data.total > 0 && (
        <Pagination
          page={page}
          total={data.total}
          limit={data.limit || 20}
          onPageChange={setPage}
        />
      )}
    </div>
  );
}
