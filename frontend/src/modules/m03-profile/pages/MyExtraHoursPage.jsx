import { useEffect, useState } from 'react';
import api, { errorMessage } from '../../../api/client';
import {
  PageHeader, Card, CardHeader, DataTable, KeyValue, Tag, StatusBadge, Button, Note, ConfirmDialog, Pagination, EmptyState, Spinner, Alert, useToast,
} from '../../../components/ui';
import PaymentHistoryCard from '../components/PaymentHistoryCard';
import ExtraHoursHistoryDrawer from '../components/ExtraHoursHistoryDrawer';

const PAGE_SIZE = 20;
const KIND_LABELS = { repeated: 'Repeated course', new: 'New course' };
const AWAITING_CHOICE = 'Awaiting Payment Choice';
const SETTLEMENT_CHOICES = [
  { value: 'pay_now', label: 'Pay now', icon: 'wallet' },
  { value: 'next_installment', label: 'Add to next installment', icon: 'calendar' },
];

const money = (n) => `EGP ${Number(n ?? 0).toLocaleString('en-US')}`;
const date = (d) => new Date(d).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });

const COLUMNS = [
  { key: 'course', header: 'Course', render: (c) => (c.course ? `${c.course.code} ${c.course.name}` : '—') },
  { key: 'kind', header: 'Type', render: (c) => <Tag>{KIND_LABELS[c.kind]}</Tag> },
  { key: 'creditHours', header: 'Credit hours', align: 'right' },
  { key: 'pricePerHour', header: 'Price per hour', align: 'right', render: (c) => money(c.pricePerHour) },
  { key: 'subtotal', header: 'Subtotal', align: 'right', render: (c) => money(c.subtotal) },
];

/**
 * Req 90: pick pay now or next installment. The choice can change until it is confirmed,
 * so the request stays Awaiting Payment Choice here.
 * Req 92: confirm the next installment, which creates the deferred charge.
 */
function SettlementChoice({ request, onDeferred }) {
  const toast = useToast();
  const [chosen, setChosen] = useState(request.settlementOption);
  const [saving, setSaving] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [error, setError] = useState('');

  const confirmInstallment = async () => {
    setSaving(true);
    setError('');
    try {
      const { data } = await api.post(`/profile/my-extra-hours/${request._id}/confirm-installment`);
      toast('Added to your next installment');
      onDeferred(data);
    } catch (err) {
      setError(errorMessage(err));
      setConfirmOpen(false);
      setSaving(false);
    }
  };

  const choose = async (option) => {
    setSaving(true);
    setError('');
    try {
      const { data } = await api.patch(`/profile/my-extra-hours/${request._id}/choice`, { option });
      setChosen(data.request.settlementOption);
      toast('Choice saved');
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="ot-col">
      {error && <Alert tone="danger">{error}</Alert>}
      <div className="ot-row">
        {SETTLEMENT_CHOICES.map((c) => (
          <Button key={c.value} size="sm" icon={chosen === c.value ? 'check' : c.icon} disabled={saving} onClick={() => choose(c.value)}>
            {c.label}
          </Button>
        ))}
        {chosen === 'next_installment' && (
          <Button size="sm" variant="primary" disabled={saving} onClick={() => setConfirmOpen(true)}>
            Confirm next installment
          </Button>
        )}
      </div>
      <Note>You can change your choice. This request stays {AWAITING_CHOICE} until you confirm an option.</Note>
      <ConfirmDialog
        open={confirmOpen}
        onClose={() => setConfirmOpen(false)}
        onConfirm={confirmInstallment}
        title={`Add ${money(request.amount)} to your next installment?`}
        confirmLabel="Confirm"
        tone="info"
        loading={saving}
      >
        The approved hours become active immediately. Your wallet is not charged and no payment is taken now.
      </ConfirmDialog>
    </div>
  );
}

/** Req 92: the outstanding deferred charge. It is not a payment, so it is never labelled as paid. */
function DeferredCharge({ charge }) {
  return (
    <div className="ot-grid ot-grid--4">
      <KeyValue label="Deferred-charge reference" value={charge.reference} />
      <KeyValue label="Installment" value={charge.installment?.label} />
      <KeyValue label="Amount due" value={money(charge.amount)} />
      <KeyValue label="Confirmed on" value={date(charge.confirmedAt)} />
    </div>
  );
}

const DECISION_LABELS = { approved: 'Approved', paid: 'Paid', rejected: 'Rejected' };

/** One request: its itemized courses, total credit hours, total cost, settlement and history. */
function ExtraHoursRequestCard({ request }) {
  const courses = request.courses ?? []; // older requests have no itemized courses
  const totalHours = courses.reduce((sum, c) => sum + c.creditHours, 0);
  const [settlementStatus, setSettlementStatus] = useState(request.settlementStatus);
  const [deferredCharge, setDeferredCharge] = useState(request.deferredCharge);
  const [historyOpen, setHistoryOpen] = useState(false);
  const status = settlementStatus ?? DECISION_LABELS[request.status];

  const onDeferred = (data) => {
    setSettlementStatus(data.request.settlementStatus);
    setDeferredCharge(data.deferredCharge);
  };

  return (
    <Card>
      <CardHeader
        title={`Extra-hours request ${request.reference ?? ''}`}
        icon="file"
        action={
          <div className="ot-row">
            {status && <StatusBadge status={status} />}
            <Button size="sm" variant="ghost" icon="clock" onClick={() => setHistoryOpen(true)}>
              History
            </Button>
          </div>
        }
      />
      <ExtraHoursHistoryDrawer requestId={request._id} open={historyOpen} onClose={() => setHistoryOpen(false)} />
      <div className="ot-col">
        <DataTable columns={COLUMNS} rows={courses} rowKey={(c) => `${c.course?._id}-${c.kind}`} />
        <div className="ot-grid ot-grid--2">
          <KeyValue label="Total credit hours" value={totalHours} />
          <KeyValue label="Total cost" value={money(request.amount)} />
        </div>
        {settlementStatus === AWAITING_CHOICE && <SettlementChoice request={request} onDeferred={onDeferred} />}
        {deferredCharge && <DeferredCharge charge={deferredCharge} />}
      </div>
    </Card>
  );
}

/** Reqs 88, 90, 92, 95: the advising student's decided extra-hours requests, itemized, their settlement and history. */
export default function MyExtraHoursPage() {
  const [data, setData] = useState({ items: [], total: 0 });
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    setLoading(true);
    api
      .get(`/profile/my-extra-hours?page=${page}&limit=${PAGE_SIZE}`)
      .then(({ data }) => {
        setData(data);
        setError('');
      })
      .catch((err) => setError(errorMessage(err)))
      .finally(() => setLoading(false));
  }, [page]);

  return (
    <>
      <PageHeader title="My extra hours" subtitle="Extra-hours requests the Coordinator has decided on." />
      {error && <Alert tone="danger">{error}</Alert>}
      {loading && <Spinner label="Loading your requests…" />}
      {!loading && !error && data.items.length === 0 && (
        <Card>
          <EmptyState icon="file" title="No decided extra-hours requests" description="Requests appear here once the Coordinator approves or rejects them." />
        </Card>
      )}
      {!loading && !error && data.items.length > 0 && (
        <div className="ot-col">
          {data.items.map((request) => (
            <ExtraHoursRequestCard key={request._id} request={request} />
          ))}
          {data.total > PAGE_SIZE && <Pagination page={page} total={data.total} pageSize={PAGE_SIZE} onChange={setPage} />}
        </div>
      )}
      <PaymentHistoryCard />
    </>
  );
}
