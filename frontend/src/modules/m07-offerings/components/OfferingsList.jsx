import { useEffect, useRef } from 'react';
import { sharedRead } from '../../../api/sharedRead';
import { parallel, useApi } from '../../../hooks';
import { fetchOffering, fetchOfferings, fetchTerms } from '../api';

/**
 * MODULE 7, req 23: the LEFT side of the Course offerings page (inside the shared TriageLayout).
 * The term, search, status filter and page live in the URL (useUrlFilters), so refresh and Back keep them.
 *   const q = useOfferingsView(queryString, urlTerm, refreshKey, openId)
 *   <TriageLayout renderRow={offeringRow} … />
 */

/** The URL filters this page uses. */
export const FILTER_KEYS = ['status', 'term', 'seats'];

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

/** Demand Forecast: only the offerings that need attention can be listed (the API takes seats=short,tight). */
export const SEAT_FILTER = {
  id: 'seats',
  label: 'Seat outlook',
  options: [
    { value: 'short', label: 'Needs seats' },
    { value: 'tight', label: 'Nearly full' },
  ],
  multiple: true,
};

/**
 * One list row, two lines: the code (mono, bold) and the course name.
 * Drafts get a small "Draft" chip beside the code; the right side is only for the seats.
 * Demand Forecast: a small "Needs seats" or "Nearly full" tag appears on the right ONLY when the forecast says so; courses that are fine show nothing.
 */
export const offeringRow = (o) => {
  const seat = o.outlook?.status === 'short' || o.outlook?.status === 'tight' ? o.outlook.status : null;
  return {
    title: (
      <span className="m07-row__heading">
        <span className="m07-row__code ot-mono">{o.course.code}</span>
        {!o.isPublished && <span className="m07-draftchip">Draft</span>}
      </span>
    ),
    sub: o.course.name,
    meta: seat ? (
      <span className={`m07-seattag is-${seat}`} title={seat === 'short' ? `About ${o.outlook.expected} students expected, ${o.outlook.shortBy} more than the seats` : 'Seats are close to full'}>
        {seat === 'short' ? 'Needs seats' : 'Nearly full'}
      </span>
    ) : null,
  };
};

/**
 * Everything the first view of the page needs, started at the same time: the terms, the list, the term's totals for the
 * footer and the offering that opens by itself (the one in ?open=, else the first of the list: only that one has to wait
 * for the list). Later changes (search, status, page, a saved change) keep what is on screen; the open offering loads itself.
 *   const q = useOfferingsView(queryString, urlTerm, refreshKey, openId)  ->  useApi result; q.data = { terms, list, counts, first }
 */
export function useOfferingsView(queryString, urlTerm, refreshKey, openId, enabled = true) {
  const firstDone = useRef(false);
  const openRef = useRef(openId);
  openRef.current = openId;
  const q = useApi(
    (signal) =>
      parallel(
        {
          terms: () => sharedRead('m07:terms', fetchTerms, { ttl: 60000 }),
          list: () => fetchOfferings(queryString),
          counts: () => {
            const term = urlTerm ? `term=${encodeURIComponent(urlTerm)}&` : '';
            return sharedRead(
              `m07:counts:${urlTerm}:${refreshKey}`,
              () => Promise.all([fetchOfferings(`${term}limit=1`), fetchOfferings(`${term}status=draft&limit=1`)]).then(([all, drafts]) => ({ total: all.total, drafts: drafts.total })),
              { ttl: 30000 }
            );
          },
        },
        { optional: ['terms', 'counts'] }
      ).then(async (r) => {
        // the first view also shows the open offering: fetched as soon as its id is known, and handed to the detail
        const phone = typeof window !== 'undefined' && window.matchMedia?.('(max-width: 760px)').matches;
        const id = openRef.current || (phone ? null : r.list.items[0]?._id);
        const first = !firstDone.current && id ? await fetchOffering(id).catch(() => null) : null;
        return { ...r, first };
      }),
    [queryString, urlTerm, refreshKey],
    { enabled }
  );
  useEffect(() => {
    if (q.ready) firstDone.current = true;
  }, [q.ready]);
  return q;
}
