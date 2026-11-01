import { useCallback, useEffect, useRef, useState } from 'react';
import { PageHeader, Button, Select, SearchBar, SegmentedControl, Alert, useToast } from '../../../components/ui';
import useUrlFilters from '../../../hooks/useUrlFilters';
import { errorMessage } from '../../../api/client';
import { fetchTerms, setPublished } from '../api';
import OfferingsList, { FILTER_KEYS } from '../components/OfferingsList';
import OfferingDetail from '../components/OfferingDetail';
import NewOfferingDrawer from '../components/NewOfferingDrawer';
import CopyOfferingsDrawer from '../components/CopyOfferingsDrawer';

/**
 * MODULE 7: Course offerings (reqs 22, 23, 25, 26, 27), admin only. Layout from the wireframe:
 *   header   title  ·  [N selected | Publish | Unpublish]  ·  Copy from another term  ·  New offering
 *   An empty term offers both ways to start: copy a previous term's offerings (req 24) or create one (req 22).
 *   toolbar  term picker  ·  search  ·  All / Published / Drafts      (kept in the URL)
 *   panels   offerings of that term on the left, the selected offering on the right
 */

const TABS = [
  { value: 'all', label: 'All' },
  { value: 'published', label: 'Published' },
  { value: 'draft', label: 'Drafts' },
];

export default function OfferingsPage() {
  const toast = useToast();
  const { search, setSearch, filters, setFilters } = useUrlFilters(FILTER_KEYS); // the list reads the same URL

  const [terms, setTerms] = useState([]);
  const [selectedId, setSelectedId] = useState(null);
  const [listKey, setListKey] = useState(0); // bump it to make the list reload
  const [detailKey, setDetailKey] = useState(0); // bump it to make the right panel reload
  const [creating, setCreating] = useState(false);
  const [copyOpen, setCopyOpen] = useState(false); // req 24
  const [checked, setChecked] = useState([]); // ticked offerings, for bulk publish
  const [busy, setBusy] = useState(null); // 'publish' | 'unpublish' while saving
  const [bulkError, setBulkError] = useState('');

  const refreshList = useCallback(() => setListKey((k) => k + 1), []);
  const refreshDetail = useCallback(() => setDetailKey((k) => k + 1), []);

  useEffect(() => {
    fetchTerms()
      .then((res) => setTerms(res.items))
      .catch(() => setTerms([])); // the page still works on the current term
  }, []);

  // The term in the URL, or else the current term. Picking another term starts fresh.
  const urlTerm = filters.term?.[0] ?? '';
  const termId = urlTerm || terms.find((t) => t.isCurrent)?._id || '';
  const targetTerm = terms.find((t) => t._id === termId) ?? null; // the term the page shows = where copies go
  const status = filters.status?.[0] ?? 'all';
  const firstRun = useRef(true);
  useEffect(() => {
    if (firstRun.current) {
      firstRun.current = false;
      return;
    }
    setSelectedId(null); // the list then opens the first offering of that term
  }, [urlTerm]);

  // Another term, search or tab shows other offerings, so nothing stays ticked.
  useEffect(() => {
    setChecked([]);
    setBulkError('');
  }, [urlTerm, search, status]);

  // setFilters replaces ALL filters, so always pass both keys.
  const setTerm = (value) => setFilters({ ...filters, term: [value] });
  const setStatus = (value) => setFilters({ ...filters, status: value === 'all' ? [] : [value] });

  const bulk = async (isPublished) => {
    setBusy(isPublished ? 'publish' : 'unpublish');
    setBulkError('');
    try {
      const { updated } = await setPublished(checked, isPublished);
      toast(`${updated} offering${updated === 1 ? '' : 's'} ${isPublished ? 'published' : 'unpublished'}`);
      setChecked([]);
      refreshList();
      refreshDetail();
    } catch (err) {
      // the server lists every offering that blocked it; nothing was changed
      const details = err?.response?.data?.details;
      setBulkError(Array.isArray(details) && details.length > 1 ? `Nothing was changed. ${details.map((d) => d.message).join(' · ')}` : errorMessage(err));
    } finally {
      setBusy(null);
    }
  };

  return (
    <>
      <PageHeader
        title="Course offerings"
        subtitle="Turn catalogue courses into real classes for a term: groups, times, rooms and seats."
        actions={
          <div className="ot-row">
            {checked.length > 0 && (
              <div
                className="ot-row"
                style={{ gap: 2, padding: '2px 2px 2px 12px', border: '1px solid var(--border)', borderRadius: 'var(--radius-control)', background: 'var(--surface)' }}
              >
                <span className="ot-muted">{checked.length} selected</span>
                <Button size="sm" variant="ghost" icon="eye" loading={busy === 'publish'} disabled={Boolean(busy)} onClick={() => bulk(true)}>
                  Publish
                </Button>
                <Button size="sm" variant="ghost" icon="x" loading={busy === 'unpublish'} disabled={Boolean(busy)} onClick={() => bulk(false)}>
                  Unpublish
                </Button>
                <Button size="sm" variant="ghost" onClick={() => setChecked([])}>
                  Clear
                </Button>
              </div>
            )}
            <Button variant="secondary" icon="download" disabled={!targetTerm} onClick={() => setCopyOpen(true)}>
              Copy from another term
            </Button>
            <Button variant="primary" icon="plus" onClick={() => setCreating(true)}>
              New offering
            </Button>
          </div>
        }
      />

      <div className="ot-row" style={{ flexWrap: 'wrap', marginBottom: 'var(--space-4)' }}>
        <Select
          icon="calendar"
          options={terms.map((t) => ({ value: t._id, label: t.isCurrent ? `${t.name} (current)` : t.name }))}
          value={termId}
          onChange={setTerm}
          placeholder="Current term"
          width={240}
        />
        <div style={{ flex: 1, minWidth: 240 }}>
          <SearchBar value={search} onSearch={setSearch} placeholder="Search offerings by code or name" />
        </div>
        <SegmentedControl label="Show offerings" options={TABS} value={status} onChange={setStatus} />
      </div>

      {bulkError && <Alert tone="danger">{bulkError}</Alert>}

      <div style={{ display: 'grid', gridTemplateColumns: 'minmax(260px, 1fr) minmax(0, 2.2fr)', gap: 'var(--space-4)', alignItems: 'start' }}>
        <OfferingsList
          selectedId={selectedId}
          onSelect={setSelectedId}
          refreshKey={listKey}
          checked={checked}
          onCheckedChange={setChecked}
          emptyAction={
            // an empty term: the two ways to fill it
            <div className="ot-row" style={{ flexWrap: 'wrap', justifyContent: 'center' }}>
              <Button variant="primary" icon="download" disabled={!targetTerm} onClick={() => setCopyOpen(true)}>
                Copy from another term
              </Button>
              <Button variant="secondary" icon="plus" onClick={() => setCreating(true)}>
                Create an offering
              </Button>
            </div>
          }
        />
        <OfferingDetail
          offeringId={selectedId}
          refreshKey={detailKey}
          onChanged={refreshList}
          onDeleted={() => {
            setSelectedId(null); // the list then opens its first offering by itself
            refreshList();
          }}
        />
      </div>

      <CopyOfferingsDrawer open={copyOpen} terms={terms} target={targetTerm} onClose={() => setCopyOpen(false)} onCopied={refreshList} />

      <NewOfferingDrawer
        open={creating}
        termId={termId}
        onClose={() => setCreating(false)}
        onCreated={(offering) => {
          setSelectedId(offering._id); // open the new offering on the right, ready for its groups
          refreshList();
        }}
      />
    </>
  );
}