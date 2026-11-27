import { useCallback, useEffect, useMemo, useState } from 'react';
import api, { errorMessage } from '../../../api/client';
import { useAuth } from '../../../context/AuthContext';
import { useUrlFilters } from '../../../hooks';
import { PageHeader, SearchBar, Spinner, Pagination, EmptyState, Button, Alert, useFitRows } from '../../../components/ui';
import AccountStatusSwitch from '../components/AccountStatusSwitch';
import { ROLE_LABELS } from '../labels';
import '../house.css';
import '../user-accounts.css';

/**
 * Req 10: the administrator activates or deactivates any user account (students and staff). Deactivating keeps all
 * of the user's academic, scheduling and audit history; the switch (AccountStatusSwitch) asks to confirm first.
 *  Tabs     All · Students · Advisors · Coordinators · Administrators, with counts that follow the current search and
 *           account status. A tab sets the same ?role= filter the API always took (one role at a time).
 *  Toolbar  the search (name, GUC email or student ID; it fills the free space), then "Status · Any · Active ·
 *           Deactivated" (?status=) on the right.
 *  Rows     name + email · role · the account switch with "Active" / "Deactivated". Deactivated rows are muted
 *           (grey text); your own row says "Active · you" (no switch: the API refuses to change your own account).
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
const STATUS_OPTIONS = [
  { value: null, label: 'Any' },
  { value: 'active', label: 'Active' },
  { value: 'inactive', label: 'Deactivated' },
];

/** How many accounts match a query (a limit=1 request; only its total is used). */
const countOf = (params) =>
  api
    .get(`/profile/users?${new URLSearchParams({ ...params, page: '1', limit: '1' })}`)
    .then(({ data }) => data.total)
    .catch(() => null);

export default function UserAccountsPage() {
  const { user: me } = useAuth();
  const { search, setSearch, filters, setFilters, page, setPage, queryString: urlQuery } = useUrlFilters(FILTER_KEYS);
  const [data, setData] = useState({ items: [], total: 0 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [tabCounts, setTabCounts] = useState({});
  const [countsKey, setCountsKey] = useState(0); // bumped after a switch, to refresh the tab counts

  // rows per page = the whole rows that fit in the space left on the screen (the server is asked for that many)
  const fit = useFitRows({ rowHeight: 64, reserve: 28, table: false, watch: loading, page, onPage: setPage });
  const queryString = useMemo(() => {
    const q = new URLSearchParams(urlQuery);
    q.set('limit', String(fit.size));
    return q.toString();
  }, [urlQuery, fit.size]);

  const role = filters.role?.length === 1 ? filters.role[0] : filters.role?.length ? 'many' : null; // old links may name several
  const status = filters.status?.length === 1 ? filters.status[0] : null;

  useEffect(() => {
    if (!fit.ready) return undefined; // the page size is not known before the first measure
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
  }, [queryString, fit.ready]);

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
    setData((d) => ({ ...d, items: d.items.map((u) => (u._id === id ? { ...u, isActive } : u)) }));
    setCountsKey((k) => k + 1);
  }, []);

  const hasFilters = search || Object.keys(filters).length > 0;
  const clearAll = () => {
    setSearch('');
    setFilters({});
  };

  return (
    <>
      <PageHeader title="User accounts" />
      {error && <Alert tone="danger">{error}</Alert>}

      <div className="m03-x m03-ua">
        <div className="m03-x-tabs" role="tablist" aria-label="Role">
          {ROLE_TABS.map((t) => {
            const on = (t.value ?? null) === (role === 'many' ? undefined : role);
            const count = tabCounts[t.value ?? 'all'];
            return (
              <button
                key={t.label}
                type="button"
                role="tab"
                aria-selected={on}
                className="m03-x-tabs__tab"
                onClick={() => setFilters({ ...filters, role: t.value ? [t.value] : [] })}
              >
                {t.label} {count != null && <span className="m03-x-tabs__count">({count})</span>}
              </button>
            );
          })}
        </div>

        <div className="m03-ua-toolbar">
          <SearchBar value={search} onSearch={setSearch} placeholder="Search by Name, Email, ID" label="Search by full name, GUC email or student ID" />
          <div className="m03-x-options" role="radiogroup" aria-label="Account status">
            <span className="m03-x-options__label">Status</span>
            {STATUS_OPTIONS.map((o, i) => (
              <span key={o.label} className="m03-ua-opt">
                {i > 0 && (
                  <span className="m03-x-options__sep" aria-hidden="true">
                    ·
                  </span>
                )}
                <button
                  type="button"
                  role="radio"
                  aria-checked={status === o.value}
                  className="m03-x-option"
                  onClick={() => setFilters({ ...filters, status: o.value ? [o.value] : [] })}
                >
                  {o.label}
                </button>
              </span>
            ))}
          </div>
        </div>

        <div className="m03-ua-table ot-fit" ref={fit.ref} role="table" aria-label="User accounts">
          <div className="m03-x-row m03-x-row--head m03-ua-row" role="row">
            <span role="columnheader">User</span>
            <span role="columnheader">Role</span>
            <span role="columnheader">Account</span>
          </div>

          {loading && data.items.length === 0 ? (
            <div className="m03-ua-state">
              <Spinner />
            </div>
          ) : data.items.length === 0 ? (
            <div className="m03-ua-state">
              <EmptyState
                title="No users match"
                description={hasFilters ? 'Try another search or clear a filter.' : 'Accounts will appear here.'}
                action={hasFilters ? <Button size="sm" onClick={clearAll}>Clear filters</Button> : null}
              />
            </div>
          ) : (
            <ul className={`m03-x-rows${loading ? ' is-loading' : ''}`}>
              {data.items.map((u) => {
                const active = u.isActive !== false;
                const isMe = u._id === me?._id;
                return (
                  <li key={u._id} className={`m03-x-row m03-ua-row${active ? '' : ' is-off'}`} role="row">
                    <span className="m03-ua-user" role="cell">
                      <span className="m03-ua-user__name">{u.fullName}</span>
                      <span className="m03-ua-user__email">{u.email}</span>
                    </span>
                    <span className="m03-ua-role" role="cell">
                      {ROLE_LABELS[u.role] ?? u.role}
                    </span>
                    <span className="m03-ua-account" role="cell">
                      {isMe ? (
                        <span className="m03-ua-me">
                          <span className="m03-x-status is-success">Active</span> · you
                        </span>
                      ) : (
                        <AccountStatusSwitch
                          userId={u._id}
                          name={u.fullName}
                          isActive={active}
                          label={active ? 'Active' : 'Deactivated'}
                          onChange={(isActive) => setActive(u._id, isActive)}
                        />
                      )}
                    </span>
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        <div className="ot-fit-foot">
          <Pagination inline page={page} total={data.total} pageSize={fit.size} onChange={setPage} label="User accounts pages" />
        </div>
      </div>
    </>
  );
}
