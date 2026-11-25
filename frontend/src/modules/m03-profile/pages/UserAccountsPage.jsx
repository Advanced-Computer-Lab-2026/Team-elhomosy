import { useEffect, useState } from 'react';
import api, { errorMessage } from '../../../api/client';
import { useAuth } from '../../../context/AuthContext';
import { useUrlFilters } from '../../../hooks';
import {
  PageHeader, SearchBar, FilterBar, DataTable, NameCell, Tag, StatusBadge, Pagination, EmptyState, Button, Alert,
} from '../../../components/ui';
import AccountStatusSwitch from '../components/AccountStatusSwitch';
import { ROLE_LABELS } from '../labels';

const FILTERS = [
  { id: 'role', label: 'Role', multiple: true, options: Object.entries(ROLE_LABELS).map(([value, label]) => ({ value, label })) },
  { id: 'status', label: 'Account status', options: [{ value: 'active', label: 'Active' }, { value: 'inactive', label: 'Deactivated' }] },
];
const FILTER_KEYS = FILTERS.map((f) => f.id);

/** Req 10: the administrator activates or deactivates any user account (students and staff). */
export default function UserAccountsPage() {
  const { user: me } = useAuth();
  const { search, setSearch, filters, setFilters, page, setPage, pageSize, queryString } = useUrlFilters(FILTER_KEYS);
  const [data, setData] = useState({ items: [], total: 0 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    api
      .get(`/profile/users?${queryString}`)
      .then(({ data }) => {
        if (!cancelled) {
          setData(data);
          setError('');
        }
      })
      .catch((err) => !cancelled && setError(errorMessage(err)))
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, [queryString]);

  // Update one row after its switch changed, without reloading the list.
  const setActive = (id, isActive) =>
    setData((d) => ({ ...d, items: d.items.map((u) => (u._id === id ? { ...u, isActive } : u)) }));

  const hasFilters = search || Object.keys(filters).length > 0;

  const columns = [
    { key: 'fullName', header: 'User', render: (u) => <NameCell name={u.fullName} sub={u.email} /> },
    { key: 'role', header: 'Role', render: (u) => <Tag>{ROLE_LABELS[u.role]}</Tag> },
    { key: 'studentId', header: 'Student ID', render: (u) => u.student?.studentId ?? '—' },
    {
      key: 'isActive',
      header: 'Account',
      render: (u) =>
        u._id === me?._id ? (
          <StatusBadge status="Active" />
        ) : (
          <AccountStatusSwitch
            userId={u._id}
            name={u.fullName}
            isActive={u.isActive !== false}
            label={u.isActive !== false ? 'Active' : 'Deactivated'}
            onChange={(isActive) => setActive(u._id, isActive)}
          />
        ),
    },
  ];

  return (
    <>
      <PageHeader title="User accounts" subtitle="Activate or deactivate any account. Deactivated users cannot log in; their history is kept." />
      {error && <Alert tone="danger">{error}</Alert>}

      {/* search and the Filters button on one row */}
      <div className="ot-searchrow">
        <SearchBar value={search} onSearch={setSearch} placeholder="Search name or ID" label="Search by full name, GUC email or student ID" />
        <FilterBar
          filters={FILTERS}
          values={filters}
          onChange={setFilters}
          resultLabel={loading ? 'Loading…' : `Showing ${data.items.length} of ${data.total}`}
        />
      </div>

      <DataTable
        caption="User accounts"
        loading={loading}
        rows={data.items}
        columns={columns}
        empty={
          <EmptyState
            title="No users match"
            description={hasFilters ? 'Try another search or clear a filter.' : 'Accounts will appear here.'}
            action={hasFilters ? <Button size="sm" onClick={() => { setSearch(''); setFilters({}); }}>Clear filters</Button> : null}
          />
        }
      />

      <Pagination page={page} total={data.total} pageSize={pageSize} onChange={setPage} />
    </>
  );
}
