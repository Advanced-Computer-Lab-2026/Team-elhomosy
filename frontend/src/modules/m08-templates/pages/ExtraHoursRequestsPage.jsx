import { useCallback, useEffect, useMemo, useState } from 'react';
import { Alert, Badge, Button, Card, DataTable, EmptyState, FilterBar, NameCell, PageHeader, Pagination, SearchBar, useToast } from '../../../components/ui';
import { useUrlFilters } from '../../../hooks';
import { useAuth } from '../../../context/AuthContext';
import { errorMessage } from '../../../api/client';
import { decideExtraHoursRequest, fetchExtraHoursRequest, fetchExtraHoursRequests, withdrawExtraHoursRequest } from '../api';
import { DECISIONS, DECISION_TONE, SETTLEMENT_TONE, formatDate, money, settlementOptionLabel } from '../extraHours';
import ExtraHoursDetailsModal from '../components/ExtraHoursDetailsModal';
import NewExtraHoursModal from '../components/NewExtraHoursModal';

const FILTER_KEYS = ['advisor', 'decision', 'settlementOption', 'settlementStatus'];

/**
 * Extra-hours requests (Module 8).
 * Advisor: the requests I sent, "New request" (req 83) and Withdraw on pending ones (req 96).
 * Coordinator: every request (req 84), search by student ID (req 85), filters by Advisor, decision, settlement option
 * and settlement status (req 86); a row opens the details with Approve / Reject and a response note (req 87).
 * Search, filters and page live in the URL.
 */
export default function ExtraHoursRequestsPage() {
  const { user } = useAuth();
  const isCoordinator = user?.role === 'coordinator';
  const toast = useToast();
  const { search, setSearch, filters, setFilters, page, setPage, pageSize, queryString } = useUrlFilters(FILTER_KEYS);
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [open, setOpen] = useState(null); // the request shown in the details pop-up
  const [creating, setCreating] = useState(false);

  const load = useCallback(() => {
    setLoading(true);
    return fetchExtraHoursRequests(queryString)
      .then((d) => {
        setData(d);
        setError('');
      })
      .catch((err) => setError(errorMessage(err)))
      .finally(() => setLoading(false));
  }, [queryString]);
  useEffect(() => {
    load();
  }, [load]);

  const filterDefs = useMemo(
    () => [
      ...(isCoordinator ? [{ id: 'advisor', label: 'Advisor', options: (data?.advisors ?? []).map((a) => ({ value: a._id, label: a.fullName })), multiple: true }] : []),
      { id: 'decision', label: 'Decision', options: DECISIONS, multiple: true },
      { id: 'settlementOption', label: 'Settlement option', options: [{ value: 'none', label: 'Not chosen' }, ...(data?.settlementOptions ?? []).map((o) => ({ value: o, label: settlementOptionLabel(o) }))], multiple: true },
      { id: 'settlementStatus', label: 'Settlement status', options: [{ value: 'none', label: 'Not payable yet' }, ...(data?.settlementStatuses ?? []).map((s) => ({ value: s, label: s }))], multiple: true },
    ],
    [isCoordinator, data]
  );

  const openRow = async (row) => {
    try {
      setOpen(await fetchExtraHoursRequest(row._id));
    } catch (err) {
      toast(errorMessage(err), { tone: 'danger' });
    }
  };
  const decide = async (decision, note) => {
    const fresh = await decideExtraHoursRequest(open._id, decision, note);
    toast(`${fresh.reference} ${decision === 'approve' ? 'approved' : 'rejected'}`);
    setOpen(fresh);
    await load();
  };
  const withdraw = async () => {
    const fresh = await withdrawExtraHoursRequest(open._id);
    toast(`${fresh.reference} withdrawn`);
    setOpen(null);
    await load();
  };

  const columns = [
    { key: 'reference', header: 'Request', render: (r) => <span className="ot-mono">{r.reference ?? '—'}</span> },
    { key: 'student', header: 'Student', render: (r) => (r.student ? <NameCell name={r.student.fullName} sub={r.student.studentId} /> : '—') },
    ...(isCoordinator ? [{ key: 'advisor', header: 'Advisor', render: (r) => r.advisor?.fullName ?? '—' }] : []),
    { key: 'hours', header: 'Hours', align: 'right', render: (r) => r.totalHours },
    { key: 'amount', header: 'Total', align: 'right', render: (r) => money(r.amount) },
    { key: 'decision', header: 'Decision', render: (r) => <Badge tone={DECISION_TONE[r.decision] ?? 'neutral'}>{r.decision}</Badge> },
    {
      key: 'settlement',
      header: 'Settlement',
      render: (r) =>
        r.settlementStatus ? (
          <div className="ot-col" style={{ gap: 2 }}>
            <Badge tone={SETTLEMENT_TONE[r.settlementStatus] ?? 'neutral'}>{r.settlementStatus}</Badge>
            {r.settlementOption && <span className="ot-muted" style={{ fontSize: 12 }}>{settlementOptionLabel(r.settlementOption)}</span>}
          </div>
        ) : (
          <span className="ot-muted">—</span>
        ),
    },
    { key: 'date', header: 'Sent', render: (r) => formatDate(r.submittedAt) },
  ];

  return (
    <>
      <PageHeader
        title="Extra-hours requests"
        subtitle={isCoordinator ? 'Review the extra credit hours advisors ask for.' : 'Extra credit hours you asked for your advising students.'}
        actions={
          !isCoordinator && (
            <Button variant="primary" icon="plus" onClick={() => setCreating(true)}>
              New request
            </Button>
          )
        }
      />

      {isCoordinator && <SearchBar value={search} onSearch={setSearch} placeholder="Search by student ID, e.g. 58-12876" />}
      <FilterBar filters={filterDefs} values={filters} onChange={setFilters} resultLabel={data ? `${data.total} ${data.total === 1 ? 'request' : 'requests'}` : undefined} />

      {error && <Alert tone="danger" title="Could not load the requests">{error}</Alert>}
      <Card padding={0}>
        <DataTable
          caption="Extra-hours requests"
          rows={data?.items ?? []}
          columns={columns}
          loading={loading && !data}
          onRowClick={openRow}
          empty={
            <EmptyState
              icon="file"
              title={search || Object.keys(filters).length ? 'No requests match' : 'No extra-hours requests yet'}
              description={search || Object.keys(filters).length ? 'Try a different student ID or clear a filter.' : isCoordinator ? 'Requests from advisors appear here.' : 'Use "New request" to ask for extra hours.'}
            />
          }
        />
      </Card>
      {data && <Pagination page={page} total={data.total} pageSize={pageSize} onChange={setPage} />}

      <ExtraHoursDetailsModal
        request={open}
        onClose={() => setOpen(null)}
        canDecide={isCoordinator}
        onDecide={decide}
        canWithdraw={!isCoordinator}
        onWithdraw={withdraw}
      />

      <NewExtraHoursModal
        open={creating}
        onClose={() => setCreating(false)}
        onCreated={async (r) => {
          setCreating(false);
          toast(`Request ${r.reference} sent to the coordinator`);
          await load();
        }}
      />
    </>
  );
}
