import { useEffect, useState } from 'react';
import { Card, CardHeader, SearchBar, SegmentedControl, DataTable, Pagination, StatusBadge, EmptyState, Alert, Checkbox, Button, useToast } from '../../../components/ui';
import useUrlFilters from '../../../hooks/useUrlFilters';
import { errorMessage } from '../../../api/client';
import { fetchOfferings, setPublished } from '../api';

/**
 * MODULE 7, req 23: the LEFT panel of the Course offerings page.
 * Shows the offerings of the current term, with search and the All / Published / Drafts tabs.
 *
 *   <OfferingsList selectedId={selectedId} onSelect={setSelectedId} refreshKey={refreshKey} onPublished={refreshDetail} />
 *   Tick offerings with the checkboxes, then Publish or Unpublish them together (req 27). All or nothing.
 *   Changing `refreshKey` (any new number) loads the list again, e.g. after an offering was created or changed.
 *
 * It does not know about the right panel: it only tells its parent which offering was clicked.
 */

const TABS = [
  { value: 'all', label: 'All' },
  { value: 'published', label: 'Published' },
  { value: 'draft', label: 'Drafts' },
];
const FILTER_KEYS = ['status']; // the tab is kept in the URL as ?status=published

/** { lecture: 1, tutorial: 5, lab: 3 }  ->  "1 L · 5 T · 3 Lab" */
function groupSummary({ lecture, tutorial, lab }) {
  const parts = [lecture && `${lecture} L`, tutorial && `${tutorial} T`, lab && `${lab} Lab`].filter(Boolean);
  return parts.length ? parts.join(' · ') : 'No groups yet';
}

export default function OfferingsList({ selectedId, onSelect, refreshKey = 0, onPublished }) {
  const toast = useToast();
  const { search, setSearch, filters, setFilters, page, setPage, pageSize, queryString } = useUrlFilters(FILTER_KEYS);
  const [data, setData] = useState({ items: [], total: 0, term: null });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [checked, setChecked] = useState([]); // ids ticked for bulk publish / unpublish
  const [busy, setBusy] = useState(null); // 'publish' | 'unpublish' while saving
  const [bulkError, setBulkError] = useState('');
  const [reloadKey, setReloadKey] = useState(0);

  const status = filters.status?.[0] ?? 'all';
  const hasFilters = Boolean(search) || status !== 'all';

  // Load the list again whenever the search, the tab or the page changes (or the parent asks with refreshKey).
  useEffect(() => {
    let cancelled = false; // ignore an old answer that arrives after a newer request
    setLoading(true);
    setError('');
    fetchOfferings(queryString)
      .then((res) => {
        if (!cancelled) setData(res);
      })
      .catch((err) => {
        if (!cancelled) setError(errorMessage(err));
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [queryString, refreshKey, reloadKey]);

  // A new search / tab / page shows other offerings, so start with nothing ticked.
  useEffect(() => {
    setChecked([]);
    setBulkError('');
  }, [queryString]);

  const visibleIds = data.items.map((o) => o._id);
  const allChecked = visibleIds.length > 0 && visibleIds.every((id) => checked.includes(id));
  const toggle = (id) => setChecked((ids) => (ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id]));
  const toggleAll = () => setChecked(allChecked ? [] : visibleIds);

  const bulk = async (isPublished) => {
    setBusy(isPublished ? 'publish' : 'unpublish');
    setBulkError('');
    try {
      const { updated } = await setPublished(checked, isPublished);
      toast(`${updated} offering${updated === 1 ? '' : 's'} ${isPublished ? 'published' : 'unpublished'}`);
      setChecked([]);
      setReloadKey((k) => k + 1);
      onPublished?.();
    } catch (err) {
      // the server lists every offering that blocked it; nothing was changed
      const details = err?.response?.data?.details;
      setBulkError(Array.isArray(details) && details.length > 1 ? `Nothing was changed. ${details.map((d) => d.message).join(' · ')}` : errorMessage(err));
    } finally {
      setBusy(null);
    }
  };

  // Open the first offering automatically, so the right panel isn't empty when there is data.
  // Only when a FRESH list arrives: right after a delete the selection is cleared while the old list
  // (which still contains the deleted offering) is on screen, and we must not re-open that one.
  useEffect(() => {
    if (!selectedId && data.items.length > 0) onSelect(data.items[0]._id);
  }, [data.items]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <Card>
      <CardHeader
        title={data.term?.name ?? 'Current term'}
        icon="layers"
        action={<span className="ot-muted">{data.total} offerings</span>}
      />

      <div className="ot-col">
        <SearchBar value={search} onSearch={setSearch} placeholder="Search by course code or name" />

        <SegmentedControl
          label="Show offerings"
          options={TABS}
          value={status}
          onChange={(value) => setFilters({ status: value === 'all' ? [] : [value] })}
        />

        {error && <Alert tone="danger">{error}</Alert>}
        {bulkError && <Alert tone="danger">{bulkError}</Alert>}

        {checked.length > 0 && (
          <div className="ot-row" style={{ justifyContent: 'space-between', flexWrap: 'wrap' }}>
            <span className="ot-muted">{checked.length} selected</span>
            <div className="ot-row">
              <Button size="sm" variant="primary" icon="check" loading={busy === 'publish'} disabled={Boolean(busy)} onClick={() => bulk(true)}>
                Publish
              </Button>
              <Button size="sm" variant="secondary" icon="x" loading={busy === 'unpublish'} disabled={Boolean(busy)} onClick={() => bulk(false)}>
                Unpublish
              </Button>
              <Button size="sm" variant="ghost" onClick={() => setChecked([])}>
                Clear
              </Button>
            </div>
          </div>
        )}

        <DataTable
          caption="Course offerings"
          loading={loading}
          rows={data.items}
          onRowClick={(offering) => onSelect(offering._id)}
          columns={[
            {
              key: 'select',
              header: <Checkbox aria-label="Select all offerings on this page" checked={allChecked} onChange={toggleAll} />,
              render: (o) => (
                // a click here ticks the box; it must not also open the offering
                <span onClick={(e) => e.stopPropagation()} onKeyDown={(e) => e.stopPropagation()}>
                  <Checkbox aria-label={`Select ${o.course.code}`} checked={checked.includes(o._id)} onChange={() => toggle(o._id)} />
                </span>
              ),
            },
            {
              key: 'course',
              header: 'Course',
              render: (o) => (
                <div>
                  <span className="ot-mono" style={o._id === selectedId ? { color: 'var(--primary)', fontWeight: 700 } : undefined}>
                    {o.course.code}
                  </span>
                  <div className="ot-muted">{o.course.name}</div>
                  <div className="ot-muted">{groupSummary(o.groupCounts)}</div>
                </div>
              ),
            },
            { key: 'status', header: 'Status', render: (o) => <StatusBadge status={o.isPublished ? 'Published' : 'Draft'} /> },
          ]}
          empty={
            <EmptyState
              title={hasFilters ? 'No offerings match' : 'No offerings yet'}
              description={hasFilters ? 'Try a different search or switch tabs.' : 'Offerings created for this term will appear here.'}
            />
          }
        />

        <Pagination page={page} total={data.total} pageSize={pageSize} onChange={setPage} />
      </div>
    </Card>
  );
}