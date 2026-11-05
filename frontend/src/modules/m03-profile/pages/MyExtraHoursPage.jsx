import { useEffect, useState } from 'react';
import api, { errorMessage } from '../../../api/client';
import { PageHeader, Card, CardHeader, DataTable, KeyValue, Tag, Pagination, EmptyState, Spinner, Alert } from '../../../components/ui';

const PAGE_SIZE = 20;
const KIND_LABELS = { repeated: 'Repeated course', new: 'New course' };

const money = (n) => `EGP ${Number(n ?? 0).toLocaleString('en-US')}`;

const COLUMNS = [
  { key: 'course', header: 'Course', render: (c) => (c.course ? `${c.course.code} ${c.course.name}` : '—') },
  { key: 'kind', header: 'Type', render: (c) => <Tag>{KIND_LABELS[c.kind]}</Tag> },
  { key: 'creditHours', header: 'Credit hours', align: 'right' },
  { key: 'pricePerHour', header: 'Price per hour', align: 'right', render: (c) => money(c.pricePerHour) },
  { key: 'subtotal', header: 'Subtotal', align: 'right', render: (c) => money(c.subtotal) },
];

/** One approved request: its itemized courses, total credit hours and total cost. */
function ExtraHoursRequestCard({ request }) {
  const courses = request.courses ?? []; // older requests have no itemized courses
  const totalHours = courses.reduce((sum, c) => sum + c.creditHours, 0);

  return (
    <Card>
      <CardHeader title={`Extra-hours request ${request.reference ?? ''}`} icon="file" />
      <div className="ot-col">
        <DataTable columns={COLUMNS} rows={courses} rowKey={(c) => `${c.course?._id}-${c.kind}`} />
        <div className="ot-grid ot-grid--2">
          <KeyValue label="Total credit hours" value={totalHours} />
          <KeyValue label="Total cost" value={money(request.amount)} />
        </div>
      </div>
    </Card>
  );
}

/** Req 88: the advising student's Coordinator-approved extra-hours requests with their itemized cost. */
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
