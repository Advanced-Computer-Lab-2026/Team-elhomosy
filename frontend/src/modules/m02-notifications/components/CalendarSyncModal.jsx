import { useCallback, useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Alert, Button, Modal, Spinner, useToast } from '../../../components/ui';
import { errorMessage } from '../../../api/client';
import { disconnectCalendar, fetchCalendarStatus, getGoogleConnectUrl, syncCalendar } from '../api';
import '../calendar-sync.css';

/**
 * MODULE 2: Calendar sync (req 116) as a pop-up, opened by "Sync to Google Calendar" on My Weekly Schedule
 * (Normal and Advising Students). Connect Google Calendar with OAuth (the student signs in on Google's own page, no
 * password is ever asked for or stored here), then sync the PROCESSED schedule as weekly repeating events for the
 * teaching period, in Cairo time.
 *
 * Google sends the browser back to /calendar-sync?calendar=synced|connected|denied|error (the backend's fixed return
 * page), which forwards to /my-schedule with the same query: My Weekly Schedule opens this modal and the modal turns
 * the result into a toast or a notice, then cleans the URL.
 *
 *   <CalendarSyncModal open={open} onClose={() => setOpen(false)} />
 * Render it on every state of the page (also "no schedule yet"), so a result from Google is always shown.
 */

const dateTime = (d) => (d ? new Date(d).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' , timeZone: 'Africa/Cairo' }) : null);
// Term dates are calendar days stored at midnight UTC: format them in UTC so they never move a day.
const day = (d) => (d ? new Date(d).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Africa/Cairo' }) : '');
const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

/** The query a return from Google carries (?calendar=...). "open" just opens the modal (old /calendar-sync links). */
export const hasCalendarResult = (params) => params.has('calendar');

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

/** "12 sessions · 5 courses · 19 Sep 2026 to 31 Dec 2026 · Cairo (Africa/Cairo)" */
function summaryLine(schedule, timeZone) {
  return [
    plural(schedule.sessions?.length ?? 0, 'session'),
    plural(schedule.courseCount ?? 0, 'course'),
    `${day(schedule.term?.teachingStart)} to ${day(schedule.term?.teachingEnd)}`,
    `Cairo (${timeZone})`,
  ].join(' · ');
}

export default function CalendarSyncModal({ open, onClose }) {
  const toast = useToast();
  const [notice, setNotice] = useOAuthResult(toast);
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(''); // 'connect' | 'sync' | 'disconnect'
  // Disconnect is confirmed INSIDE this modal: a second dialog on top would fight it over Escape, focus and scroll lock.
  const [confirming, setConfirming] = useState(false);

  const load = useCallback(async () => {
    setError('');
    try {
      setData(await fetchCalendarStatus());
    } catch (err) {
      setError(errorMessage(err));
    }
  }, []);

  useEffect(() => {
    if (!open) return;
    setData(null);
    setConfirming(false);
    load();
  }, [open, load]);

  const close = () => {
    if (busy) return;
    setNotice(null);
    onClose();
  };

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
      setConfirming(false);
    } catch (err) {
      setNotice({ tone: 'danger', title: 'Could not disconnect', text: errorMessage(err) });
    } finally {
      setBusy('');
      load();
    }
  };

  const configured = data?.configured;
  const connection = data?.connection;
  const schedule = data?.schedule;
  const processed = schedule?.processed;

  // Footer: the actions that fit the current state (one primary). It closes with the x at the top right.
  let footer = null;
  if (data && confirming) {
    footer = (
      <>
        <Button variant="ghost" onClick={() => setConfirming(false)} disabled={busy === 'disconnect'}>
          Cancel
        </Button>
        <Button variant="danger" icon="x" loading={busy === 'disconnect'} onClick={disconnect}>
          Disconnect
        </Button>
      </>
    );
  } else if (data && connection) {
    footer = (
      <>
        <Button variant="danger" icon="x" disabled={Boolean(busy)} onClick={() => setConfirming(true)}>
          Disconnect
        </Button>
        <Button variant="primary" icon="upDown" loading={busy === 'sync'} disabled={!processed || !configured || Boolean(busy)} onClick={sync}>
          {connection.lastSyncedAt ? 'Sync again' : 'Sync schedule'}
        </Button>
      </>
    );
  } else if (data) {
    footer = (
      <Button variant="primary" icon="calendar" loading={busy === 'connect'} disabled={!configured || Boolean(busy)} onClick={connect}>
        Connect Google Calendar
      </Button>
    );
  }

  return (
    <Modal
      open={open}
      onClose={close}
      title={
        <span className="m02-cs__title">
          <span className="m02-cs__name">Calendar Sync</span>
          {data && (
            <span className={`m02-cs__status is-${connection ? 'success' : 'neutral'}`}>{connection ? 'Connected' : 'Not connected'}</span>
          )}
        </span>
      }
      description="Add your final weekly schedule to Google Calendar as repeating events."
      width={560}
      className="m02-cs"
      footer={footer}
    >
      <div className="m02-cs__body">
        {notice && (
          <Alert tone={notice.tone} title={notice.title}>
            {notice.text}
          </Alert>
        )}
        {error && (
          <Alert tone="danger" title="Could not load calendar sync">
            {error}
          </Alert>
        )}
        {!data && !error && <Spinner />}

        {data && confirming && (
          <Alert tone="warning" title="Disconnect Google Calendar?">
            {`The ${plural(connection?.eventCount ?? 0, 'event')} Slotify added will be removed from your calendar, and its access to your Google account will be revoked.`}
          </Alert>
        )}

        {data && !confirming && (
          <>
            {!configured && (
              <Alert tone="warning" title="Calendar sync is not set up on this server yet">
                The administrator needs to add the Google OAuth keys before calendars can be connected.
              </Alert>
            )}

            {!connection && (
              <p className="m02-cs__text">
                Connect your Google account once. Your processed schedule is then added as weekly repeating events for the whole
                teaching period, and you can sync again whenever it changes.
              </p>
            )}

            <section className="m02-cs__sec" aria-label="Details">
              <h3 className="m02-cs__label">Details</h3>
              <dl className="m02-cs__rows">
                {(connection
                  ? [
                      ['Google account', connection.accountEmail],
                      ['Connected', dateTime(connection.connectedAt)],
                      ['Last synced', dateTime(connection.lastSyncedAt) ?? 'Not synced yet'],
                      ['Events in your calendar', connection.eventCount],
                    ]
                  : []
                )
                  .concat([['What gets added', processed ? summaryLine(schedule, data.timeZone) : 'Only a processed schedule can be synced. Yours is not final yet.']])
                  .map(([label, value]) => (
                    <div key={label} className="m02-cs__row">
                      <dt>{label}</dt>
                      <dd>{value}</dd>
                    </div>
                  ))}
              </dl>
            </section>

            {connection && (
              <>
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
              </>
            )}

            <p className="m02-cs__fine">
              You sign in on Google’s own page. Slotify never asks for or stores your Google password, and you can remove its
              access at any time by disconnecting here or from your Google account settings.
            </p>
          </>
        )}
      </div>
    </Modal>
  );
}
