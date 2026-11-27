import { useCallback, useEffect, useState } from "react";
import { Button, Calendar, EmptyState, SearchBar, TriageLayout, fitPageSize, timeAgo, useTriageSelection } from "../../../components/ui";
import { parallel, useApi } from "../../../hooks";
import { sharedRead } from "../../../api/sharedRead";
import { readCurrentTerm } from "../../m06-catalogue/termsApi";
import { useAuth } from "../../../context/AuthContext";
import useUrlFilters from "../../../hooks/useUrlFilters";
import { fetchGraduationPlanFilterOptions, fetchSubmittedGraduationPlans } from "../api";
import GraduationPlanTriage from "../components/GraduationPlanTriage";

const isPending = (p) => p.status === "Submitted";

const STATUS_FILTER = {
  id: "status",
  label: "Status",
  multiple: true,
  options: [
    { value: "Submitted", label: "Submitted" },
    { value: "Accepted", label: "Accepted" },
    { value: "Rejected", label: "Rejected" },
  ],
};

/**
 * MODULE 10, reqs 110-113: submitted graduation plans as a split triage view (drafts never appear, req 106).
 * Coordinator: every submitted plan with search (student ID, Advisor name / email), status, Advisor and submission
 * date filters; the open plan on the right is accepted or rejected with a reply. Advisor: the plans they submitted.
 */
export default function GraduationPlansPage() {
  const { user } = useAuth();
  const isCoordinator = user?.role === "coordinator";
  // null until the list area has been measured (after the web font): the first list request then carries the final page size
  const [fitSize, setFitSize] = useState(null);
  const { search, setSearch, filters, setFilters, clearAll, page, setPage, queryString } = useUrlFilters(["status", "advisor", "date"], { pageSize: fitSize ?? fitPageSize() });
  const [reloadKey, setReloadKey] = useState(0);
  // The first view: the list, the Advisor filter's options (Coordinator) and the current term (the road's "Now" stop), together.
  // A plan's detail is in its list row, so there is nothing more to fetch when one is opened.
  const q = useApi(
    () =>
      parallel(
        {
          list: () => fetchSubmittedGraduationPlans(isCoordinator ? Object.fromEntries(new URLSearchParams(queryString)) : { page, limit: fitSize }),
          options: () => (isCoordinator ? sharedRead("m10:plan-options", fetchGraduationPlanFilterOptions, { ttl: 60000 }) : Promise.resolve(null)),
          term: () => readCurrentTerm(),
        },
        { optional: ["options", "term"] }
      ),
    [isCoordinator, page, queryString, reloadKey, fitSize],
    { enabled: fitSize != null }
  );
  const data = q.data?.list ?? { items: [], total: 0 };
  const advisorOptions = (q.data?.options?.advisors ?? []).map((a) => ({ value: a._id, label: a.fullName }));
  const triage = useTriageSelection(data.items, { isPending });

  const onDecided = useCallback(() => {
    const next = triage.nextAfter();
    setReloadKey((k) => k + 1);
    if (next) triage.select(next, { replace: true });
  }, [triage]);

  const date = filters.date?.[0] ?? "";

  return (
    <TriageLayout
      title="Graduation plans"
      search={isCoordinator ? <SearchBar value={search} onSearch={setSearch} placeholder="Search name or ID" label="Search graduation plans by student name or ID" /> : null}
      activeFilters={Object.keys(filters).length}
      filters={
        isCoordinator
          ? {
              defs: [STATUS_FILTER, { id: "advisor", label: "Advisor", multiple: true, options: advisorOptions }],
              values: filters,
              onChange: setFilters,
              extra: [
                {
                  id: "date",
                  label: "Submitted on",
                  onClear: () => setFilters({ ...filters, date: [] }),
                  summary: date ? new Date(`${date}T00:00:00`).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" }) : "",
                  content: (
                    <Calendar value={date} onChange={(v) => setFilters({ ...filters, date: v ? [v] : [] })} />
                  ),
                },
              ],
            }
          : null
      }
      items={data.items}
      loading={!q.ready && !q.error}
      refreshing={q.refreshing}
      error={q.error ? <span>{q.error} <Button size="sm" variant="secondary" onClick={q.retry}>Try again</Button></span> : null}
      openId={triage.openId}
      onOpen={triage.select}
      renderRow={(p) => {
        const courses = (p.terms ?? []).reduce((n, t) => n + (t.plannedCourses?.length ?? 0), 0);
        const terms = p.terms?.length ?? 0;
        return {
          title: p.student?.fullName ?? "Unknown student",
          meta: timeAgo(p.submittedAt),
          sub: `${terms} ${terms === 1 ? "term" : "terms"} · ${courses} ${courses === 1 ? "course" : "courses"}${isCoordinator ? "" : ` · ${p.status}`}`,
          pending: isPending(p),
        };
      }}
      pager={{ page, total: data.total, pageSize: fitSize, onChange: setPage }}
      onPageSizeChange={setFitSize}
      empty={
        search || Object.keys(filters).length > 0 ? (
          <EmptyState
            icon="search"
            title="No graduation plans match"
            description="Try another search or clear a filter."
            action={
              <Button size="sm" onClick={clearAll}>
                Clear filters
              </Button>
            }
          />
        ) : (
          <EmptyState icon="grad" title="No submitted graduation plans" description="Draft plans are private and do not appear here." />
        )
      }
    >
      {triage.openId && (triage.selected || q.ready) && (
        <GraduationPlanTriage key={`${triage.openId}-${reloadKey}`} plan={triage.selected} isCoordinator={isCoordinator} onDecided={onDecided} />
      )}
    </TriageLayout>
  );
}
