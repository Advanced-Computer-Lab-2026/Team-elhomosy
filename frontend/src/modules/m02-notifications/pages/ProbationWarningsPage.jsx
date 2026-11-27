import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Alert,
  Badge,
  Button,
  ConfirmDialog,
  DataTable,
  EmptyState,
  FilterBar,
  NameCell,
  PageHeader,
  Pagination,
  useFitRows,
  SearchBar,
  useToast,
} from '../../../components/ui';
import { useUrlFilters } from '../../../hooks';
import { errorMessage } from '../../../api/client';
import { useAuth } from '../../../context/AuthContext';
import { fetchProbationWarnings, runProbationWarnings, sendProbationWarning } from '../api';

/**
 * MODULE 2: Probation warnings (req 118). Advisors, Coordinator and Administrator.
 * An advising student who stays on probation for two consecutive semesters is emailed a warning automatically
 * (once per term). This page shows who was warned and lets the Coordinator send due warnings now or send one again.
 */

const WARNING = {
  sent: { label: 'Email sent', tone: 'success' },
  due: { label: 'Due', tone: 'warning' },
  failed: { label: 'Sending failed', tone: 'danger' },
  not_due: { label: 'Not due yet', tone: 'neutral' },
};

const FILTERS = [
  {
    id: 'warning',
    label: 'Warning email',
    multiple: true,
    options: [
      { value: 'sent', label: 'Email sent' },
      { value: 'due', label: 'Due' },
      { value: 'not_due', label: 'Not due yet' },
    ],
  },
];

const dateTime = (d) =>
  d ? new Date(d).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '—';

export default function ProbationWarningsPage() {
  const { user } = useAuth();
  const isCoordinator = user?.role === 'coordinator';
  const toast = useToast();
  const { search, setSearch, filters, setFilters, page, setPage, queryString: urlQuery } = useUrlFilters(['warning']);

  const [data, setData] = useState({ items: [], total: 0, summary: null, term: null });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [running, setRunning] = useState(false);
  const [resend, setResend] = useState(null); // row waiting for confirmation
  const [sending, setSending] = useState(false);

  // rows per page = the whole rows that fit in the space left on the screen (the server is asked for that many)
  const fit = useFitRows({ rowHeight: 64, watch: loading, page, onPage: setPage });
  const queryString = useMemo(() => {
    const q = new URLSearchParams(urlQuery);
    q.set('limit', String(fit.size));
    return q.toString();
  }, [urlQuery, fit.size]);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      setData(await fetchProbationWarnings(queryString));
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [queryString]);

  useEffect(() => {
    if (fit.ready) load(); // the page size is not known before the first measure
  }, [load, fit.ready]);

  const runNow = async () => {
    setRunning(true);
    try {
      const r = await runProbationWarnings();
      toast(
        r.sent || r.failed
          ? `${r.sent} warning ${r.sent === 1 ? 'email' : 'emails'} sent${r.failed ? `, ${r.failed} failed` : ''}`
          : 'No warnings were due. Everyone due was already emailed this term.',
        { tone: r.failed ? 'danger' : 'success' }
      );
      load();
    } catch (err) {
      toast(errorMessage(err), { tone: 'danger' });
    } finally {
      setRunning(false);
    }
  };

  const confirmSend = async () => {
    setSending(true);
    try {
      await sendProbationWarning(resend._id);
      toast(`Warning email sent to ${resend.fullName}`);
      setResend(null);
      load();
    } catch (err) {
      toast(errorMessage(err), { tone: 'danger' });
    } finally {
      setSending(false);
    }
  };

  const hasFilters = Boolean(search) || Object.keys(filters).length > 0;
  const canSend = (row) => isCoordinator && row.warning.status !== 'not_due';

  return (
    <>
      <PageHeader
        title="Probation warnings"
        subtitle="Advising students on probation get a warning email automatically after their second consecutive probation semester."
        actions={
          isCoordinator && (
            <Button variant="primary" icon="send" loading={running} onClick={runNow}>
              Send due warnings
            </Button>
          )
        }
      />

      {/* search and the Filters button on one row */}
      <div className="ot-searchrow">
        <SearchBar value={search} onSearch={setSearch} placeholder="Search by ID, Name, Email" label="Search by student ID, full name or GUC email" />
        <FilterBar
          filters={FILTERS}
          values={filters}
          onChange={setFilters}
        />
      </div>

      {error && (
        <Alert tone="danger" title="Could not load probation warnings">
          {error}
        </Alert>
      )}

      <div className="ot-fit" ref={fit.ref}>
      <DataTable
        caption="Advising students on probation"
        loading={loading}
        rows={data.items}
        columns={[
          { key: 'student', header: 'Student', render: (s) => <NameCell name={s.fullName} sub={s.email} /> },
          { key: 'id', header: 'Student ID', render: (s) => <span className="ot-mono">{s.studentId}</span> },
          { key: 'gpa', header: 'GPA', align: 'right', render: (s) => (typeof s.gpa === 'number' ? s.gpa.toFixed(2) : '—') },
          {
            key: 'semesters',
            header: 'On probation',
            render: (s) => `${s.consecutiveProbationSemesters} ${s.consecutiveProbationSemesters === 1 ? 'semester' : 'semesters in a row'}`,
          },
          { key: 'advisor', header: 'Advisor', render: (s) => s.assignedAdvisor?.fullName ?? '—' },
          {
            key: 'warning',
            header: 'Warning email',
            render: (s) => {
              const w = WARNING[s.warning.status];
              const sent = s.warning.sentAt && `${dateTime(s.warning.sentAt)}${s.warning.sendCount > 1 ? ` (${s.warning.sendCount}×)` : ''}`;
              return (
                <div className="ot-col" style={{ gap: 2, alignItems: 'flex-start' }} title={s.warning.error ?? undefined}>
                  <Badge tone={w.tone}>{w.label}</Badge>
                  {sent && <span className="ot-muted" style={{ fontSize: 12 }}>{sent}</span>}
                </div>
              );
            },
          },
          ...(isCoordinator
            ? [
                {
                  key: 'action',
                  header: '',
                  align: 'right',
                  render: (s) =>
                    canSend(s) ? (
                      <Button size="sm" icon="mail" onClick={() => setResend(s)}>
                        {s.warning.status === 'sent' ? 'Send again' : 'Send now'}
                      </Button>
                    ) : null,
                },
              ]
            : []),
        ]}
        empty={
          <EmptyState
            icon="users"
            title="No students match"
            description={hasFilters ? 'Try another search or clear a filter.' : 'No advising student is on probation right now.'}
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
      </div>
      <div className="ot-fit-foot">
        <Pagination inline page={page} total={data.total} pageSize={fit.size} onChange={setPage} label="Probation warnings pages" />
      </div>

      <ConfirmDialog
        open={Boolean(resend)}
        onClose={() => setResend(null)}
        onConfirm={confirmSend}
        loading={sending}
        tone="info"
        title={resend?.warning.status === 'sent' ? 'Send the warning again?' : 'Send the warning now?'}
        confirmLabel="Send email"
      >
        {resend &&
          `${resend.fullName} will receive the probation warning at ${resend.email}: they have been on probation for ${resend.consecutiveProbationSemesters} consecutive semesters and may be exposed to termination if they do not leave probation next semester.`}
      </ConfirmDialog>
    </>
  );
}
