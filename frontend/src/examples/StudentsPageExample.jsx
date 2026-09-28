// Example: the Students directory (Req 6–9) built only from shared components.
// Copy this pattern for every list page: PageHeader → SearchBar → FilterBar → DataTable → Pagination.
import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  PageHeader, Button, SearchBar, FilterBar, DataTable, NameCell, Tag, StatusBadge, Pagination, EmptyState,
} from "../components/ui";
import useUrlFilters from "../hooks/useUrlFilters";
import { fetchStudents } from "./mockApi";

const FILTERS = [
  { id: "type", label: "Student type", options: [{ value: "normal", label: "Normal" }, { value: "advising", label: "Advising" }] },
  { id: "major", label: "Major", options: ["CS", "DMET"], multiple: true },
  { id: "semester", label: "Semester", options: ["1", "2", "3", "4", "5", "6", "7", "8", "9", "10"], multiple: true },
  {
    id: "status",
    label: "Workflow status",
    multiple: true,
    options: ["Not Started", "Draft", "Ready for Student Review", "Pending Approval", "Processed", "Schedule Assigned", "Swap Request Open"],
  },
  { id: "account", label: "Account status", options: [{ value: "active", label: "Active" }, { value: "inactive", label: "Deactivated" }] },
];
const FILTER_KEYS = FILTERS.map((f) => f.id);

export default function StudentsPageExample() {
  const navigate = useNavigate();
  const { search, setSearch, filters, setFilters, page, setPage, pageSize, queryString } = useUrlFilters(FILTER_KEYS);
  const [data, setData] = useState({ items: [], total: 0 });
  const [loading, setLoading] = useState(true);

  // One fetch whenever the URL query changes. In the real app:
  //   const res = await fetch(`/api/students?${queryString}`); const data = await res.json();
  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    fetchStudents(queryString).then((res) => {
      if (!cancelled) {
        setData(res);
        setLoading(false);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [queryString]);

  const hasFilters = search || Object.keys(filters).length > 0;

  return (
    <>
      <PageHeader
        title="Students"
        req="6 · 7 · 8 · 9"
        subtitle="All GUC students and where each one is in the scheduling workflow."
        unread={2}
        actions={<Button icon="download">Export</Button>}
      />

      <div style={{ display: "flex" }}>
        <SearchBar value={search} onSearch={setSearch} placeholder="Search by student ID, full name or GUC email" />
      </div>

      <FilterBar filters={FILTERS} values={filters} onChange={setFilters} resultLabel={loading ? "Loading…" : `Showing ${data.items.length} of ${data.total}`} />

      <DataTable
        caption="Students"
        loading={loading}
        rows={data.items}
        rowKey="id"
        onRowClick={(s) => navigate(`/students/${s.id}`)}
        columns={[
          { key: "name", header: "Student", render: (s) => <NameCell name={s.name} sub={s.email} /> },
          { key: "id", header: "ID", render: (s) => <span className="ot-mono">{s.id}</span> },
          { key: "type", header: "Type", render: (s) => <Tag>{s.type === "advising" ? "Advising" : "Normal"}</Tag> },
          { key: "major", header: "Major" },
          { key: "semester", header: "Sem" },
          { key: "advisor", header: "Advisor", render: (s) => s.advisor ?? "—" },
          { key: "status", header: "Workflow status", render: (s) => <StatusBadge status={s.status} /> },
        ]}
        empty={
          <EmptyState
            title="No students match"
            description={hasFilters ? "Try another search or clear a filter." : "Students will appear here once they are added."}
            action={hasFilters ? <Button size="sm" onClick={() => { setSearch(""); setFilters({}); }}>Clear filters</Button> : null}
          />
        }
      />

      <Pagination page={page} total={data.total} pageSize={pageSize} onChange={setPage} />
    </>
  );
}
