import { useCallback, useEffect, useState } from 'react';
import { Alert, Button, Icon, PageHeader, Pagination, Spinner, useToast } from '../../../components/ui';
import { useUrlFilters } from '../../../hooks';
import { errorMessage } from '../../../api/client';
import { fetchNotifications, markAllNotificationsRead, markNotificationRead } from '../api';
import NotificationModal from '../components/NotificationModal';
import { NOTIFICATION_TYPES } from '../../../constants/enums';
import '../notifications.css';

/**
 * MODULE 2: My in-app notifications (req 5). Every role has this page.
 * House style (as Graduation plan and My extra hours): one white sheet, text tabs All / Unread with counts,
 * hairline rows, newest first. Unread rows are clearly marked (soft teal row, teal bar,
 * bold title). Req 5's "mark as read": opening a notification shows it in a pop-up and marks it read (it never
 * navigates away by itself); "Mark all as read" clears everything.
 */
const VIEWS = [
  { value: 'all', label: 'All' },
  { value: 'unread', label: 'Unread' },
];

// Notification.type -> icon. Unknown types get the bell.
const T = NOTIFICATION_TYPES;
const TYPE_ICONS = {
  [T.PASSWORD_CHANGED]: 'key',
  [T.ADVISOR_ASSIGNED]: 'userPlus',
  [T.SLOT_CHANGE_SUBMITTED]: 'swap',
  [T.SLOT_CHANGE_WITHDRAWN]: 'swap',
  [T.SLOT_CHANGE_DECIDED]: 'swap',
  [T.SWAP_REQUEST_OPEN]: 'swap',
  [T.SWAP_COMPLETED]: 'swap',
  [T.SCHEDULE_READY]: 'calendar',
  [T.SCHEDULE_READY_FOR_REVIEW]: 'calendar',
  [T.SCHEDULE_PROCESSED]: 'calendar',
  [T.SCHEDULE_REOPENED]: 'calendar',
  [T.EXTRA_HOURS_DECIDED]: 'clock',
  [T.EXTRA_HOURS_COURSE_REMOVED]: 'clock',
  [T.EXTRA_HOURS_REQUESTED]: 'clock',
  [T.PAYMENT_COMPLETED]: 'wallet',
  [T.DEFERRED_CHARGE_ADDED]: 'wallet',
  [T.REFUND_ISSUED]: 'wallet',
  [T.FINANCIAL_REVERSAL_REQUESTED]: 'wallet',
  [T.GRADUATION_PLAN_SUBMITTED]: 'grad',
  [T.GRADUATION_PLAN_DECIDED]: 'grad',
  [T.EXIT_EXAM_REQUESTED]: 'file',
  [T.EXIT_EXAM_DECIDED]: 'file',
  [T.MANDATORY_REMOVAL_REQUESTED]: 'book',
  [T.MANDATORY_REMOVAL_DECIDED]: 'book',
  [T.PROBATION_WARNING]: 'alert',
  [T.ADVISING_DEADLINE_REMINDER]: 'clock',
};

const relative = new Intl.RelativeTimeFormat('en', { numeric: 'auto' });
function timeAgo(date) {
  const seconds = Math.round((new Date(date) - Date.now()) / 1000);
  const steps = [
    [60, 'second'],
    [60, 'minute'],
    [24, 'hour'],
    [7, 'day'],
    [4.35, 'week'],
    [12, 'month'],
    [Infinity, 'year'],
  ];
  let value = seconds;
  for (const [size, unit] of steps) {
    if (Math.abs(value) < size) return relative.format(Math.round(value), unit);
    value /= size;
  }
  return '';
}

export default function NotificationsPage() {
  const { filters, setFilters, page, setPage, pageSize, queryString } = useUrlFilters(['status']);
  const view = filters.status?.[0] === 'unread' ? 'unread' : 'all';
  const toast = useToast();

  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [markingAll, setMarkingAll] = useState(false);
  const [openId, setOpenId] = useState(null); // notification shown in the pop-up

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      setData(await fetchNotifications(queryString));
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [queryString]);

  useEffect(() => {
    load();
  }, [load]);

  const unreadCount = data?.unreadCount ?? 0;

  // Update one row in place so the list doesn't jump while the user reads it.
  const markLocally = (id) =>
    setData((d) => ({
      ...d,
      unreadCount: Math.max(0, d.unreadCount - 1),
      items: d.items.map((n) => (n._id === id ? { ...n, isRead: true, readAt: new Date().toISOString() } : n)),
    }));

  const markRead = async (n) => {
    if (n.isRead) return;
    try {
      await markNotificationRead(n._id);
      markLocally(n._id);
    } catch (err) {
      toast(errorMessage(err), { tone: 'danger' });
    }
  };

  const open = (n) => {
    setOpenId(n._id);
    markRead(n);
  };
  const opened = data?.items.find((n) => n._id === openId);

  const markAll = async () => {
    setMarkingAll(true);
    try {
      const updated = await markAllNotificationsRead();
      toast(updated === 1 ? '1 notification marked as read' : `${updated} notifications marked as read`);
      await load();
    } catch (err) {
      toast(errorMessage(err), { tone: 'danger' });
    } finally {
      setMarkingAll(false);
    }
  };

  // The count next to each tab: Unread is always known; All only while the All tab is open (its total).
  const counts = { all: view === 'all' ? data?.total : null, unread: unreadCount };

  return (
    <>
      <PageHeader title="Notifications" unread={unreadCount} />

      <div className="m02-nt">
        <div className="m02-nt-bar">
          <div className="m02-nt-tabs" role="tablist" aria-label="Show">
            {VIEWS.map((v) => (
              <button
                key={v.value}
                type="button"
                role="tab"
                aria-selected={view === v.value}
                className="m02-nt-tab"
                onClick={() => setFilters({ status: v.value === 'unread' ? ['unread'] : [] })}
              >
                {v.label} {counts[v.value] != null && <span className="m02-nt-tab__count">({counts[v.value]})</span>}
              </button>
            ))}
          </div>
          {unreadCount > 0 && (
            <button type="button" className="m02-nt-link" onClick={markAll} disabled={markingAll}>
              <Icon name="check" size={15} />
              {markingAll ? 'Marking…' : 'Mark all as read'}
            </button>
          )}
        </div>

        {error && (
          <Alert tone="danger" title="Could not load your notifications">
            {error}{' '}
            <Button size="sm" variant="ghost" onClick={load}>
              Try again
            </Button>
          </Alert>
        )}

        {loading && !data && <Spinner label="Loading notifications…" />}

        {data && data.items.length === 0 && !error && (
          <p className="m02-nt-muted">
            {view === 'unread' ? (
              <>
                No unread notifications. You have read everything.{' '}
                <button type="button" className="m02-nt-link" onClick={() => setFilters({ status: [] })}>
                  Show all
                </button>
              </>
            ) : (
              'No notifications yet. Updates about your account, schedule and requests will appear here.'
            )}
          </p>
        )}

        {data && data.items.length > 0 && (
          <ul className="m02-nt-rows" style={{ opacity: loading ? 0.6 : 1 }} aria-busy={loading}>
            {data.items.map((n) => (
              <li key={n._id} className={`m02-nt-row${n.isRead ? '' : ' is-unread'}`}>
                <button
                  type="button"
                  className="m02-nt-row__main"
                  onClick={() => open(n)}
                  aria-label={`${n.isRead ? '' : 'Unread: '}${n.title}. ${n.message}`}
                >
                  <span className="m02-nt-dot" aria-hidden="true" />
                  <span className="m02-nt-row__icon" aria-hidden="true">
                    <Icon name={TYPE_ICONS[n.type] ?? 'bell'} size={17} />
                  </span>
                  <span className="m02-nt-row__text">
                    <span className="m02-nt-row__title">{n.title}</span>
                    <span className="m02-nt-row__msg">{n.message}</span>
                  </span>
                </button>
                {/* The same right column on every row, so all the times line up */}
                <div className="m02-nt-row__side">
                  <time className="m02-nt-row__time" dateTime={n.createdAt} title={new Date(n.createdAt).toLocaleString()}>
                    {timeAgo(n.createdAt)}
                  </time>
                </div>
              </li>
            ))}
          </ul>
        )}

        {data && <Pagination page={page} total={data.total} pageSize={pageSize} onChange={setPage} />}
      </div>

      <NotificationModal
        notification={opened}
        icon={TYPE_ICONS[opened?.type] ?? 'bell'}
        onClose={() => setOpenId(null)}
      />
    </>
  );
}
