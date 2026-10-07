import { useEffect, useState } from 'react';
import api, { errorMessage } from '../../../api/client';
import { Card, CardHeader, KeyValue, Alert, EmptyState, Spinner } from '../../../components/ui';

/** Req 15: the advising student's assigned advisor (full name + GUC email). */
export default function AssignedAdvisorCard() {
  const [advisor, setAdvisor] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    api
      .get('/profile/advisor')
      .then(({ data }) => setAdvisor(data.advisor))
      .catch((err) => setError(errorMessage(err)))
      .finally(() => setLoading(false));
  }, []);

  return (
    <Card>
      <CardHeader title="My advisor" icon="user" req="15" />
      {loading && <Spinner label="Loading your advisor…" />}
      {!loading && error && <Alert tone="danger">{error}</Alert>}
      {!loading && !error && !advisor && (
        <EmptyState icon="user" title="No advisor assigned yet" description="The coordinator will assign you an advisor." />
      )}
      {!loading && !error && advisor && (
        <div className="ot-grid ot-grid--2">
          <KeyValue label="Full name" value={advisor.fullName} icon="user" />
          <KeyValue label="GUC email" value={advisor.email} icon="mail" />
        </div>
      )}
    </Card>
  );
}
