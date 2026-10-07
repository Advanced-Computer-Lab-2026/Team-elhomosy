import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { SearchBar, FilterBar, DataTable, NameCell, Pagination, EmptyState, Button, Badge, Alert } from '../../../components/ui';
import { useUrlFilters } from '../../../hooks';
import { MAJORS } from '../../../constants/enums';
import { errorMessage } from '../../../api/client';
import { fetchAdvisingStudents } from '../api';
import useAdvisorFilterOptions from '../useAdvisorFilterOptions';
import AssignAdvisorModal from './AssignAdvisorModal';

const FILTER_KEYS = ['advisor', 'major'];

/**
 * Advisors page, "Student assignments" tab (req 14, Coordinator): every advising student with their current
 * advisor and an Assign / Reassign button. Unassigned students are easy to find with Advisor = Unassigned.
 */
export default function AssignmentsPanel({ reloadKey }) {
  const navigate = useNavigate();
  const advisorOptions = useAdvisorFilterOptions({ includeMe: false });
  const { search, setSearch, filters, setFilters, page, setPage, pageSize, queryString } = useUrlFilters(FILTER_KEYS);
  const [data, setData] = useState({ items: [], total: 0 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [assigning, setAssigning] = useState(null);
  const [refresh, setRefresh] = useState(0);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError('');
    fetchAdvisingStudents(queryString)
      .then((res) => !cancelled && setData(res))
      .catch((err) => !cancelled && setError(errorMessage(err)))
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, [queryString, reloadKey, refresh]);

  const filterDefs = [
    { id: 'advisor', label: 'Advisor', options: advisorOptions, multiple: true },
    { id: 'major', label: 'Major', options: MAJORS, multiple: true },
  ];
  const hasFilters = Boolean(search) || Object.keys(filters).length > 0;

  return (
    <>
      <div style={{ display: 'flex' }}>
        <SearchBar value={search} onSearch={setSearch} placeholder="Search by student ID, full name or GUC email" />
      </div>
      <FilterBar
        filters={filterDefs}
        values={filters}
        onChange={setFilters}
        resultLabel={loading ? 'Loading…' : `Showing ${data.items.length} of ${data.total}`}
      />
      {error && <Alert tone="danger">{error}</Alert>}
      <DataTable
        caption="Advising students and their advisors"
        loading={loading}
        rows={data.items}
        onRowClick={(s) => navigate(`/advising-students/${s._id}`)}
        columns={[
          { key: 'name', header: 'Student', render: (s) => <NameCell name={s.fullName} sub={s.email} /> },
          { key: 'studentId', header: 'ID', render: (s) => <span className="ot-mono">{s.studentId}</span> },
          { key: 'major', header: 'Major · Sem', render: (s) => `${s.major} · ${s.currentSemester}` },
          {
            key: 'advisor',
            header: 'Current advisor',
            render: (s) => (s.advisor ? s.advisor.fullName : <Badge tone="warning">Unassigned</Badge>),
          },
          {
            key: 'action',
            header: '',
            align: 'right',
            render: (s) => (
              // stopPropagation: the button must not also open the student's page (row click)
              <span onClick={(e) => e.stopPropagation()} onKeyDown={(e) => e.stopPropagation()}>
                <Button size="sm" variant={s.advisor ? 'secondary' : 'primary'} icon={s.advisor ? 'swap' : 'userPlus'} onClick={() => setAssigning(s)}>
                  {s.advisor ? 'Reassign' : 'Assign'}
                </Button>
              </span>
            ),
          },
        ]}
        empty={
          <EmptyState
            title="No advising students match"
            description={hasFilters ? 'Try another search or clear a filter.' : undefined}
            action={
              hasFilters ? (
                <Button size="sm" onClick={() => { setSearch(''); setFilters({}); }}>
                  Clear filters
                </Button>
              ) : null
            }
          />
        }
      />
      <Pagination page={page} total={data.total} pageSize={pageSize} onChange={setPage} />

      <AssignAdvisorModal
        student={assigning}
        open={Boolean(assigning)}
        onClose={() => setAssigning(null)}
        onDone={() => setRefresh((n) => n + 1)}
      />
    </>
  );
}
