import { useEffect, useState } from 'react';
import { errorMessage } from '../../../api/client';
import { fetchOfferings } from '../api';

/**
 * MODULE 7, req 23: the LEFT side of the Course offerings page (inside the shared TriageLayout).
 * The term, search, status filter and page live in the URL (useUrlFilters), so refresh and Back keep them.
 *   const list = useOfferingsList(queryString, termId, refreshKey)  ->  { data, loading, error, counts, retry }
 *   <TriageLayout renderRow={offeringRow} … />
 */

/** The URL filters this page uses. */
export const FILTER_KEYS = ['status', 'term'];

/** Inside "Filters": one status at a time (the API takes status=published | draft). */
export const STATUS_FILTER = {
  id: 'status',
  label: 'Status',
  options: [
    { value: 'published', label: 'Published' },
    { value: 'draft', label: 'Draft' },
  ],
  multiple: false,
};

/** One list row, two lines: the code (mono, bold) and the course name. Drafts get the grey dot and "Draft". */
export const offeringRow = (o) => ({
  title: <span className="m07-row__code ot-mono">{o.course.code}</span>,
  sub: o.course.name,
  meta: o.isPublished ? null : 'Draft',
  pending: !o.isPublished,
});

/**
 * The offerings of the chosen term for the list, plus the term's totals for the footer
 * ("9 offerings · 2 drafts", whatever the search or status filter shows).
 */
export function useOfferingsList(queryString, termId, refreshKey = 0) {
  const [data, setData] = useState({ items: [], total: 0, term: null });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [counts, setCounts] = useState(null);
  const [retryKey, setRetryKey] = useState(0);

  useEffect(() => {
    let cancelled = false; // ignore an old answer that arrives after a newer request
    setLoading(true);
    setError('');
    fetchOfferings(queryString)
      .then((res) => !cancelled && setData(res))
      .catch((err) => !cancelled && setError(errorMessage(err)))
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, [queryString, refreshKey, retryKey]);

  useEffect(() => {
    let cancelled = false;
    const term = termId ? `term=${encodeURIComponent(termId)}&` : '';
    Promise.all([fetchOfferings(`${term}limit=1`), fetchOfferings(`${term}status=draft&limit=1`)])
      .then(([all, drafts]) => !cancelled && setCounts({ total: all.total, drafts: drafts.total }))
      .catch(() => !cancelled && setCounts(null));
    return () => {
      cancelled = true;
    };
  }, [termId, refreshKey, retryKey]);

  /** Drop an offering from the list right away (after deleting it), before the reload arrives. */
  const remove = (id) => setData((d) => ({ ...d, items: d.items.filter((o) => o._id !== id), total: Math.max(0, d.total - 1) }));

  return { data, loading, error, counts, remove, retry: () => setRetryKey((k) => k + 1) };
}
