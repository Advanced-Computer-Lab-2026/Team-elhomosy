import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Button, Calendar, EmptyState, SearchBar, TriageLayout, fitPageSize, primeFirstDetail, resetTriageDetails, timeAgo, useTriageSelection } from '../../../components/ui';
import { parallel, useApi, useUrlFilters } from '../../../hooks';
import { sharedRead } from '../../../api/sharedRead';
import { useAuth } from '../../../context/AuthContext';
import { fetchSlotChangeRequests, fetchSlotChangeFilterOptions } from '../api';
import SlotChangeTriage, { loadSlotDetail } from '../components/SlotChangeTriage';
import { SLOT_CHANGE_STATUS_LABELS, groupShort } from '../utils';
import '../slot-changes.css';

const dayLabel = (d) => new Date(`${d}T00:00:00`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
const FILTER_KEYS = ['status', 'advisor', 'course', 'from', 'to'];
const toOptions = (labels) => Object.entries(labels).map(([value, label]) => ({ value, label }));
const isPending = (r) => r.status === 'pending';

/** The URL keeps plain dates (YYYY-MM-DD); the API gets the start / end of those LOCAL days, so "to" is inclusive. */
function apiQuery(queryString) {
  const p = new URLSearchParams(queryString);
  const from = p.get('from');
  const to = p.get('to');
  if (from) p.set('from', new Date(`${from}T00:00:00`).toISOString());
  if (to) p.set('to', new Date(`${to}T23:59:59.999`).toISOString());
  return p.toString();
}

/**
 * MODULE 5 (reqs 43-48): advising students' slot change requests as a split triage view.
 *  - 43: an Advisor sees their CURRENT advising students' requests; the Coordinator sees all of them
 *  - 44: search by student ID, student name or course code
 *  - 45: filter by status, Advisor (Coordinator only), course and submission date range
 *  - 46-48: the open request on the right (SlotChangeTriage), with the alternatives and the decision
 * Search, filters, page and the open request (?open=) live in the URL.
 */
export default function SlotChangeRequestsPage() {
  const { user } = useAuth();
  const isCoordinator = user?.role === 'coordinator';
  // null until the list area has been measured (after the web font): the first list request then carries the final page size
  const [fitSize, setFitSize] = useState(null);
  const { search, setSearch, filters, setFilters, page, setPage, pageSize, queryString } = useUrlFilters(FILTER_KEYS, { pageSize: fitSize ?? fitPageSize() });
  const [reloadKey, setReloadKey] = useState(0);
  const [params] = useSearchParams();
  const openRef = useRef(null);
  openRef.current = params.get('open');
  const firstDone = useRef(false);
  // The first view: the list, the filter options and the request that opens by itself (with its alternatives), together.
  const q = useApi(
    () =>
      parallel(
        {
          list: () => fetchSlotChangeRequests(apiQuery(queryString)),
          options: () => sharedRead('m05:slot-options', fetchSlotChangeFilterOptions, { ttl: 60000 }),
        },
        { optional: ['options'] }
      ).then(async (r) => {
        if (!firstDone.current) await primeFirstDetail('slot', r.list.items, openRef.current, (id) => loadSlotDetail(id, isPending(r.list.items.find((x) => x._id === id) ?? { status: 'pending' })));
        return r;
      }),
    [queryString, reloadKey],
    { enabled: fitSize != null }
  );
  useEffect(() => {
    if (q.ready) firstDone.current = true;
  }, [q.ready]);
  const data = q.data?.list ?? { items: [], total: 0 };
  const options = q.data?.options ?? { courses: [], advisors: [] };
  const triage = useTriageSelection(data.items, { isPending });
  const pendingHint = isPending(triage.selected ?? { status: 'pending' });

  const filterDefs = useMemo(
    () => [
      { id: 'status', label: 'Status', options: toOptions(SLOT_CHANGE_STATUS_LABELS), multiple: true },
      ...(isCoordinator
        ? [{ id: 'advisor', label: 'Advisor', options: [{ value: 'none', label: 'Unassigned' }, ...options.advisors.map((a) => ({ value: a._id, label: a.fullName }))], multiple: true }]
        : []),
      { id: 'course', label: 'Course', options: options.courses.map((c) => ({ value: c._id, label: `${c.code} · ${c.name}` })), multiple: true },
    ],
    [isCoordinator, options]
  );

  const from = filters.from?.[0] ?? '';
  const to = filters.to?.[0] ?? '';
  const setDates = (range) => setFilters({ ...filters, from: range.from ? [range.from] : [], to: range.to ? [range.to] : [] });
  const hasFilters = Boolean(search) || Object.keys(filters).length > 0;
  const clearAll = () => {
    setSearch('');
    setFilters({});
  };

  // After a decision: refresh the list and open the next request still waiting.
  const onDecided = useCallback(() => {
    const next = triage.nextAfter();
    resetTriageDetails();
    setReloadKey((k) => k + 1);
    if (next) triage.select(next, { replace: true });
  }, [triage]);

  return (
    <TriageLayout
      title="Slot Changes"
      search={<SearchBar value={search} onSearch={setSearch} placeholder="Name, ID, course code" label="Search slot change requests by student ID, student name or course code" />}
      filters={{
        defs: filterDefs,
        values: filters,
        onChange: setFilters,
        extra: [
          {
            id: 'dates',
            label: 'Submitted between',
            onClear: () => setDates({ from: '', to: '' }),
            summary: from || to ? `${from ? dayLabel(from) : '…'} – ${to ? dayLabel(to) : '…'}` : '',
            content: (
              <Calendar mode="range" value={{ from, to }} onChange={setDates} />
            ),
          },
        ],
      }}
      activeFilters={new Set(Object.keys(filters).map((k) => (k === "to" ? "from" : k))).size}
      items={data.items}
      loading={!q.ready && !q.error}
      refreshing={q.refreshing}
      error={q.error ? <span>{q.error} <Button size="sm" variant="secondary" onClick={q.retry}>Try again</Button></span> : null}
      openId={triage.openId}
      onOpen={triage.select}
      renderRow={(r) => ({
        title: r.student?.fullName ?? 'Unknown student',
        meta: timeAgo(r.createdAt),
        sub: `${r.course?.code ?? ''} · ${groupShort(r.slotType, r.currentGroup?.groupNumber)}`,
        pending: isPending(r),
      })}
      onPageSizeChange={setFitSize}
      pager={{ page, total: data.total, pageSize, onChange: setPage }}
      empty={
        <EmptyState
          icon="swap"
          title={hasFilters ? 'No requests match' : 'No slot change requests yet'}
          description={hasFilters ? 'Try another search or clear a filter.' : 'Requests appear here when advising students ask to change a lecture, tutorial or lab group.'}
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
      {triage.openId && <SlotChangeTriage key={`${triage.openId}-${reloadKey}`} id={triage.openId} pendingHint={pendingHint} onDecided={onDecided} />}
    </TriageLayout>
  );
}
