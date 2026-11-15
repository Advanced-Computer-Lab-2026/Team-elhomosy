import { useCallback, useEffect, useState } from "react";
import { EmptyState, SearchBar, TriageLayout, timeAgo, useTriageSelection, fitPageSize } from "../../../components/ui";
import { useAuth } from "../../../context/AuthContext";
import { errorMessage } from "../../../api/client";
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
  const [fitSize, setFitSize] = useState(fitPageSize);
  const { search, setSearch, filters, setFilters, page, setPage, queryString } = useUrlFilters(["status", "advisor", "date"], { pageSize: fitSize });
  const [data, setData] = useState({ items: [], total: 0 });
  const [advisorOptions, setAdvisorOptions] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [reloadKey, setReloadKey] = useState(0);
  const triage = useTriageSelection(data.items, { isPending });

  useEffect(() => {
    if (!isCoordinator) return undefined;
    let alive = true;
    fetchGraduationPlanFilterOptions()
      .then(({ advisors }) => alive && setAdvisorOptions(advisors.map((a) => ({ value: a._id, label: a.fullName }))))
      .catch(() => {}); // search and the status filter still work
    return () => {
      alive = false;
    };
  }, [isCoordinator]);

  useEffect(() => {
    let alive = true;
    setLoading(true);
    const params = isCoordinator ? Object.fromEntries(new URLSearchParams(queryString)) : { page, limit: fitSize };
    fetchSubmittedGraduationPlans(params)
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
  }, [isCoordinator, page, queryString, reloadKey, fitSize]);

  const onDecided = useCallback(() => {
    const next = triage.nextAfter();
    setReloadKey((k) => k + 1);
    if (next) triage.select(next, { replace: true });
  }, [triage]);

  const date = filters.date?.[0] ?? "";

  return (
    <TriageLayout
      title="Graduation plans"
      search={isCoordinator ? <SearchBar value={search} onSearch={setSearch} placeholder="Search" /> : null}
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
                    <div className="ot-filterdlg__dates">
                      <label>
                        Date
                        <input type="date" value={date} onChange={(e) => setFilters({ ...filters, date: e.target.value ? [e.target.value] : [] })} />
                      </label>
                    </div>
                  ),
                },
              ],
            }
          : null
      }
      items={data.items}
      loading={loading}
      error={error}
      openId={triage.openId}
      onOpen={triage.select}
      renderRow={(p) => {
        const courses = (p.terms ?? []).reduce((n, t) => n + (t.plannedCourses?.length ?? 0), 0);
        const terms = p.terms?.length ?? 0;
        return {
          title: p.student?.fullName ?? "Unknown student",
          meta: timeAgo(p.submittedAt),
          sub: `${terms} ${terms === 1 ? "term" : "terms"} · ${courses} ${courses === 1 ? "course" : "courses"}${isCoordinator ? ` · ${p.advisor?.fullName ?? ""}` : ` · ${p.status}`}`,
          pending: isPending(p),
        };
      }}
      pager={{ page, total: data.total, pageSize: fitSize, onChange: setPage }}
      onPageSizeChange={setFitSize}
      empty={<EmptyState icon="grad" title="No submitted graduation plans" description="Draft plans are private and do not appear here." />}
    >
      {triage.openId && (triage.selected || !loading) && (
        <GraduationPlanTriage key={`${triage.openId}-${reloadKey}`} plan={triage.selected} isCoordinator={isCoordinator} onDecided={onDecided} />
      )}
    </TriageLayout>
  );
}
