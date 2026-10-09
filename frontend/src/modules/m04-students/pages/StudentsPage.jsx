import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { PageHeader, SearchBar, FilterBar, DataTable, NameCell, StatusBadge, Pagination, EmptyState, Button, Badge, Tag, Alert, Icon } from '../../../components/ui';
import { useUrlFilters } from '../../../hooks';
import { useAuth } from '../../../context/AuthContext';
import {
  MAJORS,
  ADVISING_REASON_LABELS,
  NORMAL_WORKFLOW_STATUSES,
  ADVISING_WORKFLOW_STATUSES,
  PENDING_REQUEST_TYPE_LABELS,
} from '../../../constants/enums';
import { errorMessage } from '../../../api/client';
import { fetchStudents, fetchStudentFilterOptions } from '../api';
import { ACADEMIC_STANDING_LABELS, STUDENT_TYPE_LABELS, studentTypeLabel } from '../utils';
import { formatDate, formatDateTime, majorLabel } from '../../m05-advisors/utils';
import AssignAdvisorModal from '../../m05-advisors/components/AssignAdvisorModal';
import '../students.css';

const FILTER_KEYS = ['type', 'advisor', 'major', 'semester', 'standing', 'status', 'blockingStep', 'active', 'reason', 'pendingType'];

/** Table cells don't wrap by default; long values here (blocking step, date) may use two lines instead of widening the table. */
const Wrap = ({ width, children }) => <span style={{ display: 'block', whiteSpace: 'normal', minWidth: width, maxWidth: width + 40 }}>{children}</span>;
const toOptions = (labels) => Object.entries(labels).map(([value, label]) => ({ value, label }));

/**
 * MODULE 4, Coordinator / Administrator (reqs 6, 7, 8, 9): EVERY GUC student, Normal and Advising, in one list.
 * (The Coordinator's former "Advising Students" page is merged into this one; advisors keep their own page.)
 *  - 6: full name, GUC email, student ID, student type, major, current semester, assigned advisor (advising only),
 *       workflow status, blocking step and last update time. Statuses are derived from workflow actions.
 *  - 7: search by student ID, full name or GUC email
 *  - 8: filters: student type, assigned advisor, major, semester, academic standing, workflow status, blocking step,
 *       account status (+ advising reason and pending-request type for advising students). They combine and clear.
 *  - 9: a row opens the student's details.
 * Search, filters and page live in the URL (useUrlFilters), so refresh / back / shared links keep them.
 * Coordinators also get Assign / Reassign on advising rows (req 14). Administrators only read.
 */
export default function StudentsPage() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const isCoordinator = user?.role === 'coordinator';
  const { search, setSearch, filters, setFilters, page, setPage, pageSize, queryString } = useUrlFilters(FILTER_KEYS);
  const [data, setData] = useState({ items: [], total: 0 });
  const [options, setOptions] = useState({ advisors: [], blockingSteps: [], semesters: [] });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [assigning, setAssigning] = useState(null);
  const [refresh, setRefresh] = useState(0);

  useEffect(() => {
    let cancelled = false;
    fetchStudentFilterOptions()
      .then((res) => !cancelled && setOptions(res))
      .catch(() => {}); // the fixed filters still work
    return () => {
      cancelled = true;
    };
  }, [refresh]);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError('');
    fetchStudents(queryString)
      .then((res) => !cancelled && setData(res))
      .catch((err) => !cancelled && setError(errorMessage(err)))
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, [queryString, refresh]);

  const filterDefs = [
    { id: 'type', label: 'Student type', options: toOptions(STUDENT_TYPE_LABELS), multiple: true },
    {
      id: 'advisor',
      label: 'Advisor',
      options: [{ value: 'none', label: 'Unassigned' }, ...options.advisors.map((a) => ({ value: a._id, label: a.fullName }))],
      multiple: true,
    },
    { id: 'major', label: 'Major', options: MAJORS.map((m) => ({ value: m, label: majorLabel(m) })), multiple: true },
    { id: 'semester', label: 'Semester', options: options.semesters.map((n) => ({ value: String(n), label: `Semester ${n}` })), multiple: true },
    { id: 'standing', label: 'Academic standing', options: toOptions(ACADEMIC_STANDING_LABELS), multiple: true },
    {
      id: 'status',
      label: 'Workflow status',
      options: [{ value: 'none', label: 'No status yet' }, ...NORMAL_WORKFLOW_STATUSES, ...ADVISING_WORKFLOW_STATUSES],
      multiple: true,
    },
    { id: 'blockingStep', label: 'Blocking step', options: [{ value: 'none', label: 'None' }, ...options.blockingSteps], multiple: true },
    { id: 'active', label: 'Account status', options: [{ value: 'true', label: 'Active' }, { value: 'false', label: 'Deactivated' }], multiple: true },
    { id: 'reason', label: 'Advising reason', options: toOptions(ADVISING_REASON_LABELS), multiple: true },
    { id: 'pendingType', label: 'Pending request', options: toOptions(PENDING_REQUEST_TYPE_LABELS), multiple: true },
  ];
  const hasFilters = Boolean(search) || Object.keys(filters).length > 0;

  return (
    <>
      <PageHeader
        title="Students"
        subtitle={
          isCoordinator
            ? 'Every GUC student and where they are in the scheduling workflow. Assign or reassign advising students’ advisors from each row.'
            : 'Every GUC student and where they are in the scheduling workflow.'
        }
      />

      <div style={{ display: 'flex' }}>
        <SearchBar value={search} onSearch={setSearch} placeholder="Search by student ID (e.g. 64-12345), full name or GUC email" />
      </div>
      <FilterBar
        filters={filterDefs}
        values={filters}
        onChange={setFilters}
        resultLabel={loading ? 'Loading…' : `Showing ${data.items.length} of ${data.total}`}
      />
      {error && <Alert tone="danger">{error}</Alert>}

      <div className="m04-students-table">
        <DataTable
          caption="Students"
          loading={loading}
          rows={data.items}
          onRowClick={(s) => navigate(`/students/${s._id}`)}
          columns={[
            { key: 'name', header: 'Student', render: (s) => <NameCell name={s.fullName} sub={s.email} /> },
            { key: 'studentId', header: 'ID', render: (s) => <span className="ot-mono">{s.studentId}</span> },
            {
              key: 'type',
              header: 'Type',
              render: (s) => (
                <div className="ot-col" style={{ gap: 3, alignItems: 'flex-start' }}>
                  <Tag>{studentTypeLabel(s.studentType)}</Tag>
                  {!s.isActive && <Badge tone="neutral">Deactivated</Badge>}
                </div>
              ),
            },
            { key: 'major', header: 'Major · Sem', render: (s) => <Wrap width={60}>{`${majorLabel(s.major)} · ${s.currentSemester}`}</Wrap> },
            {
              key: 'advisor',
              header: 'Advisor',
              render: (s) => {
                if (s.studentType !== 'advising') return <span className="ot-muted">—</span>;
                return s.advisor ? <Wrap width={70}>{s.advisor.fullName}</Wrap> : <Badge tone="warning">Unassigned</Badge>;
              },
            },
            {
              key: 'status',
              header: 'Workflow status',
              render: (s) => (
                <div className="ot-col" style={{ gap: 3, alignItems: 'flex-start' }}>
                  {s.workflow.status ? <StatusBadge status={s.workflow.status} /> : <span className="ot-muted">No status yet</span>}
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
            { key: 'blockingStep', header: 'Blocking step', render: (s) => <Wrap width={isCoordinator ? 100 : 145}>{s.workflow.blockingStep ?? '—'}</Wrap> },
            // Req 14 is the Coordinator's action, and only advising students have an advisor.
            ...(isCoordinator
              ? [
                  {
                    key: 'assign',
                    header: '',
                    align: 'right',
                    render: (s) =>
                      s.studentType === 'advising' ? (
                        // stopPropagation: the button must not also open the student's page (row click)
                        <span onClick={(e) => e.stopPropagation()} onKeyDown={(e) => e.stopPropagation()}>
                          <Button
                            size="sm"
                            variant={s.advisor ? 'secondary' : 'primary'}
                            icon={s.advisor ? 'swap' : 'userPlus'}
                            style={{ width: 102 }} // same width for "Assign" and "Reassign" so the column lines up
                            onClick={() => setAssigning(s)}
                          >
                            {s.advisor ? 'Reassign' : 'Assign'}
                          </Button>
                        </span>
                      ) : null,
                  },
                ]
              : []),
          ]}
          empty={
            <EmptyState
              title="No students match"
              description={hasFilters ? 'Try another search or clear a filter.' : 'Students will appear here.'}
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

      {isCoordinator && (
        <AssignAdvisorModal
          student={assigning}
          open={Boolean(assigning)}
          onClose={() => setAssigning(null)}
          onDone={() => setRefresh((n) => n + 1)}
        />
      )}
    </>
  );
}
