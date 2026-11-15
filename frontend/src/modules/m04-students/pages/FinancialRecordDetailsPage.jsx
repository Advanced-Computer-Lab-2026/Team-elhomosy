import { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import api, { errorMessage } from '../../../api/client';
import { Alert, Badge, Card, CardHeader, KeyValue, PageHeader, Spinner, StatusBadge } from '../../../components/ui';
import ReversalActions from '../../m03-profile/components/ReversalActions';
import { FINANCIAL_STATUS_LABELS, PAYMENT_METHOD_LABELS } from '../../m03-profile/labels';

const money = (amount) => `EGP ${Number(amount ?? 0).toLocaleString('en-US')}`;
const dateTime = (value) => (value ? new Date(value).toLocaleString('en-GB') : '—');
const settlementLabel = (option) => ({
  pay_now: 'Immediate payment',
  next_installment: 'Deferred to next installment',
}[option] ?? option ?? '—');

export default function FinancialRecordDetailsPage() {
  const { id } = useParams();
  const [record, setRecord] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [reloadKey, setReloadKey] = useState(0);

  const loadRecord = useCallback(async () => {
    setLoading(true);
    try {
      const { data } = await api.get(`/students/financial-records/${id}`);
      setRecord(data.record);
      setError('');
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    loadRecord();
  }, [loadRecord, reloadKey]);

  const canReverse =
    (record?.settlementOption === 'pay_now' && record.status === 'paid') ||
    (record?.settlementOption === 'next_installment' && record.status === 'outstanding');

  return (
    <>
      <PageHeader
        title="Financial Record"
        breadcrumbs={[
          { label: 'Financial Records', to: '/financial-records' },
          { label: record?.reference ?? 'Details' },
        ]}
      />
      {error && <Alert tone="danger">{error}</Alert>}
      {loading && <Spinner />}
      {!loading && record && (
        <div className="ot-col">
          <Card>
            <CardHeader title="Record details" icon="file" />
            <div className="ot-grid ot-grid--2">
              <KeyValue label="Student" value={record.student ? `${record.student.fullName} (${record.student.student?.studentId ?? '—'})` : '—'} />
              <KeyValue label="Request" value={record.request?.reference ?? '—'} />
              <KeyValue label="Request details" value={record.request?.requestDetails ?? '—'} />
              <KeyValue label="Amount" value={money(record.amount)} />
              <KeyValue label="Settlement option" value={settlementLabel(record.settlementOption)} />
              <KeyValue label="Payment method" value={record.method ? PAYMENT_METHOD_LABELS[record.method] ?? record.method : '—'} />
              <KeyValue label="Transaction / deferred-charge reference" value={record.reference} />
              <KeyValue label="Gateway transaction ID" value={record.gatewayTransactionId ?? '—'} />
              <KeyValue label="Installment" value={record.installment?.label ?? '—'} />
              <KeyValue label="Relevant date" value={dateTime(record.paidAt ?? record.confirmedAt ?? record.reversal?.at ?? record.createdAt)} />
              <KeyValue label="Status" value={<StatusBadge status={FINANCIAL_STATUS_LABELS[record.status] ?? record.status} />} />
              <KeyValue label="Created" value={dateTime(record.createdAt)} />
              {record.reversal && (
                <>
                  <KeyValue label="Reversal" value={<Badge tone="neutral">{record.reversal.kind}</Badge>} />
                  <KeyValue label="Reversal reason" value={record.reversal.reason ?? '—'} />
                </>
              )}
            </div>
          </Card>
          {canReverse && (
            <Card>
              <CardHeader title="Actions" icon="checkCircle" />
              <ReversalActions record={record} onReversed={() => setReloadKey((key) => key + 1)} />
            </Card>
          )}
        </div>
      )}
      {!loading && !record && !error && (
        <Alert tone="danger">
          Financial record not found. <Link to="/financial-records">Return to financial records</Link>
        </Alert>
      )}
    </>
  );
}
