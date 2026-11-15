import { useCallback, useEffect, useState } from 'react';
import {
  Alert,
  Button,
  Card,
  EmptyState,
  Icon,
  IconButton,
  PageHeader,
  Pagination,
  SegmentedControl,
  Spinner,
  useToast,
} from '../../../components/ui';
import { useUrlFilters } from '../../../hooks';
import { errorMessage } from '../../../api/client';
import { fetchNotifications, markAllNotificationsRead, markNotificationRead } from '../api';
import NotificationModal from '../components/NotificationModal';
import { NOTIFICATION_TYPES } from '../../../constants/enums';

/**
 * MODULE 2: My in-app notifications (req 5). Every role has this page.
 * All / Unread view, newest first. Opening a notification shows its full content in a large pop-up and marks it
 * as read (it never navigates away); the tick button marks it read; "Mark all as read" clears everything.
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

  return (
    <>
      <PageHeader
        title="Notifications"
        req="5"
        subtitle={data ? (unreadCount ? `${unreadCount} unread` : 'You are all caught up') : undefined}
        unread={unreadCount}
        actions={
          <Button icon="check" onClick={markAll} loading={markingAll} disabled={!unreadCount}>
            Mark all as read
          </Button>
        }
      />

      <Card style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-3)' }}>
        <div>
          <SegmentedControl
            label="Show"
            options={VIEWS}
            value={view}
            onChange={(v) => setFilters({ status: v === 'unread' ? ['unread'] : [] })}
          />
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
          <EmptyState
            icon="bell"
            title={view === 'unread' ? 'No unread notifications' : 'No notifications yet'}
            description={
              view === 'unread'
                ? 'You have read everything.'
                : 'Updates about your account, schedule and requests will appear here.'
            }
            action={
              view === 'unread' ? (
                <Button size="sm" onClick={() => setFilters({ status: [] })}>
                  Show all notifications
                </Button>
              ) : undefined
            }
          />
        )}

        {data && data.items.length > 0 && (
          <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'flex', flexDirection: 'column', gap: 'var(--space-2)', opacity: loading ? 0.6 : 1 }} aria-busy={loading}>
            {data.items.map((n) => (
              <li key={n._id} className={`ot-listitem ot-listitem--bordered${n.isRead ? '' : ' ot-listitem--unread'}`}>
                <span className="ot-listitem__icon" aria-hidden="true">
                  <Icon name={TYPE_ICONS[n.type] ?? 'bell'} size={16} />
                </span>
                <button
                  type="button"
                  className="ot-listitem__body"
                  onClick={() => open(n)}
                  style={{ background: 'none', border: 'none', padding: 0, textAlign: 'left', cursor: 'pointer', color: 'inherit', font: 'inherit' }}
                  aria-label={`${n.isRead ? '' : 'Unread: '}${n.title}. ${n.message}`}
                >
                  <span className="ot-listitem__title" style={{ fontWeight: n.isRead ? 500 : 700 }}>
                    {n.title}
                  </span>
                  <span className="ot-listitem__sub">{n.message}</span>
                </button>
                <time className="ot-listitem__sub" dateTime={n.createdAt} title={new Date(n.createdAt).toLocaleString()} style={{ whiteSpace: 'nowrap' }}>
                  {timeAgo(n.createdAt)}
                </time>
                {n.isRead ? (
                  <span style={{ width: 30 }} aria-hidden="true" />
                ) : (
                  <>
                    <span className="ot-unreaddot" aria-hidden="true" />
                    <IconButton icon="check" label="Mark as read" onClick={() => markRead(n)} />
                  </>
                )}
              </li>
            ))}
          </ul>
        )}

        {data && data.total > pageSize && (
          <Pagination page={page} total={data.total} pageSize={pageSize} onChange={setPage} />
        )}
      </Card>

      <NotificationModal
        notification={opened}
        icon={TYPE_ICONS[opened?.type] ?? 'bell'}
        onClose={() => setOpenId(null)}
      />
    </>
  );
}
