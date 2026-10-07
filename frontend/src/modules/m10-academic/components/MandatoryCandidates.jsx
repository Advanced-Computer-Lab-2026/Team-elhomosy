import { useEffect, useState } from 'react';
import { Card, DataTable, Badge, Note, Alert, EmptyState } from '../../../components/ui';
import { errorMessage } from '../../../api/client';
import { fetchMandatoryCandidates } from '../api';

/**
 * MODULE 10, req 61 (advisors and coordinators only): courses the student never passed whose latest
 * attempt was failed or unattended. Removal requests arrive in Sprint 2, so none are applied yet.
 * onLoaded (optional, stable) receives the number of candidates, for the tab count.
 */

const REASON_TONE = { Failed: 'danger', Unattended: 'warning' };

export default function MandatoryCandidates({ studentId, onLoaded }) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let cancelled = false; // ignore an old answer that arrives after a newer request
    setLoading(true);
    setError('');
    fetchMandatoryCandidates(studentId)
      .then((result) => {
        if (cancelled) return;
        setData(result);
        onLoaded?.(result.total);
      })
      .catch((err) => {
        if (!cancelled) setError(errorMessage(err));
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [studentId, onLoaded]);

  return (
    <Card>
      <div className="ot-col">
        {error && <Alert tone="danger">{error}</Alert>}
        {!error && (
          <DataTable
            caption="Mandatory-course candidates"
            loading={loading}
            rows={data?.items ?? []}
            rowKey="courseCode"
            columns={[
              { key: 'courseCode', header: 'Code', width: 120, render: (r) => <span className="ot-mono">{r.courseCode}</span> },
              { key: 'courseName', header: 'Course' },
              { key: 'creditHours', header: 'Credit hours', align: 'right', width: 120 },
              {
                key: 'reason',
                header: 'Reason',
                width: 130,
                render: (r) => (
                  <Badge tone={REASON_TONE[r.reason]} dot={false}>
                    {r.reason}
                  </Badge>
                ),
              },
              { key: 'whenLabel', header: 'When' },
            ]}
            empty={<EmptyState icon="checkCircle" title="No mandatory-course candidates" description="The student has no failed or unattended courses left." />}
          />
        )}
        <Note>Failed and unattended courses are mandatory unless an approved removal applies.</Note>
      </div>
    </Card>
  );
}
