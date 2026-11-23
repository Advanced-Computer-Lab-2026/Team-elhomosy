import { useEffect, useState } from 'react';
import { Navigate, useLocation, useNavigate } from 'react-router-dom';
import { PageHeader, SearchBar, FilterBar, DataTable, NameCell, StatusBadge, Pagination, EmptyState, Button, Badge, Alert, Icon } from '../../../components/ui';
import { useUrlFilters } from '../../../hooks';
import { useAuth } from '../../../context/AuthContext';
import { MAJORS, ADVISING_REASON_LABELS, ADVISING_WORKFLOW_STATUSES, PENDING_REQUEST_TYPE_LABELS } from '../../../constants/enums';
import { errorMessage } from '../../../api/client';
import { fetchAdvisingStudents } from '../api';
import { formatDate, formatDateTime, majorLabel } from '../utils';
import useAdvisorFilterOptions from '../useAdvisorFilterOptions';
import '../advising-students.css';

const FILTER_KEYS = ['advisor', 'major', 'reason', 'status', 'pendingType'];

/** Table cells don't wrap by default; long values here (blocking step, date) may use two lines instead of widening the table. */
const Wrap = ({ width, children }) => <span style={{ display: 'block', whiteSpace: 'normal', minWidth: width, maxWidth: width + 40 }}>{children}</span>;
const toOptions = (labels) => Object.entries(labels).map(([value, label]) => ({ value, label }));

/**
 * MODULE 5, Advisor (reqs 50, 51, 52): ALL advising students, including other advisors' students.
 *  - 50: assigned advisor, workflow status, blocking step and last update time for every student
 *  - 51: search by student ID, full name or GUC email
 *  - 52: filters (Advisor incl. "Me", major, advising reason, schedule status, pending-request type) that combine and clear
 * Search, filters and page live in the URL (useUrlFilters), so refresh / back / shared links keep them.
 * A row opens the student's advising details (req 53).
 * Coordinators use the Students page (Module 4), which lists every student with a Normal / Advising tag and
 * has the Assign / Reassign button (req 14); old links here are redirected there with the Advising filter on.
 */
export default function AdvisingStudentsPage() {
  const { user } = useAuth();
  const { search } = useLocation();
  if (user?.role === 'coordinator') {
    const params = new URLSearchParams(search);
    params.set('type', 'advising');
    return <Navigate replace to={`/students?${params}`} />;
  }
  return <AdvisingStudentsList />;
}

function AdvisingStudentsList() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const advisorOptions = useAdvisorFilterOptions({ includeMe: true, selfId: user?._id });
  const { search, setSearch, filters, setFilters, page, setPage, pageSize, queryString } = useUrlFilters(FILTER_KEYS);
  const [data, setData] = useState({ items: [], total: 0 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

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
  }, [queryString]);

  const filterDefs = [
    { id: 'advisor', label: 'Advisor', options: advisorOptions, multiple: true },
    { id: 'major', label: 'Major', options: MAJORS.map((m) => ({ value: m, label: majorLabel(m) })), multiple: true },
    { id: 'reason', label: 'Advising reason', options: toOptions(ADVISING_REASON_LABELS), multiple: true },
    { id: 'status', label: 'Schedule status', options: ADVISING_WORKFLOW_STATUSES, multiple: true },
    { id: 'pendingType', label: 'Pending request', options: toOptions(PENDING_REQUEST_TYPE_LABELS), multiple: true },
  ];
  const hasFilters = Boolean(search) || Object.keys(filters).length > 0;

  return (
    <>
      <PageHeader
        title="Advising students"
        subtitle="Every advising student and where they are in the advising workflow. Choose Advisor → Me to see your own students."
      />

      {/* search and the Filters button on one row */}
      <div className="ot-searchrow">
        <SearchBar value={search} onSearch={setSearch} placeholder="Search by student ID (e.g. 64-12345), full name or GUC email" />
        <FilterBar
          filters={filterDefs}
          values={filters}
          onChange={setFilters}
          resultLabel={loading ? 'Loading…' : `Showing ${data.items.length} of ${data.total}`}
        />
      </div>
      {error && <Alert tone="danger">{error}</Alert>}

      <div className="m05-compact-table">
      <DataTable
        caption="Advising students"
        loading={loading}
        rows={data.items}
        onRowClick={(s) => navigate(`/advising-students/${s._id}`)}
        columns={[
          { key: 'name', header: 'Student', render: (s) => <NameCell name={s.fullName} sub={s.email} /> },
          { key: 'studentId', header: 'ID', render: (s) => <span className="ot-mono">{s.studentId}</span> },
          { key: 'major', header: 'Major · Sem', render: (s) => <Wrap width={60}>{`${majorLabel(s.major)} · ${s.currentSemester}`}</Wrap> },
          {
            key: 'advisor',
            header: 'Assigned advisor',
            render: (s) =>
              s.advisor ? (
                s.advisor._id === user?._id ? <strong>{s.advisor.fullName} (you)</strong> : s.advisor.fullName
              ) : (
                <Badge tone="warning">Unassigned</Badge>
              ),
          },
          {
            key: 'status',
            header: 'Workflow status',
            render: (s) => (
              <div className="ot-col" style={{ gap: 3, alignItems: 'flex-start' }}>
                {s.workflow.status ? <StatusBadge status={s.workflow.status} /> : '—'}
                <span
                  className="ot-muted"
                  style={{ fontSize: 12, display: 'inline-flex', alignItems: 'center', gap: 4 }}
                  title={`Last update: ${formatDateTime(s.workflow.updatedAt)}`}
                >
                  <Icon name="clock" size={12} aria-label="Last update" />
                  {formatDate(s.workflow.updatedAt)}
                </span>
              </div>
            ),
          },
          { key: 'blockingStep', header: 'Blocking step', render: (s) => <Wrap width={145}>{s.workflow.blockingStep ?? '—'}</Wrap> },
        ]}
        empty={
          <EmptyState
            title="No advising students match"
            description={hasFilters ? 'Try another search or clear a filter.' : 'Advising students will appear here.'}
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
      </div>

      <Pagination page={page} total={data.total} pageSize={pageSize} onChange={setPage} />
    </>
  );
}
