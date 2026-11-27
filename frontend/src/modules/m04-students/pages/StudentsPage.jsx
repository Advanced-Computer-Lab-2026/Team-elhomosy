import { useEffect, useMemo, useState } from 'react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { PageHeader, SearchBar, FilterBar, DataTable, Pagination, EmptyState, Button, Alert, Tabs, StatusBadge, Badge, useFitRows } from '../../../components/ui';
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
import { ACADEMIC_STANDING_LABELS, STUDENT_TYPE_LABELS } from '../utils';
import { majorLabel } from '../../m05-advisors/utils';
import AssignAdvisorModal from '../../m05-advisors/components/AssignAdvisorModal';
import StudentNameCell from '../components/StudentNameCell';
import { WAIT, actionFor, stepsByWait } from '../workflow';
import '../students.css';

const FILTER_KEYS = ['type', 'advisor', 'major', 'semester', 'standing', 'status', 'blockingStep', 'active', 'reason', 'pendingType'];
const toOptions = (labels) => Object.entries(labels).map(([value, label]) => ({ value, label }));
const NO_MATCH = '__no_match__'; // a blocking step no student has: the tab and the drawer filter don't overlap
const TAB_IDS = ['all', WAIT.YOU, WAIT.ADVISOR, WAIT.STUDENT, WAIT.DONE];


/**
 * MODULE 4, Coordinator / Administrator (reqs 6, 7, 8, 9): EVERY GUC student, Normal and Advising, in one list.
 *  - 6: name, GUC email, student ID, major · semester · type, the advisor (advising students), and the workflow:
 *       a stepper of the student's stages, the real blocking step, and who it is waiting on (with days since the
 *       workflow last changed, or the date it was done). Everything is read from the stored workflow (workflow.js).
 *  - 7: search by student ID, full name or GUC email
 *  - 8: Student type and Advisor in the toolbar; every other filter in "More filters" (its badge counts only those).
 *       Tabs: All / Waiting on you / On advisor / On student / Done, with counts (the existing blockingStep filter).
 *  - 9: a row opens the student's details.
 * Row actions only link to pages that exist (Assign group, Assign advisor, Open draft, View slot change), all one
 * size; rows with nothing to do have no button (the chevron opens the student). Administrators only read.
 * Search, filters, tab and page live in the URL, so refresh / back / shared links keep them.
 */
export default function StudentsPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const fromHere = { from: location.pathname + location.search }; // a child's BackLink returns to this list as it is
  const { user } = useAuth();
  const isCoordinator = user?.role === 'coordinator';
  const [params] = useSearchParams();
  const { search, setSearch, filters, setFilters, clearAll, setParam, page, setPage, queryString: urlQuery } = useUrlFilters(FILTER_KEYS);
  const [data, setData] = useState({ items: [], total: 0 });
  const [counts, setCounts] = useState({});
  const [options, setOptions] = useState({ advisors: [], blockingSteps: [], semesters: [] });
  const [optionsReady, setOptionsReady] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [assigning, setAssigning] = useState(null);
  const [refresh, setRefresh] = useState(0);

  // rows per page = the whole rows that fit in the space left on the screen (the server is asked for that many)
  const fit = useFitRows({ rowHeight: 64, watch: loading, page, onPage: setPage });
  const queryString = useMemo(() => {
    const q = new URLSearchParams(urlQuery);
    q.set('limit', String(fit.size));
    return q.toString();
  }, [urlQuery, fit.size]);

  const tab = TAB_IDS.includes(params.get('tab')) ? params.get('tab') : 'all';
  const setTab = (id) => setParam({ tab: id === 'all' ? '' : id });

  useEffect(() => {
    let cancelled = false;
    fetchStudentFilterOptions()
      .then((res) => !cancelled && setOptions(res))
      .catch(() => {}) // the fixed filters still work
      .finally(() => !cancelled && setOptionsReady(true));
    return () => {
      cancelled = true;
    };
  }, [refresh]);

  // A tab is the existing blockingStep filter with the steps that belong to it (intersected with the drawer's choice).
  const groups = useMemo(() => stepsByWait(options.blockingSteps), [options.blockingSteps]);
  const withTab = useMemo(
    () => (qs, tabId) => {
      const p = new URLSearchParams(qs);
      if (tabId === 'all') return p.toString();
      const steps = tabId === WAIT.DONE ? ['none'] : groups[tabId] ?? [];
      const chosen = p.get('blockingStep')?.split(',').filter(Boolean);
      const final = chosen ? steps.filter((s) => chosen.includes(s)) : steps;
      p.set('blockingStep', final.length ? final.join(',') : NO_MATCH);
      return p.toString();
    },
    [groups]
  );

  // The list (server-side paging, so totals stay right)
  useEffect(() => {
    if (tab !== 'all' && !optionsReady) return undefined; // the tab needs the list of blocking steps first
    if (!fit.ready) return undefined; // the page size is not known before the first measure
    let cancelled = false;
    setLoading(true);
    setError('');
    fetchStudents(withTab(queryString, tab))
      .then((res) => !cancelled && setData(res))
      .catch((err) => !cancelled && setError(errorMessage(err)))
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, [queryString, tab, withTab, optionsReady, refresh, fit.ready]);

  // The tab counts: one limit=1 request per tab with the same search and filters, reading only `total`
  const baseQuery = useMemo(() => {
    const p = new URLSearchParams(queryString);
    p.delete('page');
    p.set('page', '1');
    p.set('limit', '1');
    return p.toString();
  }, [queryString]);
  useEffect(() => {
    if (!optionsReady) return undefined;
    let cancelled = false;
    Promise.all(TAB_IDS.map((id) => fetchStudents(withTab(baseQuery, id)).then((r) => [id, r.total])))
      .then((pairs) => !cancelled && setCounts(Object.fromEntries(pairs)))
      .catch(() => !cancelled && setCounts({}));
    return () => {
      cancelled = true;
    };
  }, [baseQuery, withTab, optionsReady, refresh]);

  // The main two: FilterBar keeps the first two filters outside the Filters button (4+ filters)
  const mainDefs = [
    { id: 'type', label: 'Student type', options: toOptions(STUDENT_TYPE_LABELS) },
    { id: 'advisor', label: 'Advisor', options: [{ value: 'none', label: 'Unassigned' }, ...options.advisors.map((a) => ({ value: a._id, label: a.fullName }))] },
  ];
  const filterDefs = [
    ...mainDefs,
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
  const hasFilters = Boolean(search) || Object.keys(filters).length > 0 || tab !== 'all';

  // Waiting-on shortcuts as underline tabs (the shared Tabs), each with its count
  const tabs = [
    { id: 'all', label: 'All', count: counts.all },
    { id: WAIT.YOU, label: isCoordinator ? 'Waiting on you' : 'On coordinator', count: counts[WAIT.YOU] },
    { id: WAIT.ADVISOR, label: 'On advisor', count: counts[WAIT.ADVISOR] },
    { id: WAIT.STUDENT, label: 'On student', count: counts[WAIT.STUDENT] },
    { id: WAIT.DONE, label: 'Done', count: counts[WAIT.DONE] },
  ];

  const renderAction = (s) => {
    const a = actionFor(s, isCoordinator);
    if (!a) return null; // no contextual action: the row's chevron opens the student
    // every action: same size and min-width so they line up in one column; only the variant differs
    const el =
      a.kind === 'assign-advisor' ? (
        <Button size="sm" variant="secondary" className="m04-action" onClick={() => setAssigning(s)}>
          {a.label}
        </Button>
      ) : (
        <Button size="sm" variant="secondary" className="m04-action" as={Link} to={a.to} state={fromHere}>
          {a.label}
        </Button>
      );
    // the action must not also open the student's page (row click)
    return (
      <span className="m04-action-cell" onClick={(e) => e.stopPropagation()} onKeyDown={(e) => e.stopPropagation()}>
        {el}
      </span>
    );
  };

  return (
    <>
      <PageHeader title="Students" subtitle="Every GUC student and where they are in the scheduling workflow." />

      {/* Toolbar: search, then Student type and Advisor outside and the rest in Filters (FilterBar's 4+ rule) */}
      <div className="m04-toolbar">
        <SearchBar value={search} onSearch={setSearch} placeholder="Search by ID, Name, Email" label="Search by student ID, full name or GUC email" />
        <FilterBar filters={filterDefs} values={filters} onChange={setFilters} />
      </div>

      <div className="m04-tabsrow">
        <Tabs label="Show students" tabs={tabs} value={tab} onChange={setTab} />
      </div>

      {error && <Alert tone="danger">{error}</Alert>}

      <div className="m04-students-table ot-fit" ref={fit.ref}>
        <DataTable
          caption="Students"
          loading={loading}
          rows={data.items}
          // An advising student opens the same advising details page Advisors use (Coordinator only; the Admin keeps /students/:id)
          onRowClick={(s) => navigate(s.studentType === 'advising' && user?.role === 'coordinator' ? `/advising-students/${s._id}` : `/students/${s._id}`, { state: fromHere })}
          rowClassName={(s) => (s.isActive === false ? 'm04-row--off' : '')}
          columns={[
            { key: 'name', header: 'Student', render: (s) => <StudentNameCell name={s.fullName} email={s.email} active={s.isActive !== false} /> },
            { key: 'studentId', header: 'ID', render: (s) => <span className="ot-mono">{s.studentId}</span> },
            {
              key: 'type',
              header: 'Type',
              render: (s) => <span className="m04-advisor">{s.studentType === 'advising' ? 'Advising' : 'Normal'}</span>,
            },
            {
              key: 'workflow',
              header: 'Workflow status',
              render: (s) => {
                const status = s.workflow.status ?? (s.studentType === 'advising' ? 'Not Started' : null);
                return status ? (
                  <span title={s.workflow.blockingStep || 'Nothing blocking'}>
                    <StatusBadge status={status} />
                  </span>
                ) : (
                  // a normal student with no schedule group yet has no status: say so instead of a dash
                  <span title={s.workflow.blockingStep || undefined}>
                    <Badge tone="neutral">No schedule yet</Badge>
                  </span>
                );
              },
            },
            // the Administrator only reads: no next step for them, so no column
            ...(isCoordinator ? [{ key: 'action', header: 'Next step', align: 'center', render: renderAction }] : []),
          ]}
          empty={
            <EmptyState
              title="No students match"
              description={hasFilters ? 'Try another search, tab or filter.' : 'Students will appear here.'}
              action={
                hasFilters ? (
                  <Button
                    size="sm"
                    onClick={() => {
                      clearAll();
                      setTab('all');
                    }}
                  >
                    Clear filters
                  </Button>
                ) : null
              }
            />
          }
        />
      </div>

      <div className="ot-fit-foot">
        <Pagination inline page={page} total={data.total} pageSize={fit.size} onChange={setPage} label="Students pages" />
      </div>

      {isCoordinator && (
        <AssignAdvisorModal student={assigning} open={Boolean(assigning)} onClose={() => setAssigning(null)} onDone={() => setRefresh((n) => n + 1)} />
      )}
    </>
  );
}
