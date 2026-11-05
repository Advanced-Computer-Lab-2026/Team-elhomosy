import { useEffect, useState } from 'react';
import api, { errorMessage } from '../../../api/client';
import {
  PageHeader, Card, CardHeader, DataTable, KeyValue, Tag, StatusBadge, Button, Note, Pagination, EmptyState, Spinner, Alert, useToast,
} from '../../../components/ui';

const PAGE_SIZE = 20;
const KIND_LABELS = { repeated: 'Repeated course', new: 'New course' };
const AWAITING_CHOICE = 'Awaiting Payment Choice';
const SETTLEMENT_CHOICES = [
  { value: 'pay_now', label: 'Pay now', icon: 'wallet' },
  { value: 'next_installment', label: 'Add to next installment', icon: 'calendar' },
];

const money = (n) => `EGP ${Number(n ?? 0).toLocaleString('en-US')}`;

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
 */
function SettlementChoice({ request }) {
  const toast = useToast();
  const [chosen, setChosen] = useState(request.settlementOption);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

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
          <Button key={c.value} size="sm" icon={c.icon} variant={chosen === c.value ? 'primary' : 'secondary'} disabled={saving} onClick={() => choose(c.value)}>
            {c.label}
          </Button>
        ))}
      </div>
      <Note>You can change your choice. This request stays {AWAITING_CHOICE} until you confirm an option.</Note>
    </div>
  );
}

/** One approved request: its itemized courses, total credit hours, total cost and settlement. */
function ExtraHoursRequestCard({ request }) {
  const courses = request.courses ?? []; // older requests have no itemized courses
  const totalHours = courses.reduce((sum, c) => sum + c.creditHours, 0);

  return (
    <Card>
      <CardHeader
        title={`Extra-hours request ${request.reference ?? ''}`}
        icon="file"
        action={request.settlementStatus ? <StatusBadge status={request.settlementStatus} /> : null}
      />
      <div className="ot-col">
        <DataTable columns={COLUMNS} rows={courses} rowKey={(c) => `${c.course?._id}-${c.kind}`} />
        <div className="ot-grid ot-grid--2">
          <KeyValue label="Total credit hours" value={totalHours} />
          <KeyValue label="Total cost" value={money(request.amount)} />
        </div>
        {request.settlementStatus === AWAITING_CHOICE && <SettlementChoice request={request} />}
      </div>
    </Card>
  );
}

/** Reqs 88, 90: the advising student's Coordinator-approved extra-hours requests, itemized, and the settlement choice. */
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
      <PageHeader title="My extra hours" subtitle="Extra-hours requests approved by the Coordinator." />
      {error && <Alert tone="danger">{error}</Alert>}
      {loading && <Spinner label="Loading your requests…" />}
      {!loading && !error && data.items.length === 0 && (
        <Card>
          <EmptyState icon="file" title="No approved extra-hours requests" description="Requests appear here once the Coordinator approves them." />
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
    </>
  );
}
