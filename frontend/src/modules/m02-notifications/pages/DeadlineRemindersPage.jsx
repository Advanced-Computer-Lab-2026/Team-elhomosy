import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Alert,
  Button,
  DataTable,
  EmptyState,
  FilterBar,
  NameCell,
  PageHeader,
  Pagination,
  SearchBar,
  Stat,
  StatusBadge,
  useToast,
} from '../../../components/ui';
import { useUrlFilters } from '../../../hooks';
import { errorMessage } from '../../../api/client';
import { useAuth } from '../../../context/AuthContext';
import { fetchDeadlineReminders, runDeadlineReminders } from '../api';

/**
 * MODULE 2: Advising deadline reminders (req 121). Advisors and the Coordinator.
 * Before the term's advising deadline, Advisors are reminded (in-app notification) about their advising students
 * whose schedule is still open, and the Coordinator gets the totals. The reminders go out automatically
 * 7, 3 and 1 days before the deadline; this page lists the open schedules and lets the Coordinator remind everyone now.
 */

const STATUS_LABEL = { not_started: 'Not Started', draft: 'Draft', ready_for_review: 'Ready for Student Review' };

const FILTERS = [
  {
    id: 'status',
    label: 'Schedule status',
    multiple: true,
    options: [
      { value: 'not_started', label: 'Not started' },
      { value: 'draft', label: 'Draft' },
      { value: 'ready_for_review', label: 'Ready for student review' },
    ],
  },
];

// Term dates are calendar days stored at midnight UTC: format them in UTC so they never move a day.
const day = (d) => (d ? new Date(d).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }) : '—');
const dateTime = (d) => (d ? new Date(d).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '—');
const left = (n) => (n <= 0 ? 'Deadline passed' : n === 1 ? 'Last day' : `${n} days left`);

export default function DeadlineRemindersPage() {
  const { user } = useAuth();
  const isCoordinator = user?.role === 'coordinator';
  const toast = useToast();
  const navigate = useNavigate();
  const { search, setSearch, filters, setFilters, page, setPage, pageSize, queryString } = useUrlFilters(['status']);

  const [data, setData] = useState({ items: [], total: 0, summary: null, term: null });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [running, setRunning] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      setData(await fetchDeadlineReminders(queryString));
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [queryString]);

  useEffect(() => {
    load();
  }, [load]);

  const remindNow = async () => {
    setRunning(true);
    try {
      const r = await runDeadlineReminders();
      toast(
        r.openSchedules
          ? `Reminder sent to ${r.advisors} advisor${r.advisors === 1 ? '' : 's'} about ${r.openSchedules} open schedule${r.openSchedules === 1 ? '' : 's'}`
          : 'Every advising schedule is processed: no reminders needed.'
      );
      load();
    } catch (err) {
      toast(errorMessage(err), { tone: 'danger' });
    } finally {
      setRunning(false);
    }
  };

  const { term, summary, lastReminder, nextReminder } = data;
  const hasFilters = Boolean(search) || Object.keys(filters).length > 0;
  const closed = term && term.daysLeft <= 0;

  return (
    <>
      <PageHeader
        title="Advising deadline reminders"
        subtitle={
          isCoordinator
            ? 'Advising schedules not processed yet. Advisors are reminded automatically 7, 3 and 1 days before the advising deadline.'
            : 'Your advising students whose schedule is not processed yet. You are reminded automatically 7, 3 and 1 days before the advising deadline.'
        }
        actions={
          isCoordinator && (
            <Button variant="primary" icon="send" loading={running} disabled={!term || closed} onClick={remindNow}>
              Remind advisors now
            </Button>
          )
        }
      />

      {term && summary && (
        <div className="ot-grid ot-grid--4">
          <Stat label="Advising deadline" value={day(term.advisingDeadline)} icon="calendar" hint={`${term.name} · ${left(term.daysLeft)}`} />
          <Stat label="Open schedules" value={summary.total} icon="clock" hint={`${summary.not_started} not started · ${summary.draft} draft · ${summary.ready_for_review} in review`} />
          <Stat
            label="Last reminder to you"
            value={lastReminder ? dateTime(lastReminder.at) : 'None yet'}
            icon="bell"
            hint={lastReminder ? (lastReminder.automatic ? `Automatic, ${left(lastReminder.daysLeft).toLowerCase()}` : 'Sent by the Coordinator') : undefined}
          />
          <Stat
            label="Next automatic reminder"
            value={nextReminder ? day(nextReminder.on) : '—'}
            icon="send"
            hint={nextReminder ? `${nextReminder.daysBefore} day${nextReminder.daysBefore === 1 ? '' : 's'} before the deadline` : closed ? 'The deadline has passed' : 'No more reminders this term'}
          />
        </div>
      )}

      {!loading && !term && !error && (
        <Alert tone="info" title="No current term">
          Reminders start once a current term with an advising deadline is set.
        </Alert>
      )}

      <div style={{ display: 'flex' }}>
        <SearchBar value={search} onSearch={setSearch} placeholder="Search by student ID, full name or GUC email" />
      </div>
      <FilterBar filters={FILTERS} values={filters} onChange={setFilters} resultLabel={loading ? 'Loading…' : `Showing ${data.items.length} of ${data.total}`} />

      {error && (
        <Alert tone="danger" title="Could not load the open schedules">
          {error}
        </Alert>
      )}

      <DataTable
        caption="Advising schedules still open"
        loading={loading}
        rows={data.items}
        onRowClick={(r) => (r.scheduleId ? navigate(`/advising-schedules/${r.scheduleId}`) : navigate(`/advising-students/${r._id}/draft-schedule`))}
        columns={[
          { key: 'student', header: 'Student', render: (s) => <NameCell name={s.fullName} sub={s.email} /> },
          { key: 'id', header: 'Student ID', render: (s) => <span className="ot-mono">{s.studentId}</span> },
          ...(isCoordinator ? [{ key: 'advisor', header: 'Advisor', render: (s) => s.advisor?.fullName ?? <span className="ot-muted">No advisor</span> }] : []),
          { key: 'status', header: 'Schedule', render: (s) => <StatusBadge status={STATUS_LABEL[s.status]} /> },
        ]}
        empty={
          <EmptyState
            icon="checkCircle"
            title={hasFilters ? 'No schedules match' : 'Every schedule is processed'}
            description={hasFilters ? 'Try another search or clear a filter.' : 'Nothing is waiting before the advising deadline.'}
            action={
              hasFilters ? (
                <Button
                  size="sm"
                  onClick={() => {
                    setSearch('');
                    setFilters({});
                  }}
                >
                  Clear filters
                </Button>
              ) : null
            }
          />
        }
      />
      <Pagination page={page} total={data.total} pageSize={pageSize} onChange={setPage} />
    </>
  );
}
