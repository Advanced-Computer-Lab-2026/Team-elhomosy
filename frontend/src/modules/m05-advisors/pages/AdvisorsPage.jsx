import { useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  PageHeader,
  Button,
  Tabs,
  Pagination,
  SegmentedControl,
  SearchBar,
  DataTable,
  NameCell,
  RowActions,
  ConfirmDialog,
  EmptyState,
  Alert,
  Badge,
  useToast,
} from '../../../components/ui';
import { errorMessage } from '../../../api/client';
import { fetchAdvisors, removeAdvisor } from '../api';
import { formatDate } from '../utils';
import AdvisorEmailModal from '../components/AdvisorEmailModal';
import AssignmentsPanel from '../components/AssignmentsPanel';

/**
 * MODULE 5, Coordinator: manage advisors.
 *  - Advisors tab: who is in the advising system; add (req 11) / remove (req 12) by GUC email, or from a row.
 *  - Student assignments tab: assign / reassign an advisor to advising students (req 14).
 * The tab is kept in the URL (?tab=assignments) so refresh and links work.
 */
export default function AdvisorsPage() {
  const [params, setParams] = useSearchParams();
  const tab = params.get('tab') === 'assignments' ? 'assignments' : 'advisors';
  const setTab = (id) =>
    setParams(
      (prev) => {
        const next = new URLSearchParams();
        if (id === 'assignments') next.set('tab', 'assignments');
        return prev.get('tab') === id ? prev : next;
      },
      { replace: true }
    );

  const [modal, setModal] = useState(null); // { mode: 'add'|'remove', email? }
  const [reloadKey, setReloadKey] = useState(0);
  const reload = () => setReloadKey((k) => k + 1);

  return (
    <>
      <PageHeader
        title="Advisors"
        req="11 · 12 · 14"
        subtitle="Add or remove advisors from the advising system and assign them to advising students."
        actions={
          <>
            <Button icon="trash" onClick={() => setModal({ mode: 'remove' })}>
              Remove advisor
            </Button>
            <Button variant="primary" icon="userPlus" onClick={() => setModal({ mode: 'add' })}>
              Add advisor
            </Button>
          </>
        }
      />

      <Tabs
        label="Advisor management"
        value={tab}
        onChange={setTab}
        tabs={[
          { id: 'advisors', label: 'Advisors', icon: 'users' },
          { id: 'assignments', label: 'Student assignments', icon: 'swap' },
        ]}
      />

      {tab === 'advisors' ? (
        <AdvisorsPanel reloadKey={reloadKey} onAdd={(email) => setModal({ mode: 'add', email })} onChanged={reload} />
      ) : (
        <AssignmentsPanel reloadKey={reloadKey} />
      )}

      <AdvisorEmailModal
        mode={modal?.mode ?? 'add'}
        open={Boolean(modal)}
        initialEmail={modal?.email ?? ''}
        onClose={() => setModal(null)}
        onDone={reload}
      />
    </>
  );
}

/** The advisors table: in the system (with remove) or not in the system (with add). */
function AdvisorsPanel({ reloadKey, onAdd, onChanged }) {
  const toast = useToast();
  const [scope, setScope] = useState('in');
  const [search, setSearch] = useState('');
  const [data, setData] = useState({ items: [], total: 0 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [toRemove, setToRemove] = useState(null);
  const [removing, setRemoving] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      setData(await fetchAdvisors({ inSystem: scope === 'in' ? 'true' : 'false', search, limit: 100 }));
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [scope, search]);

  useEffect(() => {
    load();
  }, [load, reloadKey]);

  const confirmRemove = async () => {
    setRemoving(true);
    try {
      const { unassignedStudents } = await removeAdvisor(toRemove.email);
      toast(
        `${toRemove.fullName} removed from the advising system. Email sent.` +
          (unassignedStudents ? ` ${unassignedStudents} student${unassignedStudents > 1 ? 's are' : ' is'} now unassigned.` : '')
      );
      setToRemove(null);
      onChanged();
    } catch (err) {
      toast(errorMessage(err), { tone: 'danger' });
    } finally {
      setRemoving(false);
    }
  };

  const inSystem = scope === 'in';
  const columns = [
    { key: 'name', header: 'Advisor', render: (a) => <NameCell name={a.fullName} sub={a.email} /> },
    inSystem
      ? { key: 'addedAt', header: 'Added on', render: (a) => formatDate(a.addedAt) }
      : { key: 'removedAt', header: 'Status', render: (a) => (a.removedAt ? `Removed ${formatDate(a.removedAt)}` : <Badge tone="neutral">Never added</Badge>) },
    { key: 'assignedCount', header: 'Assigned students', align: 'right', render: (a) => a.assignedCount },
    {
      key: 'actions',
      header: '',
      align: 'right',
      render: (a) =>
        inSystem ? (
          <RowActions onDelete={() => setToRemove(a)} deleteLabel={`Remove ${a.fullName}`} />
        ) : (
          <Button size="sm" icon="plus" onClick={() => onAdd(a.email)}>
            Add
          </Button>
        ),
    },
  ];

  return (
    <>
      <div className="ot-row">
        <SegmentedControl
          label="Which advisors"
          value={scope}
          onChange={setScope}
          options={[
            { value: 'in', label: 'In the advising system' },
            { value: 'out', label: 'Not in the system' },
          ]}
        />
        <SearchBar value={search} onSearch={setSearch} placeholder="Search advisors by name or GUC email" shortcut={false} />
      </div>
      {error && <Alert tone="danger">{error}</Alert>}
      <DataTable
        caption="Advisors"
        loading={loading}
        rows={data.items}
        columns={columns}
        empty={
          <EmptyState
            icon="users"
            title={search ? 'No advisors match' : inSystem ? 'No advisors in the advising system' : 'Every advisor is in the advising system'}
            description={search ? 'Try another name or email.' : undefined}
          />
        }
      />
      {!loading && <Pagination page={1} total={data.total} pageSize={100} />}

      <ConfirmDialog
        open={Boolean(toRemove)}
        onClose={() => setToRemove(null)}
        onConfirm={confirmRemove}
        loading={removing}
        title={`Remove ${toRemove?.fullName ?? 'advisor'}?`}
        confirmLabel="Remove advisor"
      >
        {toRemove?.assignedCount
          ? `${toRemove.assignedCount} assigned student${toRemove.assignedCount > 1 ? 's' : ''} will become unassigned and need a new advisor. `
          : 'This advisor has no assigned students. '}
        Their account and previous actions in the schedule activity history are kept, and they receive an email.
      </ConfirmDialog>
    </>
  );
}
