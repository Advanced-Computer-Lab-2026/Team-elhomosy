import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Button, EmptyState, SearchBar, TriageLayout, timeAgo, useToast, useTriageSelection, fitPageSize, primeFirstDetail, resetTriageDetails } from '../../../components/ui';
import { useApi, useUrlFilters } from '../../../hooks';
import { useAuth } from '../../../context/AuthContext';
import { fetchExtraHoursRequests } from '../api';
import { DECISIONS, settlementOptionLabel } from '../extraHours';
import ExtraHoursTriage, { loadExtraHoursDetail } from '../components/ExtraHoursTriage';
import NewExtraHoursModal from '../components/NewExtraHoursModal';

const FILTER_KEYS = ['decision', 'advisor', 'settlementOption', 'settlementStatus'];
const isPending = (r) => r.status === 'pending';

/**
 * Extra-hours requests (Module 8) as a split triage view.
 * Advisor: the requests I sent, "New request" (req 83) and Withdraw on pending ones (req 96).
 * Coordinator: every request (req 84), search by student ID (req 85), filters by decision, Advisor, settlement option
 * and settlement status (req 86); the open request on the right has Approve / Reject with a reply (req 87).
 * Search, filters, page and the open request (?open=) live in the URL.
 */
export default function ExtraHoursRequestsPage() {
  const { user } = useAuth();
  const isCoordinator = user?.role === 'coordinator';
  const toast = useToast();
  // null until the list area has been measured (after the web font): the first list request then carries the final page size
  const [fitSize, setFitSize] = useState(null);
  const { search, setSearch, filters, setFilters, clearAll, page, setPage, pageSize, queryString } = useUrlFilters(FILTER_KEYS, { pageSize: fitSize ?? fitPageSize() });
  const [creating, setCreating] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);
  const [params] = useSearchParams();
  const openRef = useRef(null);
  openRef.current = params.get('open');
  const firstDone = useRef(false);
  // The first view: the list (its filter options come with it) and the request that opens by itself, together.
  const q = useApi(
    () =>
      fetchExtraHoursRequests(queryString).then(async (d) => {
        if (!firstDone.current) await primeFirstDetail('extra-hours', d.items, openRef.current, loadExtraHoursDetail);
        return d;
      }),
    [queryString, reloadKey],
    { enabled: fitSize != null }
  );
  useEffect(() => {
    if (q.ready) firstDone.current = true;
  }, [q.ready]);
  const data = q.data ?? null;
  const items = useMemo(() => data?.items ?? [], [data]);
  const triage = useTriageSelection(items, { isPending });

  const filterDefs = useMemo(
    () => [
      { id: 'decision', label: 'Decision', options: DECISIONS, multiple: true },
      ...(isCoordinator ? [{ id: 'advisor', label: 'Advisor', options: (data?.advisors ?? []).map((a) => ({ value: a._id, label: a.fullName })), multiple: true }] : []),
      { id: 'settlementOption', label: 'Settlement option', options: [{ value: 'none', label: 'Not chosen' }, ...(data?.settlementOptions ?? []).map((o) => ({ value: o, label: settlementOptionLabel(o) }))], multiple: true },
      { id: 'settlementStatus', label: 'Settlement status', options: [{ value: 'none', label: 'Not payable yet' }, ...(data?.settlementStatuses ?? []).map((s) => ({ value: s, label: s }))], multiple: true },
    ],
    [isCoordinator, data]
  );

  const onChanged = useCallback(() => {
    const next = triage.nextAfter();
    resetTriageDetails();
    setReloadKey((k) => k + 1);
    if (next) triage.select(next, { replace: true });
  }, [triage]);

  const hasFilters = Boolean(search) || Object.keys(filters).length > 0;

  return (
    <>
      <TriageLayout
        title="Extra hours"
        actions={
          !isCoordinator && (
            <Button size="sm" variant="primary" icon="plus" onClick={() => setCreating(true)}>
              New
            </Button>
          )
        }
        search={<SearchBar value={search} onSearch={setSearch} placeholder="Search name or ID" label="Search extra-hours requests by student name or ID" />}
        filters={{ defs: filterDefs, values: filters, onChange: setFilters }}
        activeFilters={Object.keys(filters).length}
        items={items}
        loading={!q.ready && !q.error}
        refreshing={q.refreshing}
        error={q.error ? <span>{q.error} <Button size="sm" variant="secondary" onClick={q.retry}>Try again</Button></span> : null}
        openId={triage.openId}
        onOpen={triage.select}
        renderRow={(r) => ({
          title: r.student?.fullName ?? 'Unknown student',
          meta: timeAgo(r.submittedAt),
          sub: r.reference ?? '', // just the request number (EH-0000); the rest is in the open request
          pending: isPending(r),
        })}
        onPageSizeChange={setFitSize}
      pager={data ? { page, total: data.total, pageSize, onChange: setPage } : undefined}
        empty={
          <EmptyState
            icon="file"
            title={hasFilters ? 'No requests match' : 'No extra-hours requests yet'}
            description={hasFilters ? 'Try a different student name or ID, or clear a filter.' : isCoordinator ? 'Requests from advisors appear here.' : 'Use "New" to ask for extra hours.'}
            action={
              hasFilters ? (
                <Button size="sm" onClick={clearAll}>
                  Clear filters
                </Button>
              ) : null
            }
          />
        }
      >
        {triage.openId && (
          <ExtraHoursTriage key={`${triage.openId}-${reloadKey}`} id={triage.openId} isCoordinator={isCoordinator} onChanged={onChanged} />
        )}
      </TriageLayout>

      <NewExtraHoursModal
        open={creating}
        onClose={() => setCreating(false)}
        onCreated={(r) => {
          setCreating(false);
          toast(`Request ${r.reference} sent to the coordinator`);
          setReloadKey((k) => k + 1);
          if (r?._id) triage.select(r._id);
        }}
      />
    </>
  );
}
