import { Link } from 'react-router-dom';
import { Avatar, Card, Icon, PageHeader, StatusBadge } from '../../components/ui';
import api from '../../api/client';
import useLoad from './useLoad';
import { CardState, daysLeft } from './widgets';
import { Agenda, DateTile, LatestUpdates, TermBand, TermEndEvents, greeting, initials, shortDate } from './NormalStudentDashboard';
import './normal-dashboard.css';
import './advising-dashboard.css';

/**
 * Advising student Home: the Normal student Home's layout (term band + main panels on the left, one side panel on
 * the right, both the same height) with the advising pieces.
 *  - Term band: semester timeline with the advising deadline, schedule progress, credit hours, GPA on the GUC scale
 *  - Your schedule: the 5 steps (derived from the workflow status), the one thing to do next and what is waiting on
 *    whom (extra hours to pay or approve, slot changes the advisor must answer)
 *  - Agenda: the next 3 days with classes, once the schedule is visible to the student
 *  - Side panel: advisor, Coming up (advising deadline, end of teaching, end of term), Latest updates, Quick actions
 * Every section loads on its own (useLoad), so one failing API only affects its section.
 */

const PROBATION_GPA = 3.7; // GUC scale: 0.7 best, 5.0 worst; 3.70 or above = probation
const GPA_BEST = 0.7;
const GPA_WORST = 5.0;
const STEPS = ['Preferences sent', 'Advisor built draft', 'You review', 'Changes resolved', 'Processed'];
const money = (n) => `EGP ${Number(n ?? 0).toLocaleString('en-US')}`;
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
  const schedule = useLoad(() => api.get('/schedules/me').then((r) => r.data.data), []); // null until the student may see it
  const notes = useLoad(() => api.get('/notifications', { params: { limit: 2 } }).then((r) => r.data), []);

  const s = user?.student ?? {};
  const firstName = (user?.fullName ?? '').split(/\s+/)[0];
  const status = s.workflow?.status;
  const major = s.major === 'UNDECLARED' ? 'Undeclared' : s.major;
  const facts = [s.studentId, major && s.currentSemester ? `${major}, semester ${s.currentSemester}` : major, 'Advising student'].filter(Boolean).join(' · ');
  const prefsSent = Boolean(prefs.data?.preferences);
  const step = currentStep(status, prefsSent);
  const advisorName = profile.data?.student?.assignedAdvisor?.fullName;

  return (
    <div className="nsd">
      <div className="nsd-head">
        <span className="nsd-head__avatar" aria-hidden="true">
          {initials(user?.fullName)}
        </span>
        <PageHeader title={`${greeting(now)}, ${firstName}`} subtitle={facts} unread={notes.data?.unreadCount ?? 0} actions={status ? <StatusBadge status={status} /> : null} />
      </div>

      <div className="nsd-layout">
        <div className="nsd-main">
          <TermBand
            termInfo={termInfo}
            now={now}
            marker={termInfo.data?.advisingOpen && termInfo.data?.advisingDeadline ? { date: termInfo.data.advisingDeadline, label: 'Advising closes' } : null}
          >
            <div className="nsd-stats">
              <ScheduleStat step={step} />
              <CreditStat history={history} completedHours={s.completedHours} />
              <GpaStat history={history} />
            </div>
          </TermBand>

          <ScheduleCard
            step={step}
            status={status}
            blockingStep={s.workflow?.blockingStep}
            termName={termInfo.data?.term ? `${termInfo.data.term.season} ${termInfo.data.term.academicYear}` : ''}
            prefs={prefs}
            prefsSent={prefsSent}
            advisorName={advisorName}
            slotChanges={slotChanges}
            extraHours={extraHours}
          />

          {schedule.data && <Agenda schedule={schedule} now={now} />}
        </div>

        <Card as="aside" className="nsd-panel nsd-side" aria-label="Advisor, coming up, updates and quick actions">
          <AdvisorSection profile={profile} />
          <ComingUp termInfo={termInfo} prefsOpen={prefs.data?.open} />
          <LatestUpdates notes={notes} now={now} />
          <QuickActions prefs={prefs} wallet={s.walletBalance} processed={schedule.data?.status === 'processed'} />
        </Card>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ Term band stats */

function ScheduleStat({ step }) {
  return (
    <div className="nsd-stat">
      <span className="nsd-stat__label">Your schedule</span>
      <div className="asd-mini" aria-hidden="true">
        {STEPS.map((label, i) => (
          <span key={label} className={i < step ? 'is-done' : i === step ? 'is-current' : undefined} />
        ))}
      </div>
      <span className="nsd-stat__line">
        {step >= 5 ? (
          <strong>Processed</strong>
        ) : (
          <>
            <strong>Step {step + 1}</strong> of 5 · {STEPS[step]}
          </>
        )}
      </span>
    </div>
  );
}

function CreditStat({ history, completedHours }) {
  const current = history.data?.current ?? [];
  const hours = current.reduce((n, c) => n + (c.creditHours ?? 0), 0);
  return (
    <div className="nsd-stat">
      <span className="nsd-stat__label">Credit hours</span>
      <CardState loading={history.loading} error={history.error}>
        {current.length ? (
          <div className="nsd-hours">
            {current.map((c, i) => (
              <span key={c.courseCode} className={`nsd-hours__part tone-${(i % 5) + 1}`} style={{ flexGrow: c.creditHours || 1 }} title={`${c.courseCode} · ${c.courseName}`}>
                {String(c.courseCode).split(' ').at(-1)} · {c.creditHours}h
              </span>
            ))}
          </div>
        ) : (
          <div className="nsd-hours is-empty" />
        )}
        <span className="nsd-stat__line">
          <strong>{hours} h</strong>
          {completedHours != null && ` · ${completedHours} h overall`}
        </span>
      </CardState>
    </div>
  );
}

/** GPA on the GUC scale (0.7 best, 5.0 worst) with the probation zone (3.70 and above) marked. */
function GpaStat({ history }) {
  const gpa = history.data?.student?.gpa;
  const probation = gpa != null && gpa >= PROBATION_GPA;
  const at = (v) => `${((v - GPA_BEST) / (GPA_WORST - GPA_BEST)) * 100}%`;
  return (
    <div className="nsd-stat">
      <span className="nsd-stat__label">GPA</span>
      <CardState loading={history.loading} error={history.error}>
        <div className="asd-gpa" role="img" aria-label={gpa != null ? `GPA ${gpa.toFixed(2)} on a scale from 0.7 (best) to 5.0 (worst)` : 'No GPA yet'}>
          <span className="asd-gpa__zone" style={{ left: at(PROBATION_GPA) }} />
          {gpa != null && <span className={`asd-gpa__pin${probation ? ' is-warning' : ''}`} style={{ left: at(Math.min(Math.max(gpa, GPA_BEST), GPA_WORST)) }} />}
        </div>
        <span className="nsd-stat__line">
          <strong className={probation ? 'is-warning' : undefined}>{gpa != null ? gpa.toFixed(2) : '—'}</strong>
          {gpa != null && (probation ? ' · probation' : ' · good standing')}
        </span>
      </CardState>
    </div>
  );
}

/* ------------------------------------------------------------------ Your schedule */

function ScheduleCard({ step, status, blockingStep, termName, prefs, prefsSent, advisorName, slotChanges, extraHours }) {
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
            meta: pendingChanges.map((r) => `${r.course?.code ?? ''} ${slotLabel[r.slotType] ?? r.slotType} · sent ${shortDate(r.createdAt)}`).join(' · '),
            to: '/my-schedule',
            action: pendingChanges.length === 1 ? 'View request' : 'View requests',
          },
        ]
      : []),
  ];

  return (
    <Card className="nsd-panel asd-schedule">
      <div className="nsd-panel__head">
        <h2 className="nsd-panel__title is-big">Your schedule{termName ? ` · ${termName}` : ''}</h2>
        <Link to="/my-schedule" className="nsd-link">
          Open my schedule →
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

/* ------------------------------------------------------------------ Side panel */

function AdvisorSection({ profile }) {
  const advisor = profile.data?.student?.assignedAdvisor;
  return (
    <section className="nsd-side__section">
      <CardState loading={profile.loading} error={profile.error}>
        <div className="asd-advisor">
          {advisor ? <Avatar name={advisor.fullName} size={40} /> : <span className="asd-advisor__none" aria-hidden="true" />}
          <span className="asd-advisor__text">
            <span className="asd-advisor__role">{advisor ? 'Your advisor' : 'No advisor yet'}</span>
            <span className="asd-advisor__name">{advisor?.fullName ?? 'The coordinator will assign one'}</span>
          </span>
          {advisor?.email && (
            <a href={`mailto:${advisor.email}`} className="asd-advisor__mail" aria-label={`Email ${advisor.fullName}`}>
              <Icon name="mail" size={16} />
            </a>
          )}
        </div>
      </CardState>
    </section>
  );
}

function ComingUp({ termInfo, prefsOpen }) {
  const term = termInfo.data?.term;
  const deadline = termInfo.data?.advisingDeadline;
  const open = termInfo.data?.advisingOpen;
  const left = daysLeft(deadline);
  return (
    <section className="nsd-side__section">
      <h2 className="nsd-panel__title">Coming up</h2>
      <CardState loading={termInfo.loading} error={termInfo.error}>
        {!term ? (
          <p className="nsd-muted">No current term yet.</p>
        ) : (
          <ul className="nsd-events">
            {deadline && (
              <li className="nsd-event">
                <DateTile date={deadline} />
                <span className="nsd-event__body">
                  <span className="nsd-event__title">{open ? 'Advising deadline' : 'Advising closed'}</span>
                  <span className="nsd-event__meta">
                    {open
                      ? `After it, your schedule can't change and slot changes close. ${left <= 1 ? 'Closes today.' : `${left} days left.`}`
                      : 'Your schedule can no longer be changed this term.'}
                  </span>
                  {open && prefsOpen && (
                    <Link to="/preferences" className="nsd-link nsd-event__link">
                      Update preferences →
                    </Link>
                  )}
                </span>
              </li>
            )}
            <TermEndEvents term={term} />
          </ul>
        )}
      </CardState>
    </section>
  );
}

function QuickActions({ prefs, wallet, processed }) {
  const prefsAt = prefs.data?.preferences?.updatedAt;
  const items = [
    processed && { to: '/my-schedule', icon: 'download', label: 'Download or print my schedule' },
    processed && { to: '/my-schedule?calendar=open', icon: 'calendar', label: 'Sync to Google Calendar' },
    { to: '/preferences', icon: 'sliders', label: 'Preferences', meta: prefsAt ? `sent ${shortDate(prefsAt)}` : prefs.data?.open ? 'not sent' : '' },
    { to: '/academic-history', icon: 'grad', label: 'Academic history' },
    { to: '/my-extra-hours', icon: 'wallet', label: 'Extra hours and wallet', meta: wallet != null ? money(wallet) : '' },
  ].filter(Boolean);
  return (
    <section className="nsd-side__section">
      <h2 className="nsd-panel__title">Quick actions</h2>
      <ul className="nsd-actions">
        {items.map((a) => (
          <li key={a.label}>
            <Link to={a.to} className="nsd-action">
              <Icon name={a.icon} size={16} />
              <span>{a.label}</span>
              {a.meta && <span className="asd-action__meta">{a.meta}</span>}
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
