import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  Alert,
  DataTable,
  EmptyState,
  FilterBar,
  NameCell,
  PageHeader,
  Pagination,
  SearchBar,
  StatusBadge,
} from "../../../components/ui";
import { useAuth } from "../../../context/AuthContext";
import { errorMessage } from "../../../api/client";
import useUrlFilters from "../../../hooks/useUrlFilters";
import { fetchExitExamRequests } from "../api";

const PAGE_SIZE = 20;

const STATUS_FILTER = {
  id: "status",
  label: "Status",
  multiple: true,
  options: [
    { value: "Pending", label: "Pending" },
    { value: "Approved", label: "Approved" },
    { value: "Rejected", label: "Rejected" },
  ],
};

const dateLabel = (d) =>
  d
    ? new Date(d).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })
    : "—";

/**
 * MODULE 10, reqs 108-109: every exit-exam request in one list.
 * Coordinator: all requests, to find the Pending ones and decide them. Advisor: the requests they made.
 * Opening a request goes to the student's academic page, where the exit-exam card shows the request and
 * (for the Coordinator) the Approve / Reject decision with its response note.
 */
export default function ExitExamRequestsPage() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const isCoordinator = user?.role === "coordinator";
  const { search, setSearch, filters, setFilters, page, setPage, queryString } = useUrlFilters(["status"], {
    pageSize: PAGE_SIZE,
  });
  const [data, setData] = useState({ items: [], total: 0 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let alive = true;
    setLoading(true);
    fetchExitExamRequests(queryString)
      .then((res) => {
        if (!alive) return;
        setData(res);
        setError("");
      })
      .catch((err) => alive && setError(errorMessage(err)))
      .finally(() => alive && setLoading(false));
    return () => {
      alive = false;
    };
  }, [queryString]);

  // The student's academic page: Students for the coordinator, My students for an advisor.
  const studentPage = (r) =>
    isCoordinator
      ? `/students/${r.student?._id}/academic-history`
      : `/advising-students/${r.student?._id}/academic-history`;

  const columns = [
    {
      key: "student",
      header: "Student",
      render: (r) => <NameCell name={r.student?.fullName ?? "Unknown student"} sub={r.student?.student?.studentId} />,
    },
    { key: "course", header: "Course", render: (r) => <span className="ot-mono">{r.courseCode}</span> },
    ...(isCoordinator ? [{ key: "advisor", header: "Advisor", render: (r) => r.advisor?.fullName ?? "—" }] : []),
    { key: "reason", header: "Why it cannot be placed", render: (r) => r.reason || "—" },
    { key: "createdAt", header: "Requested", render: (r) => dateLabel(r.createdAt) },
    { key: "status", header: "Status", render: (r) => <StatusBadge status={r.status} /> },
    { key: "response", header: "Coordinator response", render: (r) => r.coordinatorNotes || "—" },
  ];

  return (
    <div className="ot-col">
      <PageHeader
        title="Exit-exam requests"
        subtitle={
          isCoordinator
            ? "Requests from advisors for students with one failed course left. Open one to approve or reject it."
            : "The exit-exam requests you made and the Coordinator's response."
        }
      />
      {error && <Alert tone="danger">{error}</Alert>}
      <SearchBar
        value={search}
        onSearch={setSearch}
        placeholder={isCoordinator ? "Search by student ID, course code or advisor name/email..." : "Search by student ID or course code..."}
      />
      <FilterBar filters={[STATUS_FILTER]} values={filters} onChange={setFilters} />
      <DataTable
        caption="Exit-exam requests"
        columns={columns}
        rows={data.items}
        loading={loading}
        onRowClick={(r) => r.student?._id && navigate(studentPage(r))}
        empty={
          <EmptyState
            icon="file"
            title="No exit-exam requests"
            description="Advisors request an exit exam from a student's graduation plan."
          />
        }
      />
      {data.total > PAGE_SIZE && <Pagination page={page} total={data.total} pageSize={PAGE_SIZE} onChange={setPage} />}
    </div>
  );
}
