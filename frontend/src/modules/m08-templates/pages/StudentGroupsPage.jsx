import { useEffect, useMemo, useState } from 'react';
import {
  Alert, Button, Checkbox, DataTable, EmptyState, FilterBar, NameCell, PageHeader, Pagination, SearchBar, Tag,
} from '../../../components/ui';
import useUrlFilters from '../../../hooks/useUrlFilters';
import { errorMessage } from '../../../api/client';
import { fetchGroupStudents } from '../api';
import AssignGroupModal from '../components/AssignGroupModal';

const FILTER_KEYS = ['major', 'semester', 'group'];
const SEMESTERS = Array.from({ length: 10 }, (_, i) => String(i + 1));

/**
 * Student groups (Module 8, req 30, coordinator): every normal student and the study group they follow this term.
 * Search, filter (major, semester, study group or "No group"), tick students, then "Assign to group…" puts them in
 * one study group: their processed schedule becomes that group's template. Filters live in the URL
 * (?major=CS&semester=7&group=7CS1), so the Templates page can link here for one group.
 */
export default function StudentGroupsPage() {
  const { search, setSearch, filters, setFilters, page, setPage, pageSize, queryString } = useUrlFilters(FILTER_KEYS);
  const [data, setData] = useState({ items: [], total: 0, groups: [], term: null });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [picked, setPicked] = useState(() => new Map()); // id -> student, kept across pages and filters
  const [assignOpen, setAssignOpen] = useState(false);
  const [reload, setReload] = useState(0);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError('');
    fetchGroupStudents(queryString)
      .then((d) => !cancelled && setData(d))
      .catch((err) => !cancelled && setError(errorMessage(err)))
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, [queryString, reload]);

  const filterDefs = useMemo(
    () => [
      { id: 'major', label: 'Major', options: ['CS', 'DMET'], multiple: true },
      { id: 'semester', label: 'Semester', options: SEMESTERS, multiple: true },
      { id: 'group', label: 'Study group', multiple: true, options: [{ value: 'none', label: 'No group' }, ...data.groups] },
    ],
    [data.groups]
  );

  const toggle = (s) =>
    setPicked((cur) => {
      const next = new Map(cur);
      if (next.has(s._id)) next.delete(s._id);
      else next.set(s._id, s);
      return next;
    });
  const pageAllPicked = data.items.length > 0 && data.items.every((s) => picked.has(s._id));
  const togglePage = () =>
    setPicked((cur) => {
      const next = new Map(cur);
      data.items.forEach((s) => (pageAllPicked ? next.delete(s._id) : next.set(s._id, s)));
      return next;
    });

  const hasFilters = search || Object.keys(filters).length > 0;
  const pickedList = [...picked.values()];

  return (
    <>
      <PageHeader
        title="Student groups"
        subtitle={`Normal students and the study group they follow${data.term ? ` in ${data.term.name}` : ''}. A student's schedule is their group's timetable.`}
        actions={
          <Button variant="primary" icon="userPlus" onClick={() => setAssignOpen(true)} disabled={picked.size === 0}>
            {picked.size ? `Assign ${picked.size} to a group…` : 'Assign to a group…'}
          </Button>
        }
      />

      {/* search and the Filters button on one row */}
      <div className="ot-searchrow">
        <SearchBar value={search} onSearch={setSearch} placeholder="Search by student ID, full name or GUC email" />
        <FilterBar filters={filterDefs} values={filters} onChange={setFilters} resultLabel={loading ? 'Loading…' : `Showing ${data.items.length} of ${data.total}`} />
      </div>

      {picked.size > 0 && (
        <div className="ot-row" style={{ justifyContent: 'space-between' }}>
          <span style={{ fontSize: 14 }}>
            <strong>{picked.size}</strong> selected: {pickedList.slice(0, 4).map((s) => s.fullName).join(', ')}
            {picked.size > 4 ? ` and ${picked.size - 4} more` : ''}
          </span>
          <Button size="sm" variant="ghost" icon="x" onClick={() => setPicked(new Map())}>
            Clear selection
          </Button>
        </div>
      )}

      {error && <Alert tone="danger" title="Could not load the students">{error}</Alert>}

      <DataTable
        caption="Normal students and their study groups"
        loading={loading}
        rows={data.items}
        columns={[
          {
            key: 'pick',
            header: <Checkbox aria-label="Select every student on this page" checked={pageAllPicked} onChange={togglePage} />,
            width: 40,
            render: (s) => <Checkbox aria-label={`Select ${s.fullName}`} checked={picked.has(s._id)} onChange={() => toggle(s)} />,
          },
          { key: 'name', header: 'Student', render: (s) => <NameCell name={s.fullName} sub={s.email} /> },
          { key: 'studentId', header: 'ID', render: (s) => <span className="ot-mono">{s.studentId}</span> },
          { key: 'major', header: 'Major' },
          { key: 'semester', header: 'Sem' },
          { key: 'group', header: 'Study group', render: (s) => (s.currentGroup ? <Tag>{s.currentGroup}</Tag> : <span className="ot-muted">No group</span>) },
        ]}
        empty={
          <EmptyState
            title="No students match"
            description={hasFilters ? 'Try another search or clear a filter.' : 'Normal students will appear here.'}
            action={hasFilters ? <Button size="sm" onClick={() => { setSearch(''); setFilters({}); }}>Clear filters</Button> : null}
          />
        }
      />

      <Pagination page={page} total={data.total} pageSize={pageSize} onChange={setPage} />

      <AssignGroupModal
        open={assignOpen}
        onClose={() => setAssignOpen(false)}
        picked={pickedList}
        termId={data.term?._id}
        onDone={() => {
          setAssignOpen(false);
          setPicked(new Map());
          setReload((n) => n + 1);
        }}
      />
    </>
  );
}
