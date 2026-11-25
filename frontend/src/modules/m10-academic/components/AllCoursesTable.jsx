import { useMemo } from 'react';
import { Badge, Button, DataTable, EmptyState, FilterBar, Pagination, SearchBar } from '../../../components/ui';
import { useUrlFilters } from '../../../hooks';
import { GradeChip } from './SemesterCards';
import { RESULT_LABELS, RESULT_TONES } from '../recordLabels';

/**
 * MODULE 10 (reqs 54, 55): the "All courses" view: every attempt (passed, failed, unattended, in progress) in one
 * searchable, filterable table. The record is already loaded, so search, filters and paging happen here in the
 * browser, kept in the URL like every other list (useUrlFilters).
 *   rows: useStudentRecord's rows (newest first)
 */
const FILTER_KEYS = ['term', 'grade', 'status'];

export default function AllCoursesTable({ rows }) {
  const { search, setSearch, filters, setFilters, page, setPage, pageSize } = useUrlFilters(FILTER_KEYS);

  // Options from the student's own record, in the table's order (newest term first).
  const filterDefs = useMemo(() => {
    const terms = [...new Set(rows.map((r) => r.termLabel))];
    const grades = [...new Set(rows.map((r) => r.grade).filter(Boolean))].sort();
    const statuses = Object.keys(RESULT_LABELS).filter((s) => rows.some((r) => r.status === s));
    return [
      { id: 'term', label: 'Term', options: terms, multiple: true },
      { id: 'grade', label: 'Grade', options: grades, multiple: true },
      { id: 'status', label: 'Status', options: statuses.map((s) => ({ value: s, label: RESULT_LABELS[s] })), multiple: true },
    ];
  }, [rows]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const has = (key, value) => !filters[key] || filters[key].includes(value);
    return rows.filter(
      (r) =>
        (!q || r.courseCode.toLowerCase().includes(q) || (r.displayName ?? r.courseName ?? '').toLowerCase().includes(q)) &&
        has('term', r.termLabel) &&
        has('grade', r.grade) &&
        has('status', r.status)
    );
  }, [rows, search, filters]);

  const pageRows = filtered.slice((page - 1) * pageSize, page * pageSize);
  const hasFilters = Boolean(search) || Object.keys(filters).length > 0;

  return (
    <div className="ot-col">
      {/* search and the Filters button on one row */}
      <div className="ot-searchrow">
        <SearchBar value={search} onSearch={setSearch} placeholder="Search courses" label="Search courses by code or name" />
        <FilterBar filters={filterDefs} values={filters} onChange={setFilters} resultLabel={`Showing ${pageRows.length} of ${filtered.length}`} />
      </div>
      <DataTable
        caption="All courses"
        rows={pageRows}
        rowKey="id"
        columns={[
          { key: 'termLabel', header: 'Term', width: 200 },
          { key: 'courseCode', header: 'Code', width: 120, render: (r) => <span className="ot-mono">{r.courseCode}</span> },
          { key: 'course', header: 'Course', render: (r) => r.displayName ?? r.courseName },
          { key: 'creditHours', header: 'Credit hours', align: 'right', width: 120 },
          { key: 'grade', header: 'Grade', width: 140, render: (r) => <GradeChip row={r} /> },
          {
            key: 'status',
            header: 'Status',
            width: 130,
            render: (r) => (
              <Badge tone={RESULT_TONES[r.status] ?? 'neutral'} dot={false}>
                {RESULT_LABELS[r.status] ?? r.status}
              </Badge>
            ),
          },
        ]}
        empty={
          <EmptyState
            icon="search"
            title={hasFilters ? 'No courses match' : 'No courses yet'}
            description={hasFilters ? 'Try another search or clear a filter.' : undefined}
            action={
              hasFilters ? (
                <Button
                  size="sm"
                  onClick={() => {
                    setSearch('');
                    setFilters({});
                  }}
                >
                  Clear filters
                </Button>
              ) : null
            }
          />
        }
      />
      <Pagination page={page} total={filtered.length} pageSize={pageSize} onChange={setPage} />
    </div>
  );
}
