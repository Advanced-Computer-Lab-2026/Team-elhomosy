import { useMemo, useState } from 'react';
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { Badge, Button, DataTable, EmptyState, NameCell, PageHeader, PageState, Pagination, SearchBar, SkeletonTable, Tabs, useToast } from '../../../components/ui';
import { useApi, useUrlFilters } from '../../../hooks';
import { errorMessage } from '../../../api/client';
import { fetchAppointmentsOverview, remindAboutMeeting } from '../coordinatorApi';
import { cairoDay, dayLabel, dayMonthOf } from '../meetingFormat';
import '../coordinator-appointments.css';

const PAGE_SIZE = 10;
const TAB_IDS = ['all', 'not_met', 'booked', 'met'];

/**
 * The coordinator's Appointments page: every advising student of the current term and where their meeting with
 * their advisor stands. Same pattern as the Students page: SearchBar -> Tabs (with counts) -> DataTable -> Pagination,
 * all in the URL. A row opens the advising student's page; "Remind" (not for booked / met) notifies the student, or
 * their advisor when the student can't book. Once a day per student.
 */
export default function CoordinatorAppointmentsPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const toast = useToast();
  const [params] = useSearchParams();
  const { search, setSearch, setParam, clearAll, page, setPage, queryString: urlQuery } = useUrlFilters([], { pageSize: PAGE_SIZE });
  const tab = TAB_IDS.includes(params.get('tab')) ? params.get('tab') : 'all';
  const queryString = useMemo(() => {
    const q = new URLSearchParams(urlQuery);
    q.set('tab', tab);
    return q.toString();
  }, [urlQuery, tab]);

  const q = useApi((signal) => fetchAppointmentsOverview(queryString, signal), [queryString]);
  const [reminding, setReminding] = useState(null); // the student id being reminded

  const remind = async (row) => {
    setReminding(row._id);
    try {
      const result = await remindAboutMeeting(row._id);
      toast(result.reminded === 'advisor' ? `${result.to} reminded to add office hours` : `Reminder sent to ${result.to}`);
      q.retry();
    } catch (err) {
      toast(errorMessage(err), { tone: 'danger' });
    } finally {
      setReminding(null);
    }
  };

  const counts = q.data?.counts ?? {};
  const tabs = [
    { id: 'all', label: 'All', count: counts.all },
    { id: 'not_met', label: 'Not met yet', count: counts.not_met },
    { id: 'booked', label: 'Booked', count: counts.booked },
    { id: 'met', label: 'Met', count: counts.met },
  ];
  const hasFilters = Boolean(search) || tab !== 'all';

  const columns = [
    { key: 'student', header: 'Student', render: (r) => <NameCell name={r.student.fullName} sub={r.student.email} /> },
    { key: 'id', header: 'ID', render: (r) => <span className="ot-mono">{r.student.studentId}</span> },
    { key: 'advisor', header: 'Advisor', render: (r) => <AdvisorCell row={r} /> },
    { key: 'status', header: 'Status', render: (r) => <MeetingStatus row={r} /> },
    {
      key: 'remind',
      header: <span className="ot-sr-only">Remind</span>,
      align: 'right',
      render: (r) => <RemindCell row={r} busy={reminding === r._id} onRemind={remind} />,
    },
  ];

  return (
    <>
      <PageHeader title="Appointments" subtitle="Advising students and their meetings with their advisor this term." />

      <div className="ca-toolbar">
        <SearchBar value={search} onSearch={setSearch} placeholder="Search by ID, Name, Email" label="Search by student ID, full name or GUC email" />
      </div>
      <div className="ca-tabsrow">
        <Tabs label="Show students" tabs={tabs} value={tab} onChange={(id) => setParam({ tab: id === 'all' ? '' : id })} />
      </div>

      <PageState request={q} skeleton={<SkeletonTable header={false} toolbar={false} rows={PAGE_SIZE} />}>
        {(data) => (
          <>
            <div className="ca-table">
              <DataTable
                caption="Advising students and their meetings"
                rows={data.items}
                onRowClick={(r) => navigate(`/advising-students/${r._id}`, { state: { from: location.pathname + location.search } })}
                columns={columns}
                empty={
                  <EmptyState
                    title="No students match"
                    description={hasFilters ? 'Try another search or tab.' : data.term ? 'Advising students appear here.' : 'No current term is set yet.'}
                    action={
                      hasFilters ? (
                        <Button size="sm" onClick={() => { clearAll(); setParam({ tab: '' }); }}>
                          Clear filters
                        </Button>
                      ) : null
                    }
                  />
                }
              />
            </div>
            <div className="ca-foot">
              <Pagination inline page={page} total={data.total} pageSize={PAGE_SIZE} onChange={setPage} label="Appointments pages" />
            </div>
          </>
        )}
      </PageState>
    </>
  );
}

function AdvisorCell({ row }) {
  if (!row.advisor) {
    return (
      <div className="ca-advisor">
        <span className="ca-advisor__none">Not assigned</span>
        {row.status === 'cant_book' && <span className="ca-advisor__warn">No advisor</span>}
      </div>
    );
  }
  return (
    <div className="ca-advisor">
      <span className="ca-advisor__name">{row.advisor.fullName}</span>
      {row.status === 'cant_book' && <span className="ca-advisor__warn">{row.advisor.inAdvisingSystem ? 'Has no office hours' : 'Left the advising system'}</span>}
    </div>
  );
}

function MeetingStatus({ row }) {
  switch (row.status) {
    case 'met':
      return <Badge tone="success">{row.date ? `Met · ${dayMonthOf(cairoDay(row.date))}` : 'Met'}</Badge>;
    case 'booked':
      return <Badge tone="info">{row.date ? `Booked · ${dayLabel(cairoDay(row.date))}` : 'Booked'}</Badge>;
    case 'cant_book':
      return <Badge tone="danger">Can&apos;t book</Badge>;
    case 'cancelled_not_rebooked':
      return <Badge tone="neutral">Cancelled · not rebooked</Badge>;
    default:
      return <Badge tone="warning">No booking</Badge>;
  }
}

/** Remind, except for booked / met. After today's reminder: "Reminded today". The click never opens the row. */
function RemindCell({ row, busy, onRemind }) {
  if (row.status === 'met' || row.status === 'booked') return null;
  const stop = (e) => e.stopPropagation();
  let content;
  if (row.remindedToday) content = <span className="ca-muted">Reminded today</span>;
  else if (row.status === 'cant_book' && (!row.advisor || !row.advisor.inAdvisingSystem)) content = <span className="ca-muted">Assign an advisor first</span>;
  else {
    const who = row.status === 'cant_book' ? row.advisor.fullName : row.student.fullName;
    content = (
      <Button icon="bell" loading={busy} aria-label={`Remind ${who}`} onClick={() => onRemind(row)}>
        Remind
      </Button>
    );
  }
  return (
    <span className="ca-remind-cell" onClick={stop} onKeyDown={stop}>
      {content}
    </span>
  );
}
