import { Link } from 'react-router-dom';
import { PageHeader, Card, CardHeader, Badge, Button, Spinner, Alert, EmptyState, StatusBadge } from '../../components/ui';
import api from '../../api/client';
import useLoad from './useLoad';

/* ------------------------------------------------------------------ helpers */

const DAY = 24 * 60 * 60 * 1000;

export const formatDate = (value) =>
  value ? new Date(value).toLocaleDateString('en-GB', { timeZone: 'Africa/Cairo', day: 'numeric', month: 'short', year: 'numeric' }) : '—';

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

/**
 * Greeting with today's date on the line under it ("MONDAY · 23 NOVEMBER", main text colour, small caps), no role
 * label (the sidebar already shows it). The bell stays where DashboardHeader puts it. Used by the Admin Home.
 */
export function DashboardGreeting({ user, actions }) {
  const unread = useLoad(() => api.get('/notifications/unread-count').then((r) => r.data.unreadCount), []);
  const now = new Date();
  const weekday = now.toLocaleDateString('en-GB', { weekday: 'long' });
  const dayMonth = now.toLocaleDateString('en-GB', { day: 'numeric', month: 'long' });
  return (
    <PageHeader
      title={`${greeting()}, ${user?.fullName ?? ''}`}
      subtitle={<span className="dash-greet__date">{`${weekday} · ${dayMonth}`}</span>}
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

/* ------------------------------------------------------------------ advising deadline reminder (req 121) */

const OPEN_LABEL = { not_started: 'Not Started', draft: 'Draft', ready_for_review: 'Ready for Student Review' };
const dateTime = (d) => (d ? new Date(d).toLocaleString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' , timeZone: 'Africa/Cairo' }) : '');

/**
 * Req 121 on the Advisor and Coordinator dashboards: the advising schedules still open before the deadline (an
 * Advisor sees their own students, the Coordinator everyone), when the last automatic reminder reached you and when
 * the next one goes out. The reminders themselves arrive as notifications (services/deadlineReminders.js).
 */
export function DeadlineReminderCard({ showAdvisor = false }) {
  const { data, loading, error } = useLoad(() => api.get('/notifications/deadline-reminders', { params: { limit: 5 } }).then((r) => r.data), []);
  const s = data?.summary;
  const term = data?.term;
  const parts = s
    ? [s.not_started && `${s.not_started} not started`, s.draft && `${s.draft} draft`, s.ready_for_review && `${s.ready_for_review} ready for review`].filter(Boolean)
    : [];
  return (
    <Card>
      <CardHeader
        title="Advising deadline reminder"
        icon="bell"
        action={
          s?.total ? (
            <Button size="sm" variant="ghost" as={Link} to="/advising-schedules" iconRight="arrowRight">
              Advising schedules
            </Button>
          ) : null
        }
      />
      <CardState loading={loading} error={error}>
        {!term ? (
          <EmptyState icon="calendar" title="No current term" description="Reminders start once a current term has an advising deadline." />
        ) : !s?.total ? (
          <EmptyState icon="checkCircle" title="Every advising schedule is processed" description={`Nothing is open before the ${formatDate(term.advisingDeadline)} deadline.`} />
        ) : (
          <div className="ot-col" style={{ gap: 'var(--space-3)' }}>
            <Alert tone={term.daysLeft <= 7 ? 'warning' : 'info'} title={`${s.total} ${s.total === 1 ? 'schedule is' : 'schedules are'} still open`}>
              {parts.join(' · ')}. The advising deadline is {formatDate(term.advisingDeadline)}
              {term.daysLeft > 0 ? ` (${term.daysLeft === 1 ? 'today' : `${term.daysLeft} days left`})` : ' (passed)'}.
            </Alert>
            <div className="dash-list">
              {data.items.map((r) => (
                <div key={r._id} className="ot-listitem">
                  <span className="ot-listitem__body">
                    <span className="ot-listitem__title">{r.fullName}</span>
                    <span className="ot-listitem__sub">
                      {r.studentId}
                      {showAdvisor ? ` · ${r.advisor?.fullName ?? 'No advisor'}` : ''}
                    </span>
                  </span>
                  <StatusBadge status={OPEN_LABEL[r.status] ?? r.status} />
                </div>
              ))}
              {data.total > data.items.length && <span className="ot-muted" style={{ fontSize: 13 }}>…and {data.total - data.items.length} more</span>}
            </div>
            <div className="dash-date">
              <div className="dash-date__label">Last reminder to you</div>
              <div className="dash-date__value">{data.lastReminder ? dateTime(data.lastReminder.at) : 'None yet'}</div>
            </div>
            {data.nextReminder && (
              <div className="dash-date">
                <div className="dash-date__label">Next automatic reminder</div>
                <div className="dash-date__value">
                  {formatDate(data.nextReminder.on)} · {data.nextReminder.daysBefore} days before the deadline
                </div>
              </div>
            )}
          </div>
        )}
      </CardState>
    </Card>
  );
}
