import { DataTable, StatusBadge, EmptyState } from '../../../components/ui';

/** A name with a second line under it (no initials avatar). */
const Person = ({ name, sub }) => (
  <div className="ot-namecell__text">
    <span className="ot-namecell__name">{name}</span>
    {sub && <span className="ot-namecell__sub">{sub}</span>}
  </div>
);
import { ACTION_LABELS, ROLE_LABELS, formatDateTime } from '../activity';

/**
 * The schedule activity history table (req 123), shared by the global history page and a student's details page.
 * Each entry shows: date and time, student ID (and name), action, schedule version, the staff member's full name,
 * GUC email and role, and the reopening reason when there is one.
 *   showStudent: false on a single student's page (every row is the same student)
 */
export default function ActivityHistoryTable({ rows, loading, showStudent = true, empty }) {
  return (
    <DataTable
      caption="Schedule activity history"
      loading={loading}
      rows={rows}
      columns={[
        {
          key: 'createdAt',
          header: 'Date and time',
          render: (e) => <span className="m01-act-when">{formatDateTime(e.createdAt)}</span>,
        },
        ...(showStudent
          ? [{ key: 'student', header: 'Student', render: (e) => <Person name={e.student?.fullName ?? e.student?.studentId} sub={e.student?.studentId} /> }]
          : [{ key: 'studentId', header: 'Student ID', render: (e) => <span className="ot-mono">{e.student?.studentId}</span> }]),
        { key: 'action', header: 'Action', render: (e) => <StatusBadge status={ACTION_LABELS[e.action] ?? e.action} /> },
        { key: 'scheduleVersion', header: 'Version', align: 'center', render: (e) => <span className="ot-mono">v{e.scheduleVersion}</span> },
        { key: 'staff', header: 'Staff member', render: (e) => <Person name={e.staff.fullName} sub={e.staff.email} /> },
        { key: 'role', header: 'Role', render: (e) => ROLE_LABELS[e.staff.role] ?? e.staff.role },
        {
          key: 'reason',
          header: 'Reopening reason',
          render: (e) => (e.reason ? <span className="m01-act-reason">{e.reason}</span> : <span className="ot-muted">—</span>),
        },
      ]}
      empty={
        empty ?? (
          <EmptyState
            icon="clock"
            title="No activity yet"
            description="Entries are recorded automatically when a schedule is processed or reopened."
          />
        )
      }
    />
  );
}
