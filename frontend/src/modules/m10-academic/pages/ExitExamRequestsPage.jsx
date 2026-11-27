import { useCallback, useEffect, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { Button, EmptyState, SearchBar, TriageLayout, timeAgo, useTriageSelection, fitPageSize, primeFirstDetail, resetTriageDetails } from "../../../components/ui";
import { useApi } from "../../../hooks";
import { useAuth } from "../../../context/AuthContext";
import useUrlFilters from "../../../hooks/useUrlFilters";
import { fetchExitExamRequests } from "../api";
import ExitExamTriage, { loadExitExamDetails } from "../components/ExitExamTriage";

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
  // null until the list area has been measured (after the web font): the first list request then carries the final page size
  const [fitSize, setFitSize] = useState(null);
  const { search, setSearch, filters, setFilters, clearAll, page, setPage, queryString } = useUrlFilters(["status"], { pageSize: fitSize ?? fitPageSize() });
  const [reloadKey, setReloadKey] = useState(0);
  const [params] = useSearchParams();
  const openRef = useRef(null);
  openRef.current = params.get("open");
  const firstDone = useRef(false);
  // The first view: the list and the request that opens by itself (with the student's exit-exam context and plan), together.
  // Other requests load their details only when they are selected.
  const q = useApi(
    () =>
      fetchExitExamRequests(queryString).then(async (res) => {
        if (!firstDone.current) await primeFirstDetail("exit-exam", res.items, openRef.current, (id) => loadExitExamDetails(res.items.find((x) => x._id === id), isCoordinator));
        return res;
      }),
    [queryString, reloadKey, isCoordinator],
    { enabled: fitSize != null }
  );
  useEffect(() => {
    if (q.ready) firstDone.current = true;
  }, [q.ready]);
  const data = q.data ?? { items: [], total: 0 };
  const triage = useTriageSelection(data.items, { isPending });

  const onDecided = useCallback(() => {
    const next = triage.nextAfter();
    resetTriageDetails();
    setReloadKey((k) => k + 1);
    if (next) triage.select(next, { replace: true });
  }, [triage]);

  return (
    <TriageLayout
      title="Exit Exams"
      search={<SearchBar value={search} onSearch={setSearch} placeholder="Search name or ID" label="Search exit-exam requests by student name or ID" />}
      filters={{ defs: [STATUS_FILTER], values: filters, onChange: setFilters }}
      activeFilters={Object.keys(filters).length}
      items={data.items}
      loading={!q.ready && !q.error}
      refreshing={q.refreshing}
      error={q.error ? <span>{q.error} <Button size="sm" variant="secondary" onClick={q.retry}>Try again</Button></span> : null}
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
      {triage.openId && (triage.selected || q.ready) && (
        <ExitExamTriage key={`${triage.openId}-${reloadKey}`} request={triage.selected} isCoordinator={isCoordinator} onDecided={onDecided} />
      )}
    </TriageLayout>
  );
}
