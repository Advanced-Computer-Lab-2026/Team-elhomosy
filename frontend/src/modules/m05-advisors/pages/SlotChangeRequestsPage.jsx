import { useCallback, useEffect, useMemo, useState } from 'react';
import { SearchBar, EmptyState, Button, TriageLayout, useTriageSelection, timeAgo, fitPageSize } from '../../../components/ui';
import { useUrlFilters } from '../../../hooks';
import { useAuth } from '../../../context/AuthContext';
import { errorMessage } from '../../../api/client';
import { fetchSlotChangeRequests, fetchSlotChangeFilterOptions } from '../api';
import SlotChangeTriage from '../components/SlotChangeTriage';
import { SLOT_CHANGE_STATUS_LABELS, slotTypeLabel } from '../utils';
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
 * MODULE 5 (reqs 43-48): advising students' slot-change requests as a split triage view.
 *  - 43: an Advisor sees their CURRENT advising students' requests; the Coordinator sees all of them
 *  - 44: search by student ID, student name or course code
 *  - 45: filter by status, Advisor (Coordinator only), course and submission date range
 *  - 46-48: the open request on the right (SlotChangeTriage), with the alternatives and the decision
 * Search, filters, page and the open request (?open=) live in the URL.
 */
export default function SlotChangeRequestsPage() {
  const { user } = useAuth();
  const isCoordinator = user?.role === 'coordinator';
  const [fitSize, setFitSize] = useState(fitPageSize);
  const { search, setSearch, filters, setFilters, page, setPage, pageSize, queryString } = useUrlFilters(FILTER_KEYS, { pageSize: fitSize });
  const [data, setData] = useState({ items: [], total: 0 });
  const [options, setOptions] = useState({ courses: [], advisors: [] });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [reloadKey, setReloadKey] = useState(0);
  const triage = useTriageSelection(data.items, { isPending });

  useEffect(() => {
    let cancelled = false;
    fetchSlotChangeFilterOptions()
      .then((res) => !cancelled && setOptions(res))
      .catch(() => {}); // the status filter and search still work
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError('');
    fetchSlotChangeRequests(apiQuery(queryString))
      .then((res) => !cancelled && setData(res))
      .catch((err) => !cancelled && setError(errorMessage(err)))
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, [queryString, reloadKey]);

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
    setReloadKey((k) => k + 1);
    if (next) triage.select(next, { replace: true });
  }, [triage]);

  return (
    <TriageLayout
      title="Slot changes"
      search={<SearchBar value={search} onSearch={setSearch} placeholder="Search" />}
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
              <div className="ot-filterdlg__dates">
                <label>
                  From
                  <input type="date" value={from} max={to || undefined} onChange={(e) => setDates({ from: e.target.value, to })} />
                </label>
                <label>
                  To
                  <input type="date" value={to} min={from || undefined} onChange={(e) => setDates({ from, to: e.target.value })} />
                </label>
              </div>
            ),
          },
        ],
      }}
      activeFilters={new Set(Object.keys(filters).map((k) => (k === "to" ? "from" : k))).size}
      items={data.items}
      loading={loading}
      error={error}
      openId={triage.openId}
      onOpen={triage.select}
      renderRow={(r) => ({
        title: r.student?.fullName ?? 'Unknown student',
        meta: timeAgo(r.createdAt),
        sub: `${r.course?.code ?? ''} ${slotTypeLabel(r.slotType).toLowerCase()} ${r.currentGroup?.groupNumber ?? ''}${r.note ? ` · "${r.note}"` : ''}`,
        pending: isPending(r),
      })}
      onPageSizeChange={setFitSize}
      pager={{ page, total: data.total, pageSize, onChange: setPage }}
      empty={
        <EmptyState
          icon="swap"
          title={hasFilters ? 'No requests match' : 'No slot-change requests yet'}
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
      {triage.openId && <SlotChangeTriage key={`${triage.openId}-${reloadKey}`} id={triage.openId} onDecided={onDecided} />}
    </TriageLayout>
  );
}
