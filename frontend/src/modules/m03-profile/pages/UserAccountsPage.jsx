import { useCallback, useEffect, useMemo, useState } from 'react';
import api from '../../../api/client';
import { useAuth } from '../../../context/AuthContext';
import { parallel, useApi, useUrlFilters } from '../../../hooks';
import { PageHeader, SearchBar, FilterBar, Tabs, DataTable, Pagination, EmptyState, Button, PageState, SkeletonTable, useFitRows } from '../../../components/ui';
import StudentNameCell from '../../m04-students/components/StudentNameCell';
import AccountStatusSwitch from '../components/AccountStatusSwitch';
import { ROLE_LABELS } from '../labels';
import '../../m04-students/students.css'; // the Students page's toolbar, tabs row and table styles (.m04-*)
import '../user-accounts.css';

/**
 * Req 10: the administrator activates or deactivates any user account (students and staff). Deactivating keeps all
 * of the user's academic, scheduling and audit history; the switch (AccountStatusSwitch) asks to confirm first.
 *  Tabs     All · Students · Advisors · Coordinators · Administrators, with counts that follow the current search and
 *           account status. A tab sets the same ?role= filter the API always took (one role at a time).
 *  Toolbar  the search (name, GUC email or student ID), then the Status filter chip (?status=): the same shared
 *           SearchBar + FilterBar row as the Students page.
 *  Rows     the shared DataTable like Students: USER (avatar, name, GUC email) · ROLE · ACCOUNT (the switch with "Active" /
 *           "Deactivated"). Deactivated rows are muted; your own row says "Active · you" (no switch: the API refuses to
 *           change your own account).
 * Search, filters and page live in the URL (useUrlFilters). The counts come from limit=1 requests (the API has no
 * count endpoint) and the tab counts are refreshed after every successful switch.
 */

const FILTER_KEYS = ['role', 'status'];
const ROLE_TABS = [
  { value: null, label: 'All' },
  { value: 'student', label: 'Students' },
  { value: 'advisor', label: 'Advisors' },
  { value: 'coordinator', label: 'Coordinators' },
  { value: 'admin', label: 'Administrators' },
];
const STATUS_FILTER = {
  id: 'status',
  label: 'Status',
  multiple: false,
  options: [
    { value: 'active', label: 'Active' },
    { value: 'inactive', label: 'Deactivated' },
  ],
};

/** How many accounts match a query (a limit=1 request; only its total is used). */
const countOf = (params) =>
  api
    .get(`/profile/users?${new URLSearchParams({ ...params, page: '1', limit: '1' })}`)
    .then(({ data }) => data.total)
    .catch(() => null);

export default function UserAccountsPage() {
  const { user: me } = useAuth();
  const { search, setSearch, filters, setFilters, page, setPage, queryString: urlQuery } = useUrlFilters(FILTER_KEYS);
  const [tabCounts, setTabCounts] = useState({});
  const [countsKey, setCountsKey] = useState(0); // bumped after a switch, to refresh the tab counts
  const [switched, setSwitched] = useState({}); // user id -> isActive, for the accounts switched on this page (no list reload)

  // rows per page = the whole rows that fit in the space left on the screen (the server is asked for that many)
  const [shown, setShown] = useState(false);
  const fit = useFitRows({ rowHeight: 64, watch: shown, page, onPage: setPage });
  const queryString = useMemo(() => {
    const q = new URLSearchParams(urlQuery);
    q.set('limit', String(fit.size));
    return q.toString();
  }, [urlQuery, fit.size]);

  const role = filters.role?.length === 1 ? filters.role[0] : filters.role?.length ? 'many' : null; // old links may name several
  const status = filters.status?.length === 1 ? filters.status[0] : null;

  // the list: one request (the page size is not known before the first measure, so it waits for it); a change of search, tab,
  // status or page keeps the table on screen, dimmed, until the new rows are here
  const q = useApi((signal) => parallel({ list: () => api.get(`/profile/users?${queryString}`, { signal }).then(({ data }) => data) }), [queryString], { enabled: fit.ready });
  useEffect(() => setShown(q.ready), [q.ready]);
  useEffect(() => setSwitched({}), [q.data]);
  const data = q.data?.list ?? { items: [], total: 0 };

  // Tab counts: the current search and status, one request per role (and one for All)
  useEffect(() => {
    let cancelled = false;
    const base = { ...(search ? { search } : {}), ...(status ? { status } : {}) };
    Promise.all(ROLE_TABS.map((t) => countOf(t.value ? { ...base, role: t.value } : base))).then((counts) => {
      if (!cancelled) setTabCounts(Object.fromEntries(ROLE_TABS.map((t, i) => [t.value ?? 'all', counts[i]])));
    });
    return () => {
      cancelled = true;
    };
  }, [search, status, countsKey]);

  // Update one row after its switch changed (no list reload), then refresh the counts
  const setActive = useCallback((id, isActive) => {
    setSwitched((s) => ({ ...s, [id]: isActive }));
    setCountsKey((k) => k + 1);
  }, []);

  const hasFilters = Boolean(search) || Object.keys(filters).length > 0;
  const clearAll = () => {
    setSearch('');
    setFilters({});
  };

  const tabs = ROLE_TABS.map((t) => ({ id: t.value ?? 'all', label: t.label, count: tabCounts[t.value ?? 'all'] ?? undefined }));
  const tab = role === 'many' ? undefined : role ?? 'all';
  const onTab = (id) => setFilters({ ...filters, role: id === 'all' ? [] : [id] });

  const columns = [
    {
      key: 'user',
      header: 'User',
      render: (u) => <StudentNameCell name={u.fullName} email={u.email} active={(switched[u._id] ?? u.isActive) !== false} />,
    },
    { key: 'role', header: 'Role', render: (u) => ROLE_LABELS[u.role] ?? u.role },
    {
      key: 'account',
      header: 'Account',
      render: (u) => {
        const active = (switched[u._id] ?? u.isActive) !== false;
        return u._id === me?._id ? (
          <span className="m03-ua-me">
            <span className="m03-ua-on">Active</span> · you
          </span>
        ) : (
          <span className={`m03-ua-account${active ? '' : ' is-off'}`}>
            <AccountStatusSwitch userId={u._id} name={u.fullName} isActive={active} label={active ? 'Active' : 'Deactivated'} onChange={(isActive) => setActive(u._id, isActive)} />
          </span>
        );
      },
    },
  ];

  return (
    <>
      <PageHeader title="User Accounts" subtitle="Every GUC account, its role and whether it is active." />

      <div className="m04-toolbar">
        <SearchBar value={search} onSearch={setSearch} placeholder="Search by Name, Email, ID" label="Search by full name, GUC email or student ID" />
        <FilterBar filters={[STATUS_FILTER]} values={{ status: filters.status ?? [] }} onChange={(next) => setFilters({ ...filters, status: next.status ?? [] })} />
      </div>

      <div className="m04-tabsrow">
        <Tabs label="Role" tabs={tabs} value={tab} onChange={onTab} />
      </div>

      <div className="m04-students-table m03-ua-table ot-fit" ref={fit.ref}>
        <PageState request={q} skeleton={<SkeletonTable header={false} toolbar={false} rows={fit.size} rowHeight={64} columns={[40, 20, 20]} />} errorTitle="Could not load the accounts">
          {() => (
            <DataTable
              caption="User accounts"
              rows={data.items}
              rowClassName={(u) => ((switched[u._id] ?? u.isActive) === false ? 'm04-row--off' : '')}
              columns={columns}
              empty={
                <EmptyState
                  title="No users match"
                  description={hasFilters ? 'Try another search, tab or filter.' : 'Accounts will appear here.'}
                  action={
                    hasFilters ? (
                      <Button size="sm" onClick={clearAll}>
                        Clear filters
                      </Button>
                    ) : null
                  }
                />
              }
            />
          )}
        </PageState>
      </div>

      <div className="ot-fit-foot">{q.ready && <Pagination inline page={page} total={data.total} pageSize={fit.size} onChange={setPage} label="User accounts pages" />}</div>
    </>
  );
}
