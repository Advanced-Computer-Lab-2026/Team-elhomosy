import { useEffect, useMemo, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import {
  BackLink,
  PageHeader,
  SearchBar,
  FilterBar,
  DataTable,
  NameCell,
  Pagination,
  StatusBadge,
  Badge,
  Card,
  CardHeader,
  Stat,
  EmptyState,
  Button,
  Alert,
} from '../../../components/ui';
import { useUrlFilters } from '../../../hooks';
import { errorMessage } from '../../../api/client';
import { fetchPendingWork } from '../api';
import { STUDENT_TYPE_LABELS } from '../activity';
import '../activity.css';

const FILTER_KEYS = ['studentType', 'status', 'advisor', 'requestType', 'attention'];

const ATTENTION_FILTER = {
  id: 'attention',
  label: 'Needs attention',
  multiple: true,
  options: [
    { value: 'blocked', label: 'Blocked by a step' },
    { value: 'pending', label: 'Has requests awaiting action' },
  ],
};

/**
 * MODULE 1 (Sprint 2, req 122): the Coordinator's pending-work dashboard.
 *  - every student's workflow status and blocking step (derived by the system from completed actions: read-only here)
 *  - the requests still awaiting action (group swaps, slot changes, removals, extra hours and their settlement,
 *    exit exams, graduation plans), counted live
 *  - grouped by student type, request type and Advisor; clicking a group filters the list below
 * Search, filters and page live in the URL (useUrlFilters).
 */
/** embedded = shown on the Coordinator's Home (pending work merged into Home): a section title, no page header. */
export default function PendingWorkPage({ embedded = false } = {}) {
  const navigate = useNavigate();
  const location = useLocation();
  const { search, setSearch, filters, setFilters, page, setPage, pageSize, queryString } = useUrlFilters(FILTER_KEYS);
  const [data, setData] = useState(null);
  const [options, setOptions] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError('');
    fetchPendingWork(queryString)
      .then((res) => {
        if (cancelled) return;
        setData(res);
        setOptions((prev) => prev ?? res.options);
      })
      .catch((err) => !cancelled && setError(errorMessage(err)))
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, [queryString]);

  const filterDefs = useMemo(() => {
    if (!options) return [ATTENTION_FILTER];
    const statuses = [...new Set([...options.statuses.normal, ...options.statuses.advising])];
    return [
      {
        id: 'studentType',
        label: 'Student type',
        multiple: true,
        options: Object.entries(STUDENT_TYPE_LABELS).map(([value, label]) => ({ value, label })),
      },
      { id: 'status', label: 'Status', multiple: true, options: statuses.map((s) => ({ value: s, label: s })) },
      {
        id: 'advisor',
        label: 'Advisor',
        multiple: true,
        options: [
          { value: 'none', label: 'No advisor yet' },
          ...options.advisors.map((a) => ({ value: a._id, label: a.inAdvisingSystem ? a.fullName : `${a.fullName} (removed)` })),
        ],
      },
      {
        id: 'requestType',
        label: 'Awaiting request',
        multiple: true,
        options: options.requestTypes.map((t) => ({ value: t.type, label: t.label })),
      },
      ATTENTION_FILTER,
    ];
  }, [options]);

  const summary = data?.summary;
  const hasFilters = Boolean(search) || Object.keys(filters).length > 0;
  const clearAll = () => {
    setSearch('');
    setFilters({});
  };
  /** Clicking a group shows only that group in the list (replacing that one filter). */
  const only = (key, value) => setFilters({ ...filters, [key]: [value] });

  return (
    <>
      {embedded ? (
        <CardHeader title="Pending work" icon="alert" />
      ) : (
        // level 1: opened from Home ("Pending work ›"), not from the sidebar
        <div className="ot-backhead">
          <BackLink to="/" label="Home" />
          <PageHeader
            title="Pending Work"
            subtitle="Every student's workflow status, what is blocking them and which requests are waiting for someone. Statuses come from completed actions and cannot be edited here."
          />
        </div>
      )}

      {error && <Alert tone="danger">{error}</Alert>}

      <div className="m01-pw-stats">
        <Stat label="Students" value={summary?.students ?? '—'} icon="users" />
        <Stat label="Blocked by a step" value={summary?.blocked ?? '—'} icon="alert" hint="Have a blocking step" />
        <Stat label="Requests awaiting action" value={summary?.requests ?? '—'} icon="clock" />
        <Stat label="Students with open requests" value={summary?.withPending ?? '—'} icon="file" />
      </div>

      <div className="m01-pw-groups">
        {(summary?.byStudentType ?? []).map((g) => (
          <Card key={g.studentType}>
            <CardHeader
              title={`${STUDENT_TYPE_LABELS[g.studentType]} students`}
              icon={g.studentType === 'advising' ? 'grad' : 'users'}
              action={
                <Button size="sm" variant="ghost" onClick={() => only('studentType', g.studentType)}>
                  Show only
                </Button>
              }
            />
            <p className="m01-pw-meta">
              {g.students} student{g.students === 1 ? '' : 's'} · {g.blocked} blocked · {g.withPending} with open requests
            </p>
            {g.statuses.length === 0 ? (
              <p className="m01-pw-meta">No students match.</p>
            ) : (
              <ul className="m01-pw-list">
                {g.statuses.map((s) => (
                  <li key={s.status}>
                    {s.status === 'No status yet' ? (
                      <span className="ot-muted">No status yet</span>
                    ) : (
                      <button type="button" className="m01-pw-link" onClick={() => only('status', s.status)}>
                        <StatusBadge status={s.status} />
                      </button>
                    )}
                    <span className="m01-pw-count">{s.count}</span>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        ))}

        <Card>
          <CardHeader title="Requests awaiting action" icon="clock" />
          <ul className="m01-pw-list">
            {(summary?.byRequestType ?? []).map((t) => (
              <li key={t.type}>
                <button type="button" className="m01-pw-link" onClick={() => only('requestType', t.type)} disabled={!t.requests}>
                  <span className="m01-pw-name">{t.label}</span>
                  <span className="m01-pw-sub">
                    {STUDENT_TYPE_LABELS[t.studentType]} · waiting on {t.waitingOn}
                  </span>
                </button>
                <Badge tone={t.requests ? 'warning' : 'neutral'} dot={false}>
                  {t.requests}
                </Badge>
              </li>
            ))}
          </ul>
        </Card>
      </div>

      <Card>
        <CardHeader title="Advising students by Advisor" icon="userPlus" />
        <DataTable
          caption="Advising students grouped by Advisor"
          loading={loading && !summary}
          rows={summary?.byAdvisor ?? []}
          rowKey={(g) => g.advisor?._id ?? 'none'}
          onRowClick={(g) => only('advisor', g.advisor?._id ?? 'none')}
          columns={[
            {
              key: 'advisor',
              header: 'Advisor',
              render: (g) => (g.advisor ? <NameCell name={g.advisor.fullName} sub={g.advisor.email} /> : <Badge tone="warning">No advisor yet</Badge>),
            },
            { key: 'students', header: 'Students', align: 'center', render: (g) => g.students },
            { key: 'blocked', header: 'Blocked', align: 'center', render: (g) => g.blocked },
            { key: 'requests', header: 'Requests awaiting', align: 'center', render: (g) => g.requests },
            {
              key: 'statuses',
              header: 'Statuses',
              render: (g) => (
                <span className="m01-pw-tags">
                  {g.statuses.map((s) => (
                    <span key={s.status} className="m01-pw-tag">
                      <StatusBadge status={s.status} /> <span className="m01-pw-count">{s.count}</span>
                    </span>
                  ))}
                </span>
              ),
            },
          ]}
          empty={<EmptyState icon="users" title="No advising students match" />}
        />
      </Card>

      {/* search and the Filters button on one row */}
      <div className="ot-searchrow">
        <SearchBar value={search} onSearch={setSearch} placeholder="Search by ID, Name, Email" label="Search by student ID, name or email" />
        <div className="m01-pw-filters">
          <FilterBar filters={filterDefs} values={filters} onChange={setFilters} />
        </div>
      </div>

      <DataTable
        caption="Students and their pending work"
        loading={loading}
        rows={data?.items ?? []}
        onRowClick={(r) => navigate(`/students/${r._id}`, { state: { from: location.pathname + location.search } })}
        columns={[
          { key: 'student', header: 'Student', render: (r) => <NameCell name={r.fullName} sub={r.studentId} /> },
          { key: 'type', header: 'Type', render: (r) => STUDENT_TYPE_LABELS[r.studentType] ?? r.studentType },
          {
            key: 'advisor',
            header: 'Advisor',
            render: (r) =>
              r.studentType !== 'advising' ? <span className="ot-muted">—</span> : r.advisor ? r.advisor.fullName : <Badge tone="warning">None</Badge>,
          },
          {
            key: 'status',
            header: 'Workflow status',
            render: (r) => (r.status ? <StatusBadge status={r.status} /> : <span className="ot-muted">No group yet</span>),
          },
          {
            key: 'blockingStep',
            header: 'Blocking step',
            render: (r) => (r.blockingStep ? <span className="m01-act-reason">{r.blockingStep}</span> : <span className="ot-muted">—</span>),
          },
          {
            key: 'pending',
            header: 'Awaiting action',
            render: (r) =>
              r.pendingRequests.length === 0 ? (
                <span className="ot-muted">Nothing</span>
              ) : (
                <span className="m01-pw-tags">
                  {r.pendingRequests.map((p) => (
                    <span key={p.type} title={`Waiting on: ${p.waitingOn}`}>
                      <Badge tone="warning">
                        {p.label}
                        {p.count > 1 ? ` ×${p.count}` : ''}
                      </Badge>
                    </span>
                  ))}
                </span>
              ),
          },
        ]}
        empty={
          hasFilters ? (
            <EmptyState
              icon="search"
              title="No students match"
              description="Try another search or clear a filter."
              action={
                <Button size="sm" onClick={clearAll}>
                  Clear filters
                </Button>
              }
            />
          ) : (
            <EmptyState icon="checkCircle" title="No students yet" />
          )
        }
      />

      <Pagination page={page} total={data?.total ?? 0} pageSize={pageSize} onChange={setPage} />
    </>
  );
}
