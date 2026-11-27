import { Icon, PageState } from '../../components/ui';
import { parallel, useApi } from '../../hooks';
import { HomeSkeleton, dayMonth, plural } from './HomeParts';
import { get, readCurrentTerm, soft } from './homeData';
import { Age, Attention, Bar, Chip, Due, HomeGroup, HomeRow, IconTile, Legend, Stand, StandLine, StudentBand } from './StudentHomeParts';
import { NextClasses } from './NormalStudentDashboard';
import { buildWeek } from '../../modules/m09-schedules/myWeek';
import './schedule-stepper.css';

/**
 * Advising student Home, in the Coordinator Home's style (StudentHomeParts):
 *  1. the teal band: welcome, the term and the advisor, the bell, the dates (advising deadline, teaching ends, term ends)
 *  2. where things stand: the schedule's 5 steps as a stepper (from the workflow status; STEPS_DESIGN switches back to
 *     the previous one-bar design) and the GPA on the GUC scale
 *  3. Needs your attention: Your schedule (the next step, slot changes waiting for the advisor) on the left;
 *     Payments (extra hours to pay or waiting for the Coordinator) and unread notifications on the right
 */

const PROBATION_GPA = 3.7; // GUC scale: 0.7 best, 5.0 worst; 3.70 or above = probation
const GPA_BEST = 0.7;
const GPA_WORST = 5.0;
const STEPS = ['Preferences sent', 'Advisor built draft', 'You review', 'Changes resolved', 'Processed'];
/**
 * How "Your schedule" shows the 5 steps under "Step x of 5":
 *  'stepper'  numbered dots on a rail (done = teal check, now = ringed number, next = grey), like the band's date timeline
 *  'bar'      the previous design: one bar of 5 teal shades + a legend
 * To go back to the previous design, set this to 'bar'. Nothing else changes.
 */
const STEPS_DESIGN = 'stepper';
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

/**
 * The 5 schedule steps as a stepper: one dot per step on a rail; the rail is teal up to the current step.
 * step: 0-4 = the current step, 5 = all done.
 */
function ScheduleStepper({ step }) {
  const last = STEPS.length - 1;
  const reached = Math.min(step, last); // the dot the teal part of the rail runs to
  return (
    <ol
      className="asd-stepper"
      style={{ '--asd-lit': `${(reached / last) * 80}%` }}
      aria-label={step > last ? 'All 5 steps done' : `Step ${step + 1} of 5: ${STEPS[step]}`}
    >
      {STEPS.map((label, i) => {
        const state = i < step ? 'done' : i === step ? 'now' : 'next';
        return (
          <li key={label} className={`asd-stepper__pt is-${state}`} aria-current={state === 'now' ? 'step' : undefined}>
            <span className="asd-stepper__dot" aria-hidden="true">
              {state === 'done' ? <Icon name="check" size={14} strokeWidth={3} /> : i + 1}
            </span>
            <span className="asd-stepper__name">{label}</span>
            <span className="asd-stepper__when">{state === 'done' ? 'Done' : state === 'now' ? 'Now' : 'Next'}</span>
          </li>
        );
      })}
    </ol>
  );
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
    schedule: () => soft(get('/schedules/me', undefined, signal).then((r) => r.data ?? null)),
    wallet: () => soft(get('/profile/wallet', { limit: 1 }, signal)),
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
  // done steps: a teal ramp (s1 lightest -> s5 full teal), so they never all look the same; the current step striped
  const stepTone = (i) => (i < step ? `s${i + 1}` : i === step ? 'current' : 'none');

  // ---- needs your attention
  const next = nextStep(status, { prefsOpen: prefs.data?.open, prefsSent, advisorName, blockingStep: s.workflow?.blockingStep });
  const pending = (slotChanges.data?.requests ?? []).filter((r) => r.status === 'pending');
  const sentTimes = pending.map((r) => Date.parse(r.createdAt)).filter((t) => !Number.isNaN(t));
  const toPay = (extraHours.data ?? []).filter((r) => r.settlementStatus === 'Awaiting Payment Choice');
  const toApprove = (extraHours.data ?? []).filter((r) => r.status === 'pending');
  const hoursOf = (r) => r.totalHours ?? (r.courses ?? []).reduce((n, c) => n + (c.creditHours ?? 0), 0);
  const due = advisingOpen && advisingDeadline ? <Due>Due {dayMonth(advisingDeadline)}</Due> : null;

  // the processed schedule (for "Your schedule is final" and Next classes)
  const week = buildWeek(data.schedule);
  const weekHours = week.courses.reduce((n, c) => n + (c.credits || 0), 0);
  const processed = step >= 5 && Boolean(data.schedule);

  const scheduleRows = [
    step < 5 && <HomeRow key="next" to={link(next)} n={step + 1} label={`Step ${step + 1}: ${next.title}`} title={next.title} sub={next.text} right={next.actions.some((x) => x.primary) ? due : null} />,
    processed && (
      <HomeRow
        key="final"
        to="/my-schedule"
        tile={<IconTile name="checkCircle" />}
        title="Your schedule is final"
        sub={`${plural(week.courses.length, 'course')} · ${weekHours} credit hours · print it, download it or sync it to your calendar`}
      />
    ),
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
  const actionable = scheduleRows.filter((r) => r.key !== 'final').length + payRows.length + (unread > 0 ? 1 : 0);

  // Payments, for information: charges added to the next installment, and the wallet (balance + the last movement)
  const deferred = (extraHours.data ?? []).filter((r) => r.settlementStatus === 'Deferred to Next Installment');
  deferred.forEach((r) =>
    payRows.push(
      <HomeRow
        key={`def-${r._id}`}
        to="/my-extra-hours"
        tile={<IconTile name="calendar" tone="plain" />}
        title="Added to your next installment"
        sub={[r.reference, plural(hoursOf(r), 'hour'), money(r.amount)].filter(Boolean).join(' · ')}
      />
    )
  );
  const walletLast = data.wallet?.items?.[0];
  if (data.wallet && (data.wallet.balance > 0 || walletLast)) {
    payRows.push(
      <HomeRow
        key="wallet"
        to="/wallet"
        tile={<IconTile name="wallet" />}
        title={`Wallet · ${money(data.wallet.balance)}`}
        sub={
          walletLast
            ? `Last: ${walletLast.description ?? (walletLast.type === 'credit' ? 'Refund' : 'Payment')} · ${walletLast.type === 'credit' ? '+' : '−'}${money(walletLast.amount)} · ${dayMonth(walletLast.createdAt)}`
            : 'Refunds land here; you can pay extra hours from it'
        }
      />
    );
  }

  // Updates: slot changes answered in the last 14 days, academic probation, unread notifications
  const answered = (slotChanges.data?.requests ?? []).filter(
    (r) => ['approved', 'rejected'].includes(r.status) && r.reviewedAt && Date.now() - new Date(r.reviewedAt).getTime() < 14 * 24 * 60 * 60 * 1000
  );
  const updateRows = [
    unread > 0 && <HomeRow key="unread" to="/notifications" n={unread} title={unread === 1 ? 'Unread notification' : 'Unread notifications'} sub={(notes.data?.items ?? []).map((n) => n.title).join(' · ')} />,
    ...answered.map((r) => (
      <HomeRow
        key={`ans-${r._id}`}
        to="/my-schedule"
        tile={<IconTile name={r.status === 'approved' ? 'checkCircle' : 'alert'} tone={r.status === 'approved' ? 'teal' : 'plain'} />}
        title={`Slot change ${r.status}: ${r.course?.code ?? ''} ${slotLabel[r.slotType] ?? r.slotType}`.trim()}
        sub={[r.responseNote || null, r.reviewedBy?.fullName ? `by ${r.reviewedBy.fullName}` : null, dayMonth(r.reviewedAt)].filter(Boolean).join(' · ')}
      />
    )),
    probation && (
      <HomeRow
        key="probation"
        to="/academic-history"
        tile={<IconTile name="alert" tone="warn" />}
        title="You are on academic probation"
        sub={`Cumulative GPA ${gpa.toFixed(2)} (3.70 or above) · your credit-hour allowance is lower this term`}
      />
    ),
  ].filter(Boolean);

  const left = (
    <>
      {scheduleRows.length > 0 && (
        <HomeGroup title="Your schedule" aside={<Chip>{step >= 5 ? 'Processed' : `Step ${step + 1} of 5`}</Chip>}>
          {scheduleRows}
        </HomeGroup>
      )}
      {/* once the schedule is final: the next classes, as on the normal student's Home */}
      {processed && <NextClasses schedule={data.schedule} />}
    </>
  );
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
              {STEPS_DESIGN === 'stepper' ? (
                <ScheduleStepper step={step} />
              ) : (
                <>
                  {/* the previous design (STEPS_DESIGN = 'bar') */}
                  <Bar label={step >= 5 ? 'All 5 steps done' : `Step ${step + 1} of 5: ${STEPS[step]}`} parts={STEPS.map((label, i) => ({ key: label, n: 1, tone: stepTone(i) }))} />
                  <Legend items={STEPS.map((label, i) => ({ key: label, label, tone: stepTone(i) }))} />
                </>
              )}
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

      {/* the count is what needs the student; the informational rows (final schedule, installment, wallet, answers) aren't counted */}
      <Attention count={actionable} left={scheduleRows.length || processed ? left : null} right={right} />
    </div>
  );
}
