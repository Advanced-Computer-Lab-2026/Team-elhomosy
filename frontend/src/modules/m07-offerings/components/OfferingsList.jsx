import { useEffect, useState } from 'react';
import { Card, Pagination, StatusBadge, EmptyState, Alert, Checkbox, Spinner } from '../../../components/ui';
import useUrlFilters from '../../../hooks/useUrlFilters';
import { errorMessage } from '../../../api/client';
import { fetchOfferings } from '../api';

/**
 * MODULE 7, req 23: the LEFT panel of the Course offerings page: the offerings of the chosen term
 * as compact cards (from the wireframe). The term picker, search and tabs live in the toolbar at the
 * top of the page; they are stored in the URL, so this panel simply reads them from there.
 *
 *   <OfferingsList selectedId={id} onSelect={setId} refreshKey={listKey} checked={ids} onCheckedChange={setIds} emptyAction={<buttons/>} />
 *   - checked / onCheckedChange: the ticked offerings, for Publish / Unpublish in the page header (req 27)
 */

/** The URL filters this page uses. The page toolbar and this list must use the same ones. */
export const FILTER_KEYS = ['status', 'term'];

/** { lecture: 1, tutorial: 5, lab: 3 }  ->  "1 L · 5 T · 3 Lab" */
function groupSummary({ lecture, tutorial, lab }) {
  const parts = [lecture && `${lecture} L`, tutorial && `${tutorial} T`, lab && `${lab} Lab`].filter(Boolean);
  return parts.length ? parts.join(' · ') : 'No groups yet';
}

export default function OfferingsList({ selectedId, onSelect, refreshKey = 0, checked = [], onCheckedChange, emptyAction }) {
  const { search, filters, page, setPage, pageSize, queryString } = useUrlFilters(FILTER_KEYS);
  const [data, setData] = useState({ items: [], total: 0, term: null });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const hasFilters = Boolean(search) || Boolean(filters.status?.length);

  // Load the list again whenever the term, search, tab or page changes (or the page asks with refreshKey).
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
  }, [queryString, refreshKey]);

  // Open the first offering automatically, so the right panel isn't empty when there is data.
  // Only when a FRESH list arrives: right after a delete the selection is cleared while the old list
  // (which still contains the deleted offering) is on screen, and we must not re-open that one.
  useEffect(() => {
    if (!selectedId && data.items.length > 0) onSelect(data.items[0]._id);
  }, [data.items]); // eslint-disable-line react-hooks/exhaustive-deps

  const visibleIds = data.items.map((o) => o._id);
  const allChecked = visibleIds.length > 0 && visibleIds.every((id) => checked.includes(id));
  const toggle = (id) => onCheckedChange?.(checked.includes(id) ? checked.filter((x) => x !== id) : [...checked, id]);
  const toggleAll = () => onCheckedChange?.(allChecked ? [] : visibleIds);

  return (
    <Card>
      <div className="ot-col">
        <div className="ot-row" style={{ justifyContent: 'space-between' }}>
          <strong>
            {data.total} offering{data.total === 1 ? '' : 's'}
          </strong>
          {data.items.length > 0 && <Checkbox label="Select all" checked={allChecked} onChange={toggleAll} />}
        </div>

        {error && <Alert tone="danger">{error}</Alert>}

        {loading ? (
          <Spinner />
        ) : data.items.length === 0 ? (
          <EmptyState
            icon="layers"
            title={hasFilters ? 'No offerings match' : 'No offerings in this term yet'}
            description={hasFilters ? 'Try a different search or switch tabs.' : 'Copy them from an earlier term, or create them one by one.'}
            action={hasFilters ? undefined : emptyAction}
          />
        ) : (
          <ul className="ot-col" style={{ gap: 6, listStyle: 'none', margin: 0, padding: 0 }} aria-label="Course offerings">
            {data.items.map((o) => {
              const selected = o._id === selectedId;
              return (
                <li key={o._id} className={`ot-listitem ot-listitem--bordered${selected ? ' ot-listitem--selected' : ''}`}>
                  <Checkbox aria-label={`Select ${o.course.code}`} checked={checked.includes(o._id)} onChange={() => toggle(o._id)} />
                  <button
                    type="button"
                    className="ot-listitem__body"
                    aria-current={selected ? 'true' : undefined}
                    onClick={() => onSelect(o._id)}
                    style={{ background: 'none', border: 0, padding: 0, cursor: 'pointer', textAlign: 'left', color: 'inherit' }}
                  >
                    <span className="ot-listitem__title ot-mono">{o.course.code}</span>
                    <span className="ot-listitem__sub" style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                      {o.course.name}
                    </span>
                    <span className="ot-listitem__sub">{groupSummary(o.groupCounts)}</span>
                    {o.conflictCount > 0 && (
                      <span className="ot-listitem__sub" style={{ color: 'var(--danger)' }}>
                        ⚠ {o.conflictCount === 1 ? '1 group clashes' : `${o.conflictCount} groups clash`}
                      </span>
                    )}
                  </button>
                  <StatusBadge status={o.isPublished ? 'Published' : 'Draft'} />
                </li>
              );
            })}
          </ul>
        )}

        <Pagination page={page} total={data.total} pageSize={pageSize} onChange={setPage} />
      </div>
    </Card>
  );
}