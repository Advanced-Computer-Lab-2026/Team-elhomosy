import { PageState } from '../../components/ui';
import { parallel, useApi } from '../../hooks';
import { HomeSkeleton, dayMonth, plural } from './HomeParts';
import { get, readCurrentTerm, soft } from './homeData';
import { Age, Attention, Bar, Chip, Due, HomeGroup, HomeRow, Legend, Stand, StandLine, StudentBand } from './StudentHomeParts';

/**
 * Advising student Home, in the Coordinator Home's style (StudentHomeParts):
 *  1. the teal band: welcome, the term and the advisor, the bell, the dates (advising deadline, teaching ends, term ends)
 *  2. where things stand: the schedule's 5 steps as one bar (from the workflow status) and the GPA on the GUC scale
 *  3. Needs your attention: Your schedule (the next step, slot changes waiting for the advisor) on the left;
 *     Payments (extra hours to pay or waiting for the Coordinator) and unread notifications on the right
 */

const PROBATION_GPA = 3.7; // GUC scale: 0.7 best, 5.0 worst; 3.70 or above = probation
const GPA_BEST = 0.7;
const GPA_WORST = 5.0;
const STEPS = ['Preferences sent', 'Advisor built draft', 'You review', 'Changes resolved', 'Processed'];
const money = (n) => `EGP ${Number(n ?? 0).toLocaleString('en-US')}`;
const slotLabel = { lecture: 'lecture', tutorial: 'tutorial', lab: 'lab' };
const link = (next) => next.actions.find((x) => x.primary)?.to ?? next.actions[0]?.to ?? '/my-schedule';

/** Which of the 5 steps is current (0-4), or 5 when everything is done. Derived from the workflow status. */
function currentStep(status, prefsSent) {
  switch (status) {
    case 'Draft':
    case 'Reopened':
      return 1;
    case 'Ready for Student Review':
      return 2;
    case 'Change Request Pending':
    case 'Pending Approval':
    case 'Awaiting Payment Choice':
    case 'Deferred to Next Installment':
    case 'Ready to Process':
      return 3;
    case 'Processed':
      return 5;
    default:
      return prefsSent ? 1 : 0; // Not Started
  }
}

/** The one thing to do now (or what the student is waiting for), from the workflow status. */
function nextStep(status, { prefsOpen, prefsSent, advisorName, blockingStep }) {
  const advisor = advisorName ?? 'Your advisor';
  switch (status) {
    case 'Ready for Student Review':
      return {
        title: 'Review your draft schedule',
        text: `${advisor} marked it ready for you to review. If one slot doesn't work for you, ask to change it.`,
        actions: [
          { to: '/my-schedule', label: 'Review schedule', primary: true },
          { to: '/my-schedule', label: 'Ask for a slot change' },
        ],
      };
    case 'Change Request Pending':
      return {
        title: 'Waiting for your advisor to answer',
        text: 'Your slot-change request is with your advisor. Your schedule is processed once it is answered.',
        actions: [{ to: '/my-schedule', label: 'View request', primary: true }],
      };
    case 'Pending Approval':
      return { title: 'Waiting for the Coordinator', text: 'Your extra hours are waiting for the Coordinator to approve them.', actions: [{ to: '/my-extra-hours', label: 'View extra hours' }] };
    case 'Awaiting Payment Choice':
      return {
        title: 'Choose how to pay for your extra hours',
        text: 'Your extra hours are approved. Pay now or add them to your next installment.',
        actions: [{ to: '/my-extra-hours', label: 'Choose payment', primary: true }],
      };
    case 'Deferred to Next Installment':
    case 'Ready to Process':
      return { title: 'Your schedule is about to be processed', text: 'Nothing to do for now. You will be notified once it is final.', actions: [{ to: '/my-schedule', label: 'Open my schedule' }] };
    case 'Processed':
      return { title: 'Your schedule is final', text: 'It is processed for this term. Download it or sync it to your calendar.', actions: [{ to: '/my-schedule', label: 'Open my week', primary: true }] };
    case 'Draft':
    case 'Reopened':
      return {
        title: `${advisor} is building your schedule`,
        text: "You will be notified when it's ready for you to review.",
        actions: prefsOpen ? [{ to: '/preferences', label: 'Update preferences' }] : [],
      };
    default:
      return prefsSent
        ? { title: `${advisor} will start your schedule soon`, text: blockingStep ?? 'Your preferences are sent.', actions: prefsOpen ? [{ to: '/preferences', label: 'Update preferences' }] : [] }
        : {
            title: 'Send your scheduling preferences',
            text: prefsOpen ? 'Optional, but your advisor sees them while building your schedule.' : 'The advising deadline has passed.',
            actions: prefsOpen ? [{ to: '/preferences', label: 'Send preferences', primary: true }] : [],
          };
  }
}

/** Seven requests, all at once: the term, the profile, the preferences (these three the Home needs) and the four optional ones. */
function loadHome(signal) {
  return parallel({
    termInfo: () => readCurrentTerm(),
    profile: () => get('/profile', undefined, signal).then((r) => r.profile),
    prefs: () => get('/templates/preferences/me', undefined, signal),
    history: () => soft(get('/academic/me/history', undefined, signal)),
    slotChanges: () => soft(get('/offerings/my-slot-changes', undefined, signal)),
    extraHours: () => soft(get('/profile/my-extra-hours', { limit: 50 }, signal).then((r) => r.items ?? [])),
    notes: () => soft(get('/notifications', { limit: 2 }, signal)),
  });
}

export default function AdvisingStudentDashboard({ user }) {
  const q = useApi(loadHome, [], { cache: 'home:advising-student', ttl: 20000 });
  return (
    <PageState request={q} skeleton={<HomeSkeleton left={2} right={2} />} errorTitle="Could not load your Home">
      {(data) => <AdvisingStudentHome user={user} data={data} />}
    </PageState>
  );
}

function AdvisingStudentHome({ user, data }) {
  // the same names as before: each card's data is `<name>.data`
  const of = (value) => ({ data: value });
  const [profile, history, prefs, termInfo, slotChanges, extraHours, notes] = [data.profile, data.history, data.prefs, data.termInfo, data.slotChanges, data.extraHours, data.notes].map(of);

  const s = user?.student ?? {};
  const status = s.workflow?.status;
  const term = termInfo.data?.term ?? null;
  const advisingOpen = Boolean(termInfo.data?.advisingOpen);
  const advisingDeadline = termInfo.data?.advisingDeadline ?? term?.advisingDeadline ?? null;
  const advisorName = profile.data?.student?.assignedAdvisor?.fullName;
  const prefsSent = Boolean(prefs.data?.preferences);
  const step = currentStep(status, prefsSent);
  const unread = notes.data?.unreadCount ?? 0;

  // ---- where things stand: the 5 steps, the GPA (GUC scale: 0.7 best, 5.0 worst, probation from 3.70)
  const gpa = history.data?.student?.gpa;
  const probation = gpa != null && gpa >= PROBATION_GPA;
  const gpaFill = gpa != null ? Math.round(((GPA_WORST - Math.min(Math.max(gpa, GPA_BEST), GPA_WORST)) / (GPA_WORST - GPA_BEST)) * 100) : 0;
  const stepTone = (i) => (i < step ? 'done' : i === step ? 'review' : 'none');

  // ---- needs your attention
  const next = nextStep(status, { prefsOpen: prefs.data?.open, prefsSent, advisorName, blockingStep: s.workflow?.blockingStep });
  const pending = (slotChanges.data?.requests ?? []).filter((r) => r.status === 'pending');
  const sentTimes = pending.map((r) => Date.parse(r.createdAt)).filter((t) => !Number.isNaN(t));
  const toPay = (extraHours.data ?? []).filter((r) => r.settlementStatus === 'Awaiting Payment Choice');
  const toApprove = (extraHours.data ?? []).filter((r) => r.status === 'pending');
  const hoursOf = (r) => r.totalHours ?? (r.courses ?? []).reduce((n, c) => n + (c.creditHours ?? 0), 0);
  const due = advisingOpen && advisingDeadline ? <Due>Due {dayMonth(advisingDeadline)}</Due> : null;

  const scheduleRows = [
    step < 5 && <HomeRow key="next" to={link(next)} n={step + 1} label={`Step ${step + 1}: ${next.title}`} title={next.title} sub={next.text} right={next.actions.some((x) => x.primary) ? due : null} />,
    pending.length > 0 && (
      <HomeRow
        key="slot"
        to="/my-schedule"
        n={pending.length}
        title={pending.length === 1 ? 'Slot change waiting for your advisor' : 'Slot changes waiting for your advisor'}
        sub={pending.map((r) => `${r.course?.code ?? ''} ${slotLabel[r.slotType] ?? r.slotType}${r.note ? ` · "${r.note}"` : ''}`).join(' · ')}
        right={sentTimes.length ? <Age since={Math.min(...sentTimes)} /> : null}
      />
    ),
  ].filter(Boolean);
  const payRows = [
    ...toPay.map((r) => (
      <HomeRow key={`pay-${r._id}`} to="/my-extra-hours" n={1} title="Extra hours to pay" sub={[r.reference, `${plural(hoursOf(r), 'hour')}`, money(r.amount), 'pay now or add it to your next installment'].filter(Boolean).join(' · ')} right={due} />
    )),
    ...toApprove.map((r) => (
      <HomeRow key={`ok-${r._id}`} to="/my-extra-hours" n={1} title="Extra hours waiting for the Coordinator" sub={[r.reference, plural(hoursOf(r), 'hour'), money(r.amount), 'requested by your advisor'].filter(Boolean).join(' · ')} />
    )),
  ];
  const updateRows = unread > 0 ? [<HomeRow key="unread" to="/notifications" n={unread} title={unread === 1 ? 'Unread notification' : 'Unread notifications'} sub={(notes.data?.items ?? []).map((n) => n.title).join(' · ')} />] : [];

  const left = scheduleRows.length ? (
    <HomeGroup title="Your schedule" aside={<Chip>{step >= 5 ? 'Processed' : `Step ${step + 1} of 5`}</Chip>}>
      {scheduleRows}
    </HomeGroup>
  ) : null;
  const right =
    payRows.length || updateRows.length ? (
      <>
        <HomeGroup title="Payments">{payRows}</HomeGroup>
        <HomeGroup title="Updates">{updateRows}</HomeGroup>
      </>
    ) : null;

  return (
    <div className="cd sh">
      <StudentBand
        name={user?.fullName}
        unread={unread}
        line={
          <span>
            <b>{term ? `${term.season} ${term.academicYear}` : 'No current term'}</b>
            {advisorName ? ` · Advisor ${advisorName}` : ' · No advisor yet'}
          </span>
        }
        points={[
          { key: 'advising', label: advisingOpen ? 'Advising deadline' : 'Advising closed', date: advisingDeadline, tone: advisingOpen ? 'deadline' : 'plain' },
          { key: 'teaching', label: 'Teaching ends', date: term?.teachingEnd, tone: 'plain' },
          { key: 'end', label: 'Term ends', date: term?.termEnd, tone: 'plain' },
        ]}
      />

      <Stand
        left={{
          label: 'Your schedule',
          node: (
            <>
              <StandLine big={step >= 5 ? 'Processed' : `Step ${step + 1} of 5`} rest={step >= 5 ? '· your schedule is final' : `· ${STEPS[step].toLowerCase()}`} />
              <Bar label={step >= 5 ? 'All 5 steps done' : `Step ${step + 1} of 5: ${STEPS[step]}`} parts={STEPS.map((label, i) => ({ key: label, n: 1, tone: stepTone(i) }))} />
              <Legend items={STEPS.map((label, i) => ({ key: label, label, tone: stepTone(i) }))} />
            </>
          ),
        }}
        right={{
          label: 'GPA',
          node: (
            <>
              <StandLine big={gpa != null ? gpa.toFixed(2) : '—'} rest={gpa == null ? 'no GPA yet' : probation ? 'cumulative GPA · on probation' : 'cumulative GPA · good standing'} />
              <Bar label={gpa != null ? `GPA ${gpa.toFixed(2)} on a scale from 0.7 (best) to 5.0 (worst)` : 'No GPA yet'} parts={[{ key: 'gpa', n: gpaFill, tone: probation ? 'late' : 'teal' }, { key: 'rest', n: 100 - gpaFill, tone: 'none' }]} />
              <Legend items={[{ key: 'best', label: '0.7 best', tone: probation ? 'late' : 'teal' }, { key: 'worst', label: '5.0 worst', tone: 'none' }]} />
            </>
          ),
        }}
      />

      <Attention count={scheduleRows.length + payRows.length + updateRows.length} left={left} right={right} />
    </div>
  );
}
