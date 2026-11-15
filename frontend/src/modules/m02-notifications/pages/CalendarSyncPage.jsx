import { useCallback, useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  Alert,
  Badge,
  Button,
  Card,
  CardHeader,
  ConfirmDialog,
  DataTable,
  EmptyState,
  KeyValue,
  Note,
  PageHeader,
  Spinner,
  Tag,
  useToast,
} from '../../../components/ui';
import { errorMessage } from '../../../api/client';
import { disconnectCalendar, fetchCalendarStatus, getGoogleConnectUrl, syncCalendar } from '../api';

/**
 * MODULE 2: Calendar sync (req 116). Normal and Advising Students.
 * Connect Google Calendar with OAuth (the student signs in on Google's own page, no password is ever asked for or
 * stored here), then sync the PROCESSED schedule as weekly repeating events for the teaching period, in Cairo time.
 * Google sends the browser back to this page with ?calendar=synced|connected|denied|error.
 */

const SLOT_LABELS = { lecture: 'Lecture', tutorial: 'Tutorial', lab: 'Lab' };

const dateTime = (d) => (d ? new Date(d).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' }) : null);
// Term dates are calendar days stored at midnight UTC: format them in UTC so they never move a day.
const day = (d) => (d ? new Date(d).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }) : '');
const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

/** Turns Google's redirect (?calendar=...) into a message once, then cleans the URL. */
function useOAuthResult(toast) {
  const [params, setParams] = useSearchParams();
  const [notice, setNotice] = useState(null);
  const handled = useRef(''); // React StrictMode runs effects twice in development: show each result once
  useEffect(() => {
    const result = params.get('calendar');
    if (!result || handled.current === params.toString()) return;
    handled.current = params.toString();
    const message = params.get('message');
    if (result === 'synced') toast(`Google Calendar connected. ${plural(Number(params.get('events')) || 0, 'event')} added.`);
    if (result === 'connected') {
      toast('Google Calendar connected');
      if (message) setNotice({ tone: 'warning', title: 'Connected, but the schedule was not synced', text: message });
    }
    if (result === 'denied') setNotice({ tone: 'info', title: 'Calendar not connected', text: 'You cancelled on Google’s page. Nothing was changed.' });
    if (result === 'error') setNotice({ tone: 'danger', title: 'Google Calendar could not be connected', text: message });
    setParams({}, { replace: true });
  }, [params, setParams, toast]);
  return [notice, setNotice];
}

export default function CalendarSyncPage() {
  const toast = useToast();
  const [notice, setNotice] = useOAuthResult(toast);
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(''); // 'connect' | 'sync' | 'disconnect'
  const [confirmOpen, setConfirmOpen] = useState(false);

  const load = useCallback(async () => {
    setError('');
    try {
      setData(await fetchCalendarStatus());
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const connect = async () => {
    setBusy('connect');
    setNotice(null);
    try {
      window.location.assign(await getGoogleConnectUrl()); // leaves the app for Google's consent page
    } catch (err) {
      setNotice({ tone: 'danger', title: 'Could not start the Google sign-in', text: errorMessage(err) });
      setBusy('');
    }
  };

  const sync = async () => {
    setBusy('sync');
    setNotice(null);
    try {
      const { created } = await syncCalendar();
      toast(`Schedule synced. ${plural(created, 'event')} in your Google Calendar.`);
    } catch (err) {
      setNotice({ tone: 'danger', title: 'Sync failed', text: errorMessage(err) });
    } finally {
      setBusy('');
      load();
    }
  };

  const disconnect = async () => {
    setBusy('disconnect');
    try {
      const removed = await disconnectCalendar();
      toast(`Google Calendar disconnected${removed ? `. ${plural(removed, 'event')} removed` : ''}`);
      setConfirmOpen(false);
    } catch (err) {
      toast(errorMessage(err), { tone: 'danger' });
    } finally {
      setBusy('');
      load();
    }
  };

  const header = <PageHeader
      title="Calendar sync"
      subtitle="Add your final weekly schedule to Google Calendar as repeating events."
      breadcrumbs={[{ label: 'My schedule', to: '/my-schedule' }, { label: 'Calendar sync' }]}
    />;

  if (loading) {
    return (
      <>
        {header}
        <Spinner />
      </>
    );
  }
  if (error) {
    return (
      <>
        {header}
        <Alert tone="danger" title="Could not load calendar sync">
          {error}
        </Alert>
      </>
    );
  }

  const { configured, connection, schedule, timeZone } = data;
  const processed = schedule?.processed;

  return (
    <>
      {header}

      <div className="ot-col" style={{ gap: 'var(--space-4)' }}>
        {notice && (
          <Alert tone={notice.tone} title={notice.title}>
            {notice.text}
          </Alert>
        )}
        {!configured && (
          <Alert tone="warning" title="Calendar sync is not set up on this server yet">
            The administrator needs to add the Google OAuth keys before calendars can be connected.
          </Alert>
        )}

        <Card>
          <CardHeader
            title="Google Calendar"
            icon="calendar"
            action={connection ? <Badge tone="success">Connected</Badge> : <Badge tone="neutral">Not connected</Badge>}
          />
          {connection ? (
            <div className="ot-col">
              <div className="ot-grid ot-grid--4">
                <KeyValue label="Google account" icon="mail" value={connection.accountEmail} />
                <KeyValue label="Connected" icon="check" value={dateTime(connection.connectedAt)} />
                <KeyValue label="Last synced" icon="clock" value={dateTime(connection.lastSyncedAt) ?? 'Not synced yet'} />
                <KeyValue label="Events in your calendar" icon="calendar" value={connection.eventCount} />
              </div>
              {connection.lastSyncError && (
                <Alert tone="danger" title="The last sync did not finish">
                  {connection.lastSyncError}
                </Alert>
              )}
              {schedule?.changedSinceSync && (
                <Alert tone="warning" title="Your schedule changed after the last sync">
                  Sync again so your calendar matches your current schedule.
                </Alert>
              )}
              <div className="ot-row">
                <Button
                  variant="primary"
                  icon="upDown"
                  loading={busy === 'sync'}
                  disabled={!processed || !configured || Boolean(busy)}
                  onClick={sync}
                >
                  {connection.lastSyncedAt ? 'Sync again' : 'Sync schedule'}
                </Button>
                <Button variant="danger" icon="x" disabled={Boolean(busy)} onClick={() => setConfirmOpen(true)}>
                  Disconnect
                </Button>
              </div>
            </div>
          ) : (
            <div className="ot-col">
              <p style={{ margin: 0, color: 'var(--muted)', fontSize: 14 }}>
                Connect your Google account once. Your processed schedule is then added as weekly repeating events for the whole
                teaching period, and you can sync again whenever it changes.
              </p>
              <div className="ot-row">
                <Button variant="primary" icon="calendar" loading={busy === 'connect'} disabled={!configured || Boolean(busy)} onClick={connect}>
                  Connect Google Calendar
                </Button>
              </div>
            </div>
          )}
          <div style={{ marginTop: 'var(--space-3)' }}>
            <Note>
              You sign in on Google’s own page. GUC Scheduling never asks for or stores your Google password, and you can remove
              its access at any time by disconnecting here or from your Google account settings.
            </Note>
          </div>
        </Card>

        <Card>
          <CardHeader title="What gets added to your calendar" icon="layers" />
          {processed ? (
            <div className="ot-col">
              <div className="ot-grid ot-grid--4">
                <KeyValue label="Term" value={schedule.term?.name} />
                <KeyValue label="Teaching period" value={`${day(schedule.term?.teachingStart)} to ${day(schedule.term?.teachingEnd)}`} />
                <KeyValue label="Timezone" value={`Cairo (${timeZone})`} />
                <KeyValue label="Weekly events" value={`${plural(schedule.sessions.length, 'session')}, ${plural(schedule.courseCount, 'course')}`} />
              </div>
              <DataTable
                caption="Events that will be synced"
                rows={schedule.sessions}
                rowKey={(s) => `${s.courseCode}-${s.slotType}-${s.day}-${s.startTime}`}
                columns={[
                  { key: 'day', header: 'Every', render: (s) => s.day },
                  { key: 'time', header: 'Time', render: (s) => <span className="ot-mono">{`${s.startTime}–${s.endTime}`}</span> },
                  {
                    key: 'course',
                    header: 'Course',
                    render: (s) => (
                      <span>
                        <span className="ot-mono">{s.courseCode}</span> {s.courseName}
                      </span>
                    ),
                  },
                  {
                    key: 'type',
                    header: 'Slot type',
                    render: (s) => <Tag>{`${SLOT_LABELS[s.slotType] ?? s.slotType}${s.groupNumber ? ` ${s.groupNumber}` : ''}`}</Tag>,
                  },
                  { key: 'room', header: 'Room', render: (s) => s.room },
                  { key: 'instructor', header: 'Instructor', render: (s) => s.instructor ?? '—' },
                ]}
                empty={<EmptyState icon="calendar" title="No sessions" description="Your processed schedule has no sessions to add." />}
              />
            </div>
          ) : (
            <EmptyState
              icon="calendar"
              title="Your schedule is not final yet"
              description="Only a processed schedule can be synced. You can connect your calendar now and sync as soon as your schedule is processed."
            />
          )}
        </Card>
      </div>

      <ConfirmDialog
        open={confirmOpen}
        onClose={() => setConfirmOpen(false)}
        onConfirm={disconnect}
        loading={busy === 'disconnect'}
        title="Disconnect Google Calendar?"
        confirmLabel="Disconnect"
      >
        {`The ${plural(connection?.eventCount ?? 0, 'event')} GUC Scheduling added will be removed from your calendar, and its access to your Google account will be revoked.`}
      </ConfirmDialog>
    </>
  );
}
