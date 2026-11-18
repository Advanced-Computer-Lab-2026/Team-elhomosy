import { Link } from 'react-router-dom';
import { Avatar, Card, Icon, PageHeader, StatusBadge, Tag } from '../../components/ui';
import api from '../../api/client';
import useLoad from './useLoad';
import { CardState, daysLeft } from './widgets';
import { dateLine, greeting } from './NormalStudentDashboard';
import './normal-dashboard.css';
import './advising-dashboard.css';

/**
 * Advising student Home: the Normal student Home's layout (big card left, side column right) with the advising pieces.
 *  - Your schedule: where the schedule is (5 steps, derived from the workflow status), the one thing to do next and
 *    what is waiting on whom (extra hours to pay or approve, slot changes the advisor must answer)
 *  - Advising deadline (dark card, like Normal's swap card), This term (courses, hours, GPA), advisor + quick actions
 * Every card loads on its own (useLoad), so one failing API only affects its card.
 */

const PROBATION_GPA = 3.7; // GUC scale: 0.7 best, 5.0 worst; 3.70 or above = probation
const STEPS = ['Preferences sent', 'Advisor built draft', 'You review', 'Changes resolved', 'Processed'];
const money = (n) => `EGP ${Number(n ?? 0).toLocaleString('en-US')}`;
const shortDate = (d) => (d ? new Date(d).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }) : '');
const slotLabel = { lecture: 'lecture', tutorial: 'tutorial', lab: 'lab' };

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

export default function AdvisingStudentDashboard({ user }) {
  const now = new Date();
  const profile = useLoad(() => api.get('/profile').then((r) => r.data.profile), []);
  const history = useLoad(() => api.get('/academic/me/history').then((r) => r.data), []);
  const prefs = useLoad(() => api.get('/templates/preferences/me').then((r) => r.data), []);
  const termInfo = useLoad(() => api.get('/catalogue/terms/current').then((r) => r.data), []);
  const slotChanges = useLoad(() => api.get('/offerings/my-slot-changes').then((r) => r.data), []);
  const extraHours = useLoad(() => api.get('/profile/my-extra-hours', { params: { limit: 50 } }).then((r) => r.data.items ?? []), []);
  const unread = useLoad(() => api.get('/notifications/unread-count').then((r) => r.data.unreadCount ?? 0), []);

  const s = user?.student ?? {};
  const firstName = (user?.fullName ?? '').split(/\s+/)[0];
  const status = s.workflow?.status;
  const major = s.major === 'UNDECLARED' ? 'Undeclared' : s.major;

  return (
    <div className="nsd">
      <PageHeader
        title={`${greeting(now)}, ${firstName}`}
        subtitle={dateLine(now, termInfo.data?.term)}
        unread={unread.data ?? 0}
        actions={
          <div className="nsd-head__chips">
            {status && <StatusBadge status={status} />}
            {s.currentSemester && <Tag>{`Semester ${s.currentSemester}${major ? ` · ${major}` : ''}`}</Tag>}
          </div>
        }
      />

      <div className="nsd-grid asd-grid">
        <ScheduleCard
          status={status}
          blockingStep={s.workflow?.blockingStep}
          termName={termInfo.data?.term ? `${termInfo.data.term.season} ${termInfo.data.term.academicYear}` : ''}
          prefs={prefs}
          advisorName={profile.data?.student?.assignedAdvisor?.fullName}
          slotChanges={slotChanges}
          extraHours={extraHours}
        />
        <div className="nsd-side">
          <DeadlineCard termInfo={termInfo} prefsOpen={prefs.data?.open} />
          <TermStats history={history} />
          <AdvisorAndActions profile={profile} prefs={prefs} unread={unread.data} wallet={s.walletBalance} />
        </div>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ Your schedule (the big card) */

function ScheduleCard({ status, blockingStep, termName, prefs, advisorName, slotChanges, extraHours }) {
  const prefsSent = Boolean(prefs.data?.preferences);
  const step = currentStep(status, prefsSent);
  const next = nextStep(status, { prefsOpen: prefs.data?.open, prefsSent, advisorName, blockingStep });

  // What is waiting on whom (only rows that have something in them)
  const pendingChanges = (slotChanges.data?.requests ?? []).filter((r) => r.status === 'pending');
  const toPay = (extraHours.data ?? []).filter((r) => r.settlementStatus === 'Awaiting Payment Choice');
  const toApprove = (extraHours.data ?? []).filter((r) => r.status === 'pending');
  const hoursOf = (r) => r.totalHours ?? (r.courses ?? []).reduce((n, c) => n + (c.creditHours ?? 0), 0);
  const rows = [
    ...toPay.map((r) => ({
      key: `pay-${r._id}`,
      who: 'Waiting on you',
      tone: 'is-you',
      title: `Pay for ${hoursOf(r)} extra ${hoursOf(r) === 1 ? 'hour' : 'hours'}`,
      meta: `${money(r.amount)} · approved by the Coordinator · pay now or add it to your next installment`,
      to: '/my-extra-hours',
      action: 'Choose payment',
    })),
    ...toApprove.map((r) => ({
      key: `approve-${r._id}`,
      who: 'Waiting on Coordinator',
      title: `${hoursOf(r)} extra ${hoursOf(r) === 1 ? 'hour' : 'hours'} to approve`,
      meta: `${money(r.amount)} · requested by your advisor`,
      to: '/my-extra-hours',
      action: 'View',
    })),
    ...(pendingChanges.length
      ? [
          {
            key: 'slot-changes',
            who: 'Waiting on advisor',
            title: `${pendingChanges.length} slot ${pendingChanges.length === 1 ? 'change' : 'changes'} pending`,
            meta: pendingChanges
              .map((r) => `${r.course?.code ?? ''} ${slotLabel[r.slotType] ?? r.slotType} · sent ${shortDate(r.createdAt)}`)
              .join(' · '),
            to: '/my-schedule',
            action: pendingChanges.length === 1 ? 'View request' : 'View requests',
          },
        ]
      : []),
  ];

  return (
    <Card className="nsd-card asd-schedule">
      <div className="nsd-card__head">
        <h2 className="nsd-card__title">Your schedule{termName ? ` · ${termName}` : ''}</h2>
        <Link to="/my-schedule" className="nsd-link">
          Open my schedule
        </Link>
      </div>

      <ol className="asd-steps" aria-label="Where your schedule is">
        {STEPS.map((label, i) => (
          <li key={label} className={i < step ? 'is-done' : i === step ? 'is-current' : undefined} aria-current={i === step ? 'step' : undefined}>
            <span className="asd-steps__bar" aria-hidden="true" />
            <span className="asd-steps__label">{label}</span>
          </li>
        ))}
      </ol>

      <div className="asd-next">
        <div className="asd-next__text">
          <span className="asd-next__eyebrow">{step >= 5 ? 'All done' : 'Your next step'}</span>
          <span className="asd-next__title">{next.title}</span>
          <span className="asd-next__body">{next.text}</span>
        </div>
        {next.actions.length > 0 && (
          <div className="asd-next__actions">
            {next.actions.map((a) => (
              <Link key={a.label} to={a.to} className={`asd-btn${a.primary ? ' is-primary' : ''}`}>
                {a.label}
              </Link>
            ))}
          </div>
        )}
      </div>

      {rows.length > 0 && (
        <ul className="asd-waiting">
          {rows.map((r) => (
            <li key={r.key}>
              <span className={`asd-waiting__who${r.tone ? ` ${r.tone}` : ''}`}>{r.who}</span>
              <span className="asd-waiting__body">
                <span className="asd-waiting__title">{r.title}</span>
                <span className="asd-waiting__meta">{r.meta}</span>
              </span>
              <Link to={r.to} className="nsd-link">
                {r.action}
              </Link>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

/* ------------------------------------------------------------------ Advising deadline (the dark card) */

function DeadlineCard({ termInfo, prefsOpen }) {
  const deadline = termInfo.data?.advisingDeadline;
  const open = termInfo.data?.advisingOpen;
  const left = daysLeft(deadline);
  return (
    <div className="nsd-swap">
      <div className="nsd-swap__top">
        <span className="nsd-swap__eyebrow">Advising deadline</span>
        {deadline && <span className="nsd-swap__pill">{open ? `Closes ${shortDate(deadline)}` : `Closed ${shortDate(deadline)}`}</span>}
      </div>
      <CardState loading={termInfo.loading} error={termInfo.error}>
        <p className="nsd-swap__big">{!deadline ? 'No advising deadline' : !open ? 'Advising closed' : left <= 1 ? 'Closes today' : `${left} days left`}</p>
        <p className="nsd-swap__text">
          {open ? "After it, your schedule can't change and slot changes close." : 'Your schedule can no longer be changed this term.'}
        </p>
        {open && prefsOpen && (
          <div className="nsd-swap__actions">
            <Link to="/preferences" className="nsd-swap__btn">
              Update preferences
            </Link>
          </div>
        )}
      </CardState>
    </div>
  );
}

/* ------------------------------------------------------------------ This term */

function TermStats({ history }) {
  const current = history.data?.current ?? [];
  const hours = current.reduce((n, c) => n + (c.creditHours ?? 0), 0);
  const gpa = history.data?.student?.gpa;
  const probation = gpa != null && gpa >= PROBATION_GPA;
  return (
    <Card className="nsd-card">
      <div className="nsd-card__head">
        <h2 className="nsd-card__title">This term</h2>
        <Link to="/academic-history" className="nsd-link">
          Academic record
        </Link>
      </div>
      <CardState loading={history.loading} error={history.error}>
        <div className="nsd-stats">
          <Stat value={current.length} label={current.length === 1 ? 'course' : 'courses'} />
          <Stat value={`${hours} h`} label="credit hours" />
          <Stat value={gpa != null ? gpa.toFixed(2) : '—'} label={gpa == null ? 'GPA' : probation ? 'GPA · probation' : 'GPA · good standing'} tone={probation ? 'is-warning' : undefined} />
        </div>
      </CardState>
    </Card>
  );
}

function Stat({ value, label, tone }) {
  return (
    <div className="nsd-stat">
      <span className={`nsd-stat__value${tone ? ` ${tone}` : ''}`}>{value}</span>
      <span className="nsd-stat__label">{label}</span>
    </div>
  );
}

/* ------------------------------------------------------------------ Advisor + quick actions */

function AdvisorAndActions({ profile, prefs, unread, wallet }) {
  const advisor = profile.data?.student?.assignedAdvisor;
  const prefsAt = prefs.data?.preferences?.updatedAt;
  const items = [
    { to: '/preferences', icon: 'sliders', label: 'Preferences', meta: prefsAt ? `sent ${shortDate(prefsAt)}` : prefs.data?.open ? 'not sent' : '' },
    { to: '/academic-history', icon: 'grad', label: 'Academic history and transcript' },
    { to: '/my-extra-hours', icon: 'wallet', label: 'Extra hours and wallet', meta: wallet != null ? money(wallet) : '' },
    { to: '/notifications', icon: 'bell', label: unread ? `${unread} unread notification${unread === 1 ? '' : 's'}` : 'No unread notifications' },
  ];
  return (
    <Card className="nsd-card">
      <CardState loading={profile.loading} error={profile.error}>
        <div className="asd-advisor">
          {advisor ? <Avatar name={advisor.fullName} size={38} /> : <span className="asd-advisor__none" aria-hidden="true" />}
          <span className="asd-advisor__text">
            <span className="asd-advisor__name">{advisor?.fullName ?? 'No advisor yet'}</span>
            <span className="asd-advisor__role">{advisor ? 'Your advisor' : 'The coordinator will assign one'}</span>
          </span>
          {advisor?.email && (
            <a href={`mailto:${advisor.email}`} className="nsd-link">
              Email
            </a>
          )}
        </div>
      </CardState>
      <h2 className="nsd-card__title">Quick actions</h2>
      <ul className="nsd-actions asd-actions">
        {items.map((a) => (
          <li key={a.label}>
            <Link to={a.to} className="nsd-action">
              <Icon name={a.icon} size={16} />
              <span>{a.label}</span>
              <span className="asd-action__meta">{a.meta}</span>
              <Icon name="chevRight" size={14} />
            </Link>
          </li>
        ))}
      </ul>
    </Card>
  );
}
