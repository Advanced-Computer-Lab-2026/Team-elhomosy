import { useCallback, useEffect, useState } from 'react';
import { PageHeader, Button, SearchBar, DataTable, NameCell, Pagination, EmptyState, Alert } from '../../../components/ui';
import { errorMessage } from '../../../api/client';
import { fetchAdvisors } from '../api';
import { formatDate } from '../utils';
import AdvisorEmailModal from '../components/AdvisorEmailModal';

/**
 * MODULE 5, Coordinator: the advisors who are in the advising system.
 *  - "Add advisor" (req 11) and "Remove advisor" (req 12) both work by typing the advisor's GUC email.
 *  - Assigning advisors to students (req 14) is on the Advising Students page (coordinator only).
 */
export default function AdvisorsPage() {
  const [search, setSearch] = useState('');
  const [data, setData] = useState({ items: [], total: 0 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [modal, setModal] = useState(null); // 'add' | 'remove' | null

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      setData(await fetchAdvisors({ inSystem: 'true', search, limit: 100 }));
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [search]);

  useEffect(() => {
    load();
  }, [load]);

  return (
    <>
      <PageHeader
        title="Advisors"
        subtitle="Advisors in the advising system. Add or remove an advisor using their GUC email."
        actions={
          <>
            <Button icon="trash" onClick={() => setModal('remove')}>
              Remove advisor
            </Button>
            <Button variant="primary" icon="userPlus" onClick={() => setModal('add')}>
              Add advisor
            </Button>
          </>
        }
      />

      <div style={{ display: 'flex' }}>
        <SearchBar value={search} onSearch={setSearch} placeholder="Search by Name, Email" label="Search advisors by name or GUC email" />
      </div>
      {error && <Alert tone="danger">{error}</Alert>}

      <DataTable
        caption="Advisors in the advising system"
        loading={loading}
        rows={data.items}
        columns={[
          { key: 'name', header: 'Advisor', render: (a) => <NameCell name={a.fullName} sub={a.email} /> },
          { key: 'addedAt', header: 'Added on', render: (a) => formatDate(a.addedAt) },
          { key: 'assignedCount', header: 'Assigned students', render: (a) => a.assignedCount },
        ]}
        empty={
          <EmptyState
            icon="users"
            title={search ? 'No advisors match' : 'No advisors in the advising system yet'}
            description={search ? 'Try another name or email.' : 'Use "Add advisor" to add one by their GUC email.'}
          />
        }
      />
      {!loading && <Pagination page={1} total={data.total} pageSize={100} />}

      <AdvisorEmailModal mode={modal ?? 'add'} open={Boolean(modal)} onClose={() => setModal(null)} onDone={load} />
    </>
  );
}
