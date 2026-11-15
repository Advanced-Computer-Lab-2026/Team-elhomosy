import { PageHeader, Card, CardHeader, Badge, Spinner, Alert, EmptyState } from '../../components/ui';
import api from '../../api/client';
import useLoad from './useLoad';

/* ------------------------------------------------------------------ helpers */

const DAY = 24 * 60 * 60 * 1000;

export const formatDate = (value) =>
  value ? new Date(value).toLocaleDateString('en-GB', { timeZone: 'UTC', day: 'numeric', month: 'short', year: 'numeric' }) : '—';

/** Same rule as the backend (services/termDeadlines.js): a deadline stays open for its whole day. */
export function daysLeft(deadline, now = new Date()) {
  if (!deadline) return null;
  return Math.ceil((new Date(deadline).getTime() + DAY - now.getTime()) / DAY);
}

const greeting = () => {
  const h = new Date().getHours();
  if (h < 12) return 'Good morning';
  if (h < 18) return 'Good afternoon';
  return 'Good evening';
};

/** Loading / error states shared by every card. Returns null when the card can render its data. */
export function CardState({ loading, error, children }) {
  if (loading) return <Spinner />;
  if (error) return <Alert tone="danger">{error}</Alert>;
  return children ?? null;
}

/* ------------------------------------------------------------------ header */

/** Greeting + today's date and role. The bell gets a dot when there are unread notifications. */
export function DashboardHeader({ user, roleLabel, actions }) {
  const unread = useLoad(() => api.get('/notifications/unread-count').then((r) => r.data.unreadCount), []);
  const today = new Date().toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' });
  return (
    <PageHeader
      title={`${greeting()}, ${user?.fullName ?? ''}`}
      subtitle={`${today} · ${roleLabel}`}
      unread={unread.data ?? 0}
      actions={actions}
    />
  );
}

/* ------------------------------------------------------------------ current term */

const DEADLINES = {
  advising: { field: 'advisingDeadline', open: 'advisingOpen', label: 'Advising deadline', hint: 'Preferences and advising requests' },
  swap: { field: 'swapDeadline', open: 'swapOpen', label: 'Swap deadline', hint: 'Whole-schedule group swaps' },
};

function DeadlineRow({ label, hint, date, open }) {
  const left = daysLeft(date);
  return (
    <div className="dash-date">
      <div>
        <div className="dash-date__label">{label}</div>
        <div className="dash-date__value">
          {formatDate(date)} · {hint}
        </div>
      </div>
      {open ? (
        <Badge tone={left <= 7 ? 'warning' : 'success'}>{left <= 1 ? 'Closes today' : `${left} days left`}</Badge>
      ) : (
        <Badge tone="neutral">Closed</Badge>
      )}
    </div>
  );
}

function DateRow({ label, value }) {
  return (
    <div className="dash-date">
      <div className="dash-date__label">{label}</div>
      <div className="dash-date__value">{value}</div>
    </div>
  );
}

/**
 * The current term and the deadlines that matter to this role.
 * show: any of 'advising', 'swap', 'teaching'.
 */
export function TermCard({ show = ['advising'] }) {
  const { data, loading, error } = useLoad(() => api.get('/catalogue/terms/current').then((r) => r.data), []);
  const term = data?.term;
  return (
    <Card>
      <CardHeader title={term ? `${term.season} ${term.academicYear}` : 'Current term'} icon="calendar" />
      <CardState loading={loading} error={error}>
        {term ? (
          <div>
            {show.includes('teaching') && (
              <DateRow label="Teaching period" value={`${formatDate(term.teachingStart)} – ${formatDate(term.teachingEnd)}`} />
            )}
            {show
              .filter((k) => DEADLINES[k])
              .map((k) => (
                <DeadlineRow
                  key={k}
                  label={DEADLINES[k].label}
                  hint={DEADLINES[k].hint}
                  date={data[DEADLINES[k].field]}
                  open={data[DEADLINES[k].open]}
                />
              ))}
          </div>
        ) : (
          <EmptyState icon="calendar" title="No current term" description="An administrator needs to set the current term." />
        )}
      </CardState>
    </Card>
  );
}
