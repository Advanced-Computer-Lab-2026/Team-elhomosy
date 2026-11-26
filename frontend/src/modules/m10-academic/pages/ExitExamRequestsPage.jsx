import { useCallback, useEffect, useState } from "react";
import { Button, EmptyState, SearchBar, TriageLayout, timeAgo, useTriageSelection, fitPageSize } from "../../../components/ui";
import { useAuth } from "../../../context/AuthContext";
import { errorMessage } from "../../../api/client";
import useUrlFilters from "../../../hooks/useUrlFilters";
import { fetchExitExamRequests } from "../api";
import ExitExamTriage, { prefetchExitExamDetails } from "../components/ExitExamTriage";

const isPending = (r) => r.status === "Pending";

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

/**
 * MODULE 10, reqs 108-109: every exit-exam request as a split triage view.
 * Coordinator: all requests; the open one on the right is approved or rejected with a reply.
 * Advisor: the requests they made and the Coordinator's reply. Search, filter, page and ?open= live in the URL.
 */
export default function ExitExamRequestsPage() {
  const { user } = useAuth();
  const isCoordinator = user?.role === "coordinator";
  const [fitSize, setFitSize] = useState(fitPageSize);
  const { search, setSearch, filters, setFilters, clearAll, page, setPage, queryString } = useUrlFilters(["status"], { pageSize: fitSize });
  const [data, setData] = useState({ items: [], total: 0 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [reloadKey, setReloadKey] = useState(0);
  const triage = useTriageSelection(data.items, { isPending });

  useEffect(() => {
    let alive = true;
    setLoading(true);
    fetchExitExamRequests(queryString)
      .then((res) => {
        if (!alive) return;
        setData(res);
        setError("");
        prefetchExitExamDetails(res.items, isCoordinator); // so opening a request shows it complete at once
      })
      .catch((err) => alive && setError(errorMessage(err)))
      .finally(() => alive && setLoading(false));
    return () => {
      alive = false;
    };
  }, [queryString, reloadKey, isCoordinator]);

  const onDecided = useCallback(() => {
    const next = triage.nextAfter();
    setReloadKey((k) => k + 1);
    if (next) triage.select(next, { replace: true });
  }, [triage]);

  return (
    <TriageLayout
      title="Exit exams"
      search={<SearchBar value={search} onSearch={setSearch} placeholder="Search name or ID" label="Search exit-exam requests by student name or ID" />}
      filters={{ defs: [STATUS_FILTER], values: filters, onChange: setFilters }}
      activeFilters={Object.keys(filters).length}
      items={data.items}
      loading={loading}
      error={error}
      openId={triage.openId}
      onOpen={triage.select}
      renderRow={(r) => ({
        title: r.student?.fullName ?? "Unknown student",
        meta: timeAgo(r.createdAt),
        sub: `${r.courseCode}${isCoordinator ? "" : ` · ${r.status}`}`,
        pending: isPending(r),
      })}
      pager={{ page, total: data.total, pageSize: fitSize, onChange: setPage }}
      onPageSizeChange={setFitSize}
      empty={
        search || Object.keys(filters).length > 0 ? (
          <EmptyState
            icon="search"
            title="No exit-exam requests match"
            description="Try another search or clear a filter."
            action={
              <Button size="sm" onClick={clearAll}>
                Clear filters
              </Button>
            }
          />
        ) : (
          <EmptyState icon="file" title="No exit-exam requests" description="Advisors request an exit exam from a student's graduation plan." />
        )
      }
    >
      {triage.openId && (triage.selected || !loading) && (
        <ExitExamTriage key={`${triage.openId}-${reloadKey}`} request={triage.selected} isCoordinator={isCoordinator} onDecided={onDecided} />
      )}
    </TriageLayout>
  );
}
