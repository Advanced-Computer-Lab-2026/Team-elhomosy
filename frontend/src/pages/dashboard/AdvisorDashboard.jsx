import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Alert, Button } from '../../components/ui';
import api, { errorMessage } from '../../api/client';
import {
  AllClear, AttentionList, HomeCard, HomeColumns, HomeSkeleton, KeyDates, Pill, StatusRow, SummaryStrip, TermHeader,
  dayMonth, daysUntil, plural, todayLong,
} from './HomeParts';

/* ------------------------------------------------------------------ data */

const REQUEST_LABEL = {
  slot_change: 'Slot-change request',
  extra_hours: 'Extra-hours request',
  mandatory_removal: 'Mandatory-course removal request',
  exit_exam: 'Exit-exam request',
  graduation_plan: 'Graduation-plan request',
};
const READY = ['ready_for_review', 'processed'];

/**
 * Everything the Advisor Home needs, in one go (one skeleton, one retry):
 *   my advising students (with their workflow), the current term's advising schedules (an Advisor only gets their
 *   own students'), the current term's deadlines, and the next automatic deadline reminder.
 * The reminder and the schedules are optional: if one of them fails, the rest still shows.
 */
async function loadHome() {
  let current = null;
  try {
    current = (await api.get('/catalogue/terms/current')).data;
  } catch (err) {
    if (err?.response?.status !== 404) throw err;
  }
  const [students, schedules, reminders] = await Promise.all([
    api.get('/advisors/students', { params: { advisor: 'me', limit: 100 } }).then((r) => r.data),
    api
      .get('/schedules/advising-schedules', { params: { limit: 100 } })
      .then((r) => r.data)
      .catch(() => ({ items: [] })),
    api
      .get('/notifications/deadline-reminders', { params: { limit: 1 } })
      .then((r) => r.data)
      .catch(() => null),
  ]);
  return {
    current,
    students: students.items,
    total: students.total,
    schedules: schedules.items,
    nextReminder: reminders?.nextReminder ?? null,
    openSchedules: reminders?.summary?.total ?? null, // my schedules still open before the advising deadline (req 121)
  };
}

/** Where each student stands, and their ONE most urgent group: requests > not started > draft (ready ones need nothing). */
function placeStudents(students, schedules) {
  const byStudent = new Map(schedules.filter((s) => s.student).map((s) => [String(s.student._id), s]));
  return students.map((st) => {
    const schedule = byStudent.get(String(st._id)) ?? null;
    const requests = st.workflow?.pendingRequestTypes ?? [];
    let group = null;
    if (requests.length) group = 'requests';
    else if (!schedule || st.workflow?.status === 'Not Started') group = 'notStarted';
    else if (schedule.status === 'draft') group = 'drafts';
    return { st, schedule, requests, group };
  });
}

function requestLink(type, st) {
  if (type === 'slot_change') return `/slot-change-requests?${new URLSearchParams({ status: 'pending', search: st.studentId })}`;
  if (type === 'extra_hours') return '/extra-hours-requests';
  return `/advising-students/${st._id}`;
}

/* ------------------------------------------------------------------ page */

/**
 * Advisor Home, on the shared Home layout (HomeParts.jsx). One card:
 *   term header ("Advising open" until the deadline) -> summary strip (my students · schedules ready · next deadline)
 *   -> how many students still need a schedule -> "Needs attention" (one row per student, in their most urgent group)
 *   beside "Key dates" (next reminder to you, advising deadline, swap deadline).
 * A removed advisor keeps the account but loses advisor features (req 12): the API's message shows instead.
 */
export default function AdvisorDashboard() {
  const [state, setState] = useState({ loading: true, error: '', data: null });

  const load = useCallback(() => {
    let cancelled = false;
    setState((s) => ({ ...s, loading: true, error: '' }));
    loadHome()
      .then((data) => !cancelled && setState({ loading: false, error: '', data }))
      .catch((err) => !cancelled && setState({ loading: false, error: errorMessage(err), data: null }));
    return () => {
      cancelled = true;
    };
  }, []);
  useEffect(() => load(), [load]);

  const { loading, error, data } = state;

  let body;
  if (loading && !data) {
    body = <HomeSkeleton />;
  } else if (error) {
    body = (
      <Alert tone="danger" title="The Home page couldn't load">
        {error}{' '}
        <Button size="sm" variant="secondary" onClick={load}>
          Try again
        </Button>
      </Alert>
    );
  } else {
    const { current, students, schedules, nextReminder, openSchedules } = data;
    const term = current?.term ?? null;
    const termName = term ? term.name ?? `${term.season} ${term.academicYear}` : 'No current term';
    const advisingDate = current?.advisingDeadline;
    const advisingOpen = Boolean(current?.advisingOpen);
    const advisingDays = daysUntil(advisingDate);

    const placed = placeStudents(students, schedules);
    const n = students.length;
    const ready = placed.filter((p) => p.schedule && READY.includes(p.schedule.status)).length;
    const drafts = placed.filter((p) => p.schedule?.status === 'draft').length;
    const notStarted = n - ready - drafts;
    const needSchedule = n - ready;

    const rowsOf = (group) => placed.filter((p) => p.group === group);
    const requestRows = rowsOf('requests').map(({ st, requests }) => ({
      key: st._id,
      lead: { avatar: st.fullName },
      title: st.fullName,
      sub: `${st.studentId} · ${requests.map((t) => REQUEST_LABEL[t] ?? t).join(', ')}`,
      action: { label: 'Review', to: requestLink(requests[0], st), aria: `Review ${st.fullName}'s request` },
    }));
    const notStartedRows = rowsOf('notStarted').map(({ st }) => ({
      key: st._id,
      lead: { avatar: st.fullName },
      title: st.fullName,
      sub: `${st.studentId} · No draft schedule yet`,
      action: { label: 'Start', to: `/advising-students/${st._id}/schedule/courses`, aria: `Start ${st.fullName}'s draft schedule` },
    }));
    const draftRows = rowsOf('drafts').map(({ st, schedule }) => ({
      key: st._id,
      lead: { avatar: st.fullName },
      title: st.fullName,
      sub: `${st.studentId} · ${plural(schedule.courseCount ?? 0, 'course')} · ${schedule.creditHours ?? 0} credit hours`,
      action: { label: 'Open', to: `/advising-students/${st._id}/schedule/courses`, aria: `Open ${st.fullName}'s draft schedule` },
    }));

    const myStudentsLink = (
      <Button variant="secondary" as={Link} to="/advising-students?advisor=me">
        My students
      </Button>
    );

    body = (
      <>
        <TermHeader
          title={termName}
          pill={term ? advisingOpen ? <Pill tone="accent">Advising open</Pill> : <Pill tone="neutral">Advising closed</Pill> : null}
          line={`${todayLong()}${advisingDate ? ` · ${advisingOpen ? 'Advising until' : 'Advising closed on'} ${dayMonth(advisingDate)}` : ''}`}
        />

        <SummaryStrip
          items={[
            { label: 'My students', value: n, unit: n === 1 ? 'student' : 'students' },
            {
              label: 'Schedules ready',
              value: ready,
              unit: `of ${n}`,
              bar: [
                { value: ready, tone: 'primary' },
                { value: drafts, tone: 'warning' },
                { value: notStarted, tone: 'neutral' },
              ],
              max: n,
              barLabel: `${ready} ready, ${drafts} drafts, ${notStarted} not started`,
            },
            advisingDays !== null
              ? { label: 'Next deadline', value: advisingDays === 0 ? 'Today' : advisingDays, unit: advisingDays === 0 ? '' : advisingDays === 1 ? 'day' : 'days', note: `Advising · ${dayMonth(advisingDate)}` }
              : { label: 'Next deadline', value: '—', note: advisingDate ? `Advising closed on ${dayMonth(advisingDate)}` : 'No advising deadline set' },
          ]}
        />

        {n === 0 ? (
          <StatusRow title="No students assigned to you yet" text="The coordinator assigns advising students to advisors." />
        ) : needSchedule > 0 ? (
          <StatusRow
            title={needSchedule === 1 ? '1 student still needs a schedule' : `${needSchedule} students still need a schedule`}
            pill={<Pill tone="warning">{`${ready} of ${n} ready`}</Pill>}
            text={advisingDate ? `Finish drafts before ${dayMonth(advisingDate)} so students can review them.` : 'Finish drafts so students can review them.'}
            action={myStudentsLink}
          />
        ) : (
          <StatusRow
            title="All your schedules are ready"
            pill={<Pill tone="success">{`${ready} of ${n} ready`}</Pill>}
            text="Every student has a schedule to review or already processed."
            action={myStudentsLink}
          />
        )}

        <HomeColumns
          left={
            <AttentionList
              groups={[
                { id: 'requests', title: 'Requests to review', hint: 'Students waiting on you', tone: 'danger', rows: requestRows },
                { id: 'notStarted', title: 'Schedule not started', hint: 'No draft yet', tone: 'warning', rows: notStartedRows },
                { id: 'drafts', title: 'Drafts in progress', hint: 'Not ready for review yet', tone: 'neutral', rows: draftRows },
              ]}
              empty={
                n === 0 ? (
                  <span className="home-muted">The coordinator assigns advising students to advisors.</span>
                ) : (
                  <AllClear text="You're all caught up" link={{ label: 'My students ›', to: '/advising-students?advisor=me' }} />
                )
              }
            />
          }
          right={
            <KeyDates
              edit={null}
              sortByDate
              items={[
                {
                  label: 'Reminder from the system',
                  date: nextReminder?.on,
                  neutral: true, // not a deadline
                  muted: openSchedules === 0,
                  note:
                    openSchedules === 0
                      ? 'Your schedules are all ready, so no reminder will be sent.'
                      : `If any of your schedules are still open, you'll get a reminder ${plural(nextReminder?.daysBefore ?? 0, 'day')} before the deadline.`,
                },
                { label: 'Advising deadline', date: advisingDate },
                { label: 'Swap deadline', date: current?.swapDeadline },
                { label: 'Teaching ends', date: term?.teachingEnd },
              ]}
            />
          }
        />
      </>
    );
  }

  return (
    <HomeCard busy={loading} fill>
      {body}
    </HomeCard>
  );
}
