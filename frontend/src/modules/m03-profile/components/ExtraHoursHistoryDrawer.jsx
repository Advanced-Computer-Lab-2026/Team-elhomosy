import { useEffect, useState } from 'react';
import api, { errorMessage } from '../../../api/client';
import { Drawer, DataTable, KeyValue, StatusBadge, Alert } from '../../../components/ui';
import { ROLE_LABELS } from '../labels';
import { formatMoney as money } from '../../../utils/format';


const dateTime = (d) =>
  d ? new Date(d).toLocaleString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' , timeZone: 'Africa/Cairo' }) : '—';

const COLUMNS = [
  { key: 'at', header: 'Date', render: (e) => dateTime(e.at) },
  { key: 'label', header: 'Status', render: (e) => <StatusBadge status={e.label} /> },
  { key: 'by', header: 'By', render: (e) => (e.by ? `${e.by.fullName} (${ROLE_LABELS[e.by.role] ?? e.by.role})` : 'System') },
  { key: 'note', header: 'Note / reference', render: (e) => [e.note, e.reference].filter(Boolean).join(' · ') || '—' },
];

/**
 * Req 95: the status and decision history of one extra hours request.
 * Used by the advising student (My extra hours) and the Coordinator (Extra-Hours Records). Any page that shows an
 * extra hours request to its Advisor can use it too:
 *   <ExtraHoursHistoryDrawer requestId={id} open={open} onClose={() => setOpen(false)} />
 */
export default function ExtraHoursHistoryDrawer({ requestId, open, onClose }) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!open || !requestId) return;
    setLoading(true);
    setError('');
    api
      .get(`/profile/extra-hours-requests/${requestId}/history`)
      .then(({ data }) => setData(data))
      .catch((err) => setError(errorMessage(err)))
      .finally(() => setLoading(false));
  }, [open, requestId]);

  const request = data?.request;

  return (
    <Drawer open={open} onClose={onClose} title={`Extra Hours Request ${request?.reference ?? ''}`} description="Status and decision history">
      <div className="ot-col">
        {error && <Alert tone="danger">{error}</Alert>}
        {request && (
          <div className="ot-grid ot-grid--3">
            <KeyValue label="Student" value={request.student ? `${request.student.fullName} (${request.student.studentId ?? '—'})` : '—'} />
            <KeyValue label="Total cost" value={money(request.amount)} />
            <KeyValue label="Current status" value={<StatusBadge status={request.status} />} />
          </div>
        )}
        <DataTable columns={COLUMNS} rows={data?.events ?? []} rowKey={(e) => `${e.at}-${e.label}-${e.reference ?? ''}`} loading={loading} />
      </div>
    </Drawer>
  );
}
