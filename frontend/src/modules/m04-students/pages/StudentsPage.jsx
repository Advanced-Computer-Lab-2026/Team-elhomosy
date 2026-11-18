import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { PageHeader, SearchBar, FilterBar, DataTable, Pagination, EmptyState, Button, Alert, SegmentedControl } from '../../../components/ui';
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
import { formatDate, majorLabel } from '../../m05-advisors/utils';
import AssignAdvisorModal from '../../m05-advisors/components/AssignAdvisorModal';
import InlineChipFilter from '../components/InlineChipFilter';
import StudentNameCell from '../components/StudentNameCell';
import WorkflowStepper from '../components/WorkflowStepper';
import { WAIT, actionFor, daysSince, stepsByWait, waitingOn } from '../workflow';
import '../students.css';

const FILTER_KEYS = ['type', 'advisor', 'major', 'semester', 'standing', 'status', 'blockingStep', 'active', 'reason', 'pendingType'];
const toOptions = (labels) => Object.entries(labels).map(([value, label]) => ({ value, label }));
const NO_MATCH = '__no_match__'; // a blocking step no student has: the tab and the drawer filter don't overlap
const TAB_IDS = ['all', WAIT.YOU, WAIT.ADVISOR, WAIT.STUDENT, WAIT.DONE];

const daysText = (n) => (n == null ? '' : n === 0 ? ' · today' : ` · ${n} day${n === 1 ? '' : 's'}`);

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
  const { user } = useAuth();
  const isCoordinator = user?.role === 'coordinator';
  const [params, setParams] = useSearchParams();
  const { search, setSearch, filters, setFilters, page, setPage, pageSize, queryString } = useUrlFilters(FILTER_KEYS);
  const [data, setData] = useState({ items: [], total: 0 });
  const [counts, setCounts] = useState({});
  const [options, setOptions] = useState({ advisors: [], blockingSteps: [], semesters: [] });
  const [optionsReady, setOptionsReady] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [assigning, setAssigning] = useState(null);
  const [refresh, setRefresh] = useState(0);

  const tab = TAB_IDS.includes(params.get('tab')) ? params.get('tab') : 'all';
  const setTab = (id) =>
    setParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        if (id === 'all') next.delete('tab');
        else next.set('tab', id);
        next.delete('page');
        return next;
      },
      { replace: true }
    );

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
  }, [queryString, tab, withTab, optionsReady, refresh]);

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

  // In the toolbar, never in the drawer
  const inlineDefs = [
    { id: 'type', label: 'Student type', options: toOptions(STUDENT_TYPE_LABELS) },
    { id: 'advisor', label: 'Advisor', options: [{ value: 'none', label: 'Unassigned' }, ...options.advisors.map((a) => ({ value: a._id, label: a.fullName }))] },
  ];
  const inlineIds = inlineDefs.map((d) => d.id);
  // "More filters": everything else. Its badge counts only these (FilterBar counts the defs it is given).
  const filterDefs = [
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
  // The drawer's "Clear all" sends {}: keep the toolbar filters, they have their own "Any".
  const inlineValues = Object.fromEntries(inlineIds.filter((id) => filters[id]).map((id) => [id, filters[id]]));
  const setDrawerFilters = (next) => setFilters({ ...next, ...inlineValues });
  const setInlineFilter = (id, values) => setFilters({ ...filters, [id]: values });

  const you = isCoordinator ? 'you' : 'the coordinator';
  const tabLabel = (id, text) => (
    <span className="m04-tab">
      {text}
      {counts[id] != null && <span className="m04-tab__count">{counts[id]}</span>}
    </span>
  );
  const tabs = [
    { value: 'all', label: tabLabel('all', 'All') },
    { value: WAIT.YOU, label: tabLabel(WAIT.YOU, isCoordinator ? 'Waiting on you' : 'On coordinator') },
    { value: WAIT.ADVISOR, label: tabLabel(WAIT.ADVISOR, 'On advisor') },
    { value: WAIT.STUDENT, label: tabLabel(WAIT.STUDENT, 'On student') },
    { value: WAIT.DONE, label: tabLabel(WAIT.DONE, 'Done') },
  ];

  /** The line under the blocking step: who it is waiting on (and since when), or when it was done. */
  const waitLine = (s) => {
    const who = waitingOn(s.workflow.blockingStep);
    if (who === WAIT.DONE) return `Done${s.workflow.updatedAt ? ` · ${formatDate(s.workflow.updatedAt)}` : ''}`;
    if (who === WAIT.YOU) return `Waiting on ${you}${daysText(daysSince(s.workflow.updatedAt))}`;
    if (who === WAIT.ADVISOR) return 'Waiting on the advisor';
    if (who === WAIT.STUDENT) return 'Waiting on the student';
    return 'In progress';
  };

  const renderAction = (s) => {
    const a = actionFor(s, isCoordinator);
    if (!a) return null; // no contextual action: the row's chevron opens the student
    // every action: same size and min-width so they line up in one column; only the variant differs
    const el =
      a.kind === 'assign-advisor' ? (
        <Button size="sm" variant="primary" className="m04-action" onClick={() => setAssigning(s)}>
          {a.label}
        </Button>
      ) : (
        <Button size="sm" variant={a.primary ? 'primary' : 'secondary'} className="m04-action" as={Link} to={a.to}>
          {a.label}
        </Button>
      );
    // the action must not also open the student's page (row click)
    return (
      <span onClick={(e) => e.stopPropagation()} onKeyDown={(e) => e.stopPropagation()}>
        {el}
      </span>
    );
  };

  return (
    <>
      <PageHeader title="Students" subtitle="Every GUC student and where they are in the scheduling workflow." />

      {/* Toolbar: search, Student type, Advisor, More filters (all the same height) */}
      <div className="m04-toolbar">
        <SearchBar value={search} onSearch={setSearch} placeholder="Search by student ID (e.g. 64-12345), full name or GUC email" />
        {inlineDefs.map((def) => (
          <InlineChipFilter key={def.id} def={def} selected={filters[def.id] ?? []} onChange={(values) => setInlineFilter(def.id, values)} />
        ))}
        <FilterBar filters={filterDefs} values={filters} onChange={setDrawerFilters} title="More filters" />
      </div>

      <div className="m04-tabsrow">
        <SegmentedControl label="Show students" options={tabs} value={tab} onChange={setTab} />
        <span className="m04-showing" aria-live="polite">
          {loading ? 'Loading…' : `Showing ${data.items.length} of ${data.total}`}
        </span>
      </div>

      {error && <Alert tone="danger">{error}</Alert>}

      <div className="m04-students-table">
        <DataTable
          caption="Students"
          loading={loading}
          rows={data.items}
          onRowClick={(s) => navigate(`/students/${s._id}`)}
          rowClassName={(s) =>
            [waitingOn(s.workflow.blockingStep) === WAIT.YOU && 'm04-row--you', s.isActive === false && 'm04-row--off'].filter(Boolean).join(' ')
          }
          columns={[
            { key: 'name', header: 'Student', render: (s) => <StudentNameCell name={s.fullName} email={s.email} active={s.isActive !== false} /> },
            { key: 'studentId', header: 'ID', render: (s) => <span className="ot-mono">{s.studentId}</span> },
            {
              key: 'program',
              header: 'Program',
              render: (s) => (
                <span className="m04-program">
                  <span>
                    {majorLabel(s.major)} · Sem {s.currentSemester} · {studentTypeLabel(s.studentType)}
                  </span>
                  {s.studentType === 'advising' && (
                    <span className="m04-program__advisor">{s.advisor ? s.advisor.fullName : 'No advisor yet'}</span>
                  )}
                </span>
              ),
            },
            {
              key: 'workflow',
              header: 'Workflow status',
              render: (s) => {
                const who = waitingOn(s.workflow.blockingStep);
                return (
                  <span className={`m04-wf is-${who === WAIT.YOU ? 'you' : who === WAIT.DONE ? 'done' : 'others'}`}>
                    <WorkflowStepper student={s} tone={who === WAIT.YOU ? 'you' : 'others'} />
                    {s.workflow.blockingStep && (
                      <span className="m04-wf__step">
                        <span className="m04-wf__label">Blocking step:</span> {s.workflow.blockingStep}
                      </span>
                    )}
                    <span className="m04-wf__wait">{waitLine(s)}</span>
                  </span>
                );
              },
            },
            { key: 'action', header: '', align: 'right', render: renderAction },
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
                      setSearch('');
                      setFilters({});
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

      <Pagination page={page} total={data.total} pageSize={pageSize} onChange={setPage} />

      {isCoordinator && (
        <AssignAdvisorModal student={assigning} open={Boolean(assigning)} onClose={() => setAssigning(null)} onDone={() => setRefresh((n) => n + 1)} />
      )}
    </>
  );
}
