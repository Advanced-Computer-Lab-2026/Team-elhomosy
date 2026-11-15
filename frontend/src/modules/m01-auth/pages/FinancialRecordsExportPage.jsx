import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  PageHeader,
  SearchBar,
  FilterBar,
  TextField,
  DataTable,
  NameCell,
  Pagination,
  StatusBadge,
  Badge,
  Card,
  CardHeader,
  EmptyState,
  Button,
  Alert,
} from '../../../components/ui';
import { useUrlFilters } from '../../../hooks';
import { errorMessage } from '../../../api/client';
import { fetchFinancialExportPreview, downloadFinancialRecords } from '../api';
import ExportButton from '../components/ExportButton';
import { FINANCIAL_STATUS_LABELS, SETTLEMENT_LABELS, formatDateTime, money } from '../activity';
import '../activity.css';

const FILTER_KEYS = ['settlementOption', 'status', 'date'];
const FILTERS = [
  {
    id: 'settlementOption',
    label: 'Settlement',
    multiple: true,
    options: Object.entries(SETTLEMENT_LABELS).map(([value, label]) => ({ value, label })),
  },
  {
    id: 'status',
    label: 'Status',
    multiple: true,
    options: Object.entries(FINANCIAL_STATUS_LABELS).map(([value, label]) => ({ value, label })),
  },
];

/**
 * MODULE 1 (Sprint 2, req 127): export filtered extra-hours financial records (Coordinator, Administrator).
 * Same search and filters as the Financial Records page (Module 4, reqs 98-100). The table previews exactly which
 * records the CSV file will hold; the file holds every matching record, not only the current page.
 */
export default function FinancialRecordsExportPage() {
  const { search, setSearch, filters, setFilters, page, setPage, pageSize, queryString } = useUrlFilters(FILTER_KEYS);
  const [data, setData] = useState({ items: [], total: 0, totalAmount: 0 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError('');
    fetchFinancialExportPreview(queryString)
      .then((res) => !cancelled && setData(res))
      .catch((err) => !cancelled && setError(errorMessage(err)))
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, [queryString]);

  const date = filters.date?.[0] ?? '';
  const chipValues = { settlementOption: filters.settlementOption, status: filters.status };
  const setChips = (next) => setFilters({ ...next, date: date ? [date] : [] });
  const setDate = (value) => setFilters({ ...filters, date: value ? [value] : [] });
  const hasFilters = Boolean(search) || Object.keys(filters).length > 0;
  const clearAll = () => {
    setSearch('');
    setFilters({});
  };

  return (
    <>
      <PageHeader
        title="Export financial records"
        subtitle="Choose the extra-hours financial records to export, then download them as a CSV file (opens in Excel)."
        breadcrumbs={[{ label: 'Financial Records', to: '/financial-records' }, { label: 'Export' }]}
        actions={<ExportButton onExport={() => downloadFinancialRecords(queryString)} disabled={loading || data.total === 0} />}
      />

      <div style={{ display: 'flex' }}>
        <SearchBar value={search} onSearch={setSearch} placeholder="Search by student ID, request ID, transaction or deferred-charge reference" />
      </div>
      <div className="m01-pw-filters">
        <FilterBar filters={FILTERS} values={chipValues} onChange={setChips} />
        <div className="m01-fx-date">
          <TextField type="date" label="Date" value={date} onChange={(e) => setDate(e.target.value)} />
        </div>
        <span className="m01-pw-meta m01-pw-right" aria-live="polite">
          {loading ? 'Loading…' : `${data.total} record${data.total === 1 ? '' : 's'} · ${money(data.totalAmount)} in total`}
        </span>
      </div>

      {error && <Alert tone="danger">{error}</Alert>}

      <Card>
        <CardHeader
          title="Records in the export"
          icon="file"
          action={
            <Button size="sm" variant="ghost" as={Link} to="/financial-records">
              Financial Records
            </Button>
          }
        />
        <DataTable
          caption="Financial records that will be exported"
          loading={loading}
          rows={data.items}
          columns={[
            { key: 'createdAt', header: 'Date', render: (r) => <span className="m01-act-when">{formatDateTime(r.createdAt)}</span> },
            { key: 'reference', header: 'Reference', render: (r) => <span className="ot-mono">{r.reference}</span> },
            {
              key: 'student',
              header: 'Student',
              render: (r) => (r.student ? <NameCell name={r.student.fullName} sub={r.student.student?.studentId} /> : '—'),
            },
            { key: 'request', header: 'Request', render: (r) => r.request?.reference ?? '—' },
            { key: 'amount', header: 'Amount', align: 'right', render: (r) => money(r.amount) },
            {
              key: 'settlementOption',
              header: 'Settlement',
              render: (r) => <Badge tone="neutral">{SETTLEMENT_LABELS[r.settlementOption] ?? r.settlementOption}</Badge>,
            },
            { key: 'status', header: 'Status', render: (r) => <StatusBadge status={FINANCIAL_STATUS_LABELS[r.status] ?? r.status} /> },
          ]}
          empty={
            hasFilters ? (
              <EmptyState
                icon="search"
                title="No records match"
                description="Try another search or clear a filter."
                action={
                  <Button size="sm" onClick={clearAll}>
                    Clear filters
                  </Button>
                }
              />
            ) : (
              <EmptyState icon="wallet" title="No financial records yet" description="Extra-hours payments and deferred charges appear here." />
            )
          }
        />
        <Pagination page={page} total={data.total} pageSize={pageSize} onChange={setPage} />
      </Card>
    </>
  );
}
