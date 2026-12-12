import { useCallback, useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Button, Select, SearchBar, EmptyState, TriageLayout, useTriageSelection, fitPageSize } from '../../../components/ui';
import useUrlFilters from '../../../hooks/useUrlFilters';
import { FILTER_KEYS, SEAT_FILTER, STATUS_FILTER, offeringRow, useOfferingsView } from '../components/OfferingsList';
import '../components/seat-outlook.css';
import OfferingDetail from '../components/OfferingDetail';
import NewOfferingModal from '../components/NewOfferingModal';
import CopyOfferingsModal from '../components/CopyOfferingsModal';
import '../offerings.css';

/**
 * MODULE 7: Course offerings (reqs 22, 23, 25, 26, 27), admin only. The same split view as Slot changes:
 *   left   "Course offerings" + Copy + New · the term · search + Filters (Status) · the offerings · "9 offerings · 2 drafts"
 *   right  the open offering (OfferingDetail): facts, Lectures / Tutorials / Labs, and the action bar at the bottom
 * Term, search, status, page and the open offering (?open=<id>) live in the URL.
 *   deep link (e.g. from the Admin Home): ?open=<id>&add=groups&type=tutorial opens that offering and its
 *   "Add groups" pop-up preset to that type. The old ?offering=<id> still works.
 */
export default function OfferingsPage() {
  const [params, setParams] = useSearchParams();
  // null until the list area has been measured (after the web font): the first list request then carries the final page size
  const [fitSize, setFitSize] = useState(null);
  const { search, setSearch, filters, setFilters, page, setPage, pageSize, queryString } = useUrlFilters(FILTER_KEYS, { pageSize: fitSize ?? fitPageSize() });

  const [listKey, setListKey] = useState(0); // bump it to make the list (and its totals) reload
  const [gone, setGone] = useState([]); // offerings just deleted: out of the list before the reload arrives
  const [creating, setCreating] = useState(false);
  const [copyOpen, setCopyOpen] = useState(false); // req 24

  // The term in the URL, or else the current term.
  const urlTerm = filters.term?.[0] ?? '';
  const q = useOfferingsView(queryString, urlTerm, listKey, params.get('open'), fitSize != null);
  const view = q.data;
  const terms = view?.terms?.items ?? [];
  const termId = urlTerm || terms.find((t) => t.isCurrent)?._id || '';
  const targetTerm = terms.find((t) => t._id === termId) ?? null; // the term the page shows = where copies go

  const items = (view?.list.items ?? []).filter((o) => !gone.includes(o._id));
  const total = Math.max(0, (view?.list.total ?? 0) - gone.filter((id) => (view?.list.items ?? []).some((o) => o._id === id)).length);
  const triage = useTriageSelection(items);
  const refreshList = useCallback(() => setListKey((k) => k + 1), []);
  useEffect(() => setGone([]), [listKey]);
  // the first view's offering is handed to the detail once, so it opens complete with the list
  const initialRef = useRef(null);
  const initialSet = useRef(false);
  if (view && !initialSet.current) {
    initialSet.current = true;
    initialRef.current = view.first ?? null;
  }

  // Old links (?offering=<id>) become ?open=<id>.
  const legacy = params.get('offering');
  useEffect(() => {
    if (!legacy) return;
    setParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        next.set('open', legacy);
        next.delete('offering');
        return next;
      },
      { replace: true }
    );
  }, [legacy, setParams]);

  // Picking another term closes the open offering (the list then opens the first one of that term).
  const firstRun = useRef(true);
  useEffect(() => {
    if (firstRun.current) {
      firstRun.current = false;
      return;
    }
    triage.select(null, { replace: true });
  }, [urlTerm]); // eslint-disable-line react-hooks/exhaustive-deps

  // "Add groups" asked for by the link: { id, type } until the pop-up has opened once.
  const addRequest = params.get('add') === 'groups' && triage.openId ? { id: triage.openId, type: params.get('type') } : null;
  const clearAddRequest = useCallback(
    () =>
      setParams(
        (prev) => {
          const next = new URLSearchParams(prev);
          next.delete('add');
          next.delete('type');
          return next;
        },
        { replace: true }
      ),
    [setParams]
  );

  // setFilters replaces ALL filter keys, so the term is always passed along.
  const keepTerm = (next) => setFilters({ ...next, term: filters.term ?? [] });
  const setTerm = (value) => setFilters({ ...filters, term: [value] });
  const hasFilters = Boolean(search) || Boolean(filters.status?.length) || Boolean(filters.seats?.length);
  const clearSearchAndFilters = () => {
    setSearch('');
    keepTerm({});
  };

  const counts = view?.counts;
  const footer = counts
    ? `${counts.total} offering${counts.total === 1 ? '' : 's'}${counts.drafts ? ` · ${counts.drafts} draft${counts.drafts === 1 ? '' : 's'}` : ''}`
    : null;

  return (
    <div className="m07-offerings">
      <TriageLayout
        title="Course Offerings"
        actions={
          <span className="m07-head-actions">
            <Button size="sm" variant="secondary" icon="download" disabled={!targetTerm} onClick={() => setCopyOpen(true)}>
              Copy
            </Button>
            <Button size="sm" variant="primary" icon="plus" onClick={() => setCreating(true)}>
              New
            </Button>
          </span>
        }
        tools={
          <Select
            icon="calendar"
            options={terms.map((t) => ({ value: t._id, label: t.isCurrent ? `${t.name} · current` : t.name }))}
            value={termId}
            onChange={setTerm}
            placeholder="Current term"
            width="100%"
          />
        }
        search={<SearchBar value={search} onSearch={setSearch} placeholder="Search by Code or Name" label="Search offerings by course code or name" shortcut={false} />}
        filters={{ defs: [STATUS_FILTER, SEAT_FILTER], values: filters, onChange: keepTerm }}
        activeFilters={(filters.status?.length ? 1 : 0) + (filters.seats?.length ? 1 : 0)}
        items={items}
        loading={!q.ready && !q.error}
        refreshing={q.refreshing}
        error={q.error ? <span className="m07-error">{q.error} <Button size="sm" variant="secondary" onClick={q.retry}>Try again</Button></span> : null}
        openId={triage.openId}
        onOpen={triage.select}
        renderRow={offeringRow}
        onPageSizeChange={setFitSize}
        pager={{ page, total, pageSize, onChange: setPage }}
        footer={footer}
        placeholder="Pick an offering on the left to see its groups, times and seats."
        empty={
          hasFilters ? (
            <EmptyState
              icon="search"
              title="No offerings match"
              description="Try another search or clear the filter."
              action={
                <Button size="sm" onClick={clearSearchAndFilters}>
                  Clear filters
                </Button>
              }
            />
          ) : (
            <EmptyState
              icon="layers"
              title="No offerings in this term yet"
              description="Copy them from an earlier term, or create them one by one."
              action={
                <span className="m07-empty-actions">
                  <Button variant="primary" icon="download" disabled={!targetTerm} onClick={() => setCopyOpen(true)}>
                    Copy from another term
                  </Button>
                  <Button variant="secondary" icon="plus" onClick={() => setCreating(true)}>
                    New offering
                  </Button>
                </span>
              }
            />
          )
        }
      >
        {triage.openId && (
          <OfferingDetail
            offeringId={triage.openId}
            initial={initialRef.current}
            onInitialUsed={() => (initialRef.current = null)}
            onChanged={refreshList}
            onDeleted={(id) => {
              setGone((g) => [...g, id]); // so the list doesn't re-open the deleted offering before it reloads
              triage.select(null, { replace: true });
              refreshList();
            }}
            openAddGroups={addRequest}
            onAddGroupsOpened={clearAddRequest}
          />
        )}
      </TriageLayout>

      <CopyOfferingsModal
        open={copyOpen}
        terms={terms}
        target={targetTerm}
        onClose={() => setCopyOpen(false)}
        onCopied={refreshList}
        onReviewSeats={() => keepTerm({ seats: ['short', 'tight'] })}
      />

      <NewOfferingModal
        open={creating}
        termId={termId}
        onClose={() => setCreating(false)}
        onCreated={(offering) => {
          triage.select(offering._id); // open the new offering on the right, ready for its groups
          refreshList();
        }}
      />
    </div>
  );
}
