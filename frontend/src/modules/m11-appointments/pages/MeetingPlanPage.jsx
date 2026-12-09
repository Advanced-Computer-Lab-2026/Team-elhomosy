import { useEffect, useMemo, useState } from 'react';
import { Navigate, useNavigate, useParams } from 'react-router-dom';
import { Badge, BackLink, Button, ConfirmDialog, NotificationBell, PageHeaderExtra, PageState, Skeleton, useToast } from '../../../components/ui';
import { parallel, useApi } from '../../../hooks';
import { errorMessage } from '../../../api/client';
import { useAuth } from '../../../context/AuthContext';
import { addDraftCourse, saveMandatoryCourses } from '../../m06-catalogue/draftScheduleApi';
import { endMeeting, fetchMeeting, fetchMeetingPlan, markMissed } from '../meetingsApi';
import { elapsed, firstNameOf, possessive, useNow } from '../meetingHelpers';
import { readDraft, saveDraft, setReturn } from '../returnToMeeting';
import PlanTimeline from '../components/PlanTimeline';
import PlanLists from '../components/PlanLists';
import RemovalRequestModal from '../components/RemovalRequestModal';
import NewExtraHoursModal from '../../m08-templates/components/NewExtraHoursModal';
import '../appointments.css';
import '../advisor-meetings.css';

const LOAD = { light: { label: 'Light', tone: 'success' }, balanced: { label: 'Balanced', tone: 'info' }, heavy: { label: 'Heavy', tone: 'warning' } };
const hoursWord = (n) => `${n} extra ${n === 1 ? 'hour' : 'hours'}`;

/** Req 83's limit for this student, in one grey line (the numbers and reason come from Module 8's limitsFor). */
function extraLimitLine(first, limit, onProbation) {
  if (onProbation) return `${first} is on probation, so extra hours can't be requested`;
  if (!limit) return '';
  const why = limit.graduatingWithinYear ? 'graduating within a year' : 'not graduating within a year';
  if (limit.maxExtra === 0) return `${first} can't have extra hours (${why})`;
  const used = limit.alreadyRequested > 0 ? ` · ${limit.alreadyRequested} already requested` : '';
  return `${first} can have at most ${hoursWord(limit.maxExtra)} (${why})${used}`;
}

const list = (items) => (items.length <= 1 ? items.join('') : `${items.slice(0, -1).join(', ')} and ${items.at(-1)}`);

/** The same rule as the backend (services/meetingPlan.js); the numbers come from the API's loadRule. */
function loadOf(hours, weakCount, rule) {
  const effort = hours + rule.weakExtra * weakCount;
  return { effort, level: effort >= rule.heavyFrom ? 'heavy' : effort >= rule.balancedFrom ? 'balanced' : 'light' };
}

/**
 * /appointments/meetings/:id/plan: the meeting itself, "Plan <name>'s term together" (the meeting's advisor).
 * A plan only: the draft changes when the advisor clicks "Add N courses to the draft". Removal requests go to the
 * Coordinator through Module 10. "End meeting & save" closes the meeting as met with the note and the plan.
 * What is picked and typed survives leaving for the draft and coming back (sessionStorage, this tab only).
 */
export default function MeetingPlanPage() {
  const { id } = useParams();
  const { user } = useAuth();
  const [reload, setReload] = useState(0);
  const q = useApi(
    (signal) =>
      parallel({
        meeting: () => fetchMeeting(id, signal).then((d) => d.meeting),
        plan: () => fetchMeetingPlan(id, signal),
      }),
    [id, reload]
  );
  const m = q.data?.meeting;

  // only the advisor plans an open, started meeting; everyone else reads the meeting page
  if (user?.role !== 'advisor') return <Navigate to={`/appointments/meetings/${id}`} replace />;
  if (m && (m.status !== 'booked' || !m.startedAt)) return <Navigate to={`/appointments/meetings/${id}`} replace />;

  return (
    <>
      <div className="pl-top">
        <BackLink to={`/appointments/meetings/${id}`} label="Student Brief" />
        <span className="ot-row" style={{ gap: 'var(--space-2)', flexWrap: 'nowrap' }}>
          <PageHeaderExtra />
          <NotificationBell />
        </span>
      </div>
      <h1 className="ot-sr-only">{m ? `Meeting with ${m.student.fullName}` : 'Meeting'}</h1>
      <PageState request={q} skeleton={<PlanSkeleton />} errorTitle="Could not open this meeting">
        {(data) => <Planner key={id} meeting={data.meeting} plan={data.plan} onReload={() => setReload((n) => n + 1)} />}
      </PageState>
    </>
  );
}

function Planner({ meeting, plan, onReload }) {
  const navigate = useNavigate();
  const toast = useToast();
  const { user } = useAuth();
  const first = firstNameOf(meeting.student.fullName);
  const saved = readDraft(meeting._id) ?? {};
  const [picked, setPicked] = useState(saved.picked ?? []);
  const [sent, setSent] = useState(saved.sent ?? []);
  const [requested, setRequested] = useState(saved.requested ?? []);
  const [note, setNote] = useState(saved.note ?? meeting.advisorNote ?? '');
  const [removing, setRemoving] = useState(null);
  const [askMissed, setAskMissed] = useState(false);
  const [busy, setBusy] = useState('');
  const [askExtra, setAskExtra] = useState(false);
  const [extraSent, setExtraSent] = useState(saved.extraSent ?? null); // { hours, reference } sent from this meeting

  useEffect(() => saveDraft(meeting._id, { picked, sent, requested, note, extraSent }), [meeting._id, picked, sent, requested, note, extraSent]);

  // a course that reached the draft is no longer "picked"
  const inDraft = useMemo(() => new Set(plan.draftCourses.map((c) => c.code)), [plan.draftCourses]);
  const canAdd = plan.canAdd.filter((c) => !inDraft.has(c.code));
  const pickedCourses = canAdd.filter((c) => picked.includes(c.code));
  const pendingRemoval = new Set(plan.removals.filter((r) => r.status === 'Pending').map((r) => r.code));
  const timeline = [
    ...plan.draftCourses.map((c) => ({ code: c.code, hours: c.hours, kind: 'draft', weakBase: c.weakBase, removalPending: pendingRemoval.has(c.code) })),
    ...pickedCourses.map((c) => ({ code: c.code, hours: c.hours, kind: 'added', weakBase: c.weakBase, removalPending: false })),
  ];
  const hours = timeline.reduce((n, c) => n + c.hours, 0);
  const weak = timeline.filter((c) => c.weakBase);
  const { effort, level } = loadOf(hours, weak.length, plan.loadRule);
  const extraNeeded = Math.max(0, hours - plan.allowance);
  const overMax = hours > plan.maxWithExtra;
  const free = Math.max(0, plan.allowance - hours);
  // extra hours (Module 8, req 83): one request at a time; the one sent from here, or one already waiting
  const extraOpen = extraSent ?? plan.extraPending;
  const canAskExtra = extraNeeded > 0 && !overMax && !extraOpen && !plan.onProbation && (plan.extraLimit?.maxExtra ?? 0) > 0;
  const extraLine = extraOpen
    ? extraSent
      ? 'Sent with the added courses · the Coordinator decides'
      : `${extraOpen.reference ?? 'A request'} is already waiting · the Coordinator decides`
    : extraNeeded > 0 || overMax
      ? extraLimitLine(first, plan.extraLimit, plan.onProbation)
      : '';
  // the courses added in this meeting (picked now, or already sent to the draft from here)
  const sentIds = plan.draftCourses.filter((c) => sent.includes(c.code)).map((c) => String(c.courseId));
  const extraCourseIds = [...pickedCourses.map((c) => String(c.courseId)), ...sentIds];

  const why = weak.length
    ? `${list(weak.map((c) => c.code))} ${weak.length === 1 ? 'builds' : 'build'} on a weak grade, so ${weak.length === 1 ? 'it counts' : 'they count'} ${plan.loadRule.weakExtra * weak.length} h heavier: effort ${effort} h.`
    : `Effort ${effort} h: no course builds on a weak grade. Light under ${plan.loadRule.balancedFrom} h, heavy from ${plan.loadRule.heavyFrom} h.`;

  const toggle = (code) => setPicked((p) => (p.includes(code) ? p.filter((c) => c !== code) : [...p, code]));
  const leave = () => setReturn({ meetingId: meeting._id, name: meeting.student.fullName, userId: user?._id, plan: true });

  // "Add N courses to the draft": mandatory ones through req 63, the others one by one through req 71
  const addToDraft = async () => {
    const codes = pickedCourses.map((c) => c.code);
    const openDraft = () => {
      leave();
      navigate(`/advising-scheduling/${meeting.student._id}/courses?add=${encodeURIComponent(codes.join(','))}`, { state: { preselect: codes } });
    };
    if (!plan.hasDraft || plan.draftStatus !== 'draft') return openDraft();

    setBusy('draft');
    const added = [];
    const failed = [];
    const mandatory = pickedCourses.filter((c) => c.mandatory);
    if (mandatory.length) {
      const ids = [...plan.draftCourses.filter((c) => c.mandatory).map((c) => c.courseId), ...mandatory.map((c) => c.courseId)];
      try {
        await saveMandatoryCourses(meeting.student._id, ids);
        added.push(...mandatory.map((c) => c.code));
      } catch (err) {
        failed.push(...mandatory.map((c) => ({ code: c.code, why: errorMessage(err) })));
      }
    }
    for (const c of pickedCourses.filter((x) => !x.mandatory)) {
      try {
        await addDraftCourse(meeting.student._id, c.courseId);
        added.push(c.code);
      } catch (err) {
        failed.push({ code: c.code, why: errorMessage(err) });
      }
    }
    setBusy('');
    if (added.length === 0) {
      toast(`Nothing fit in the draft (${failed[0]?.why ?? 'unknown reason'}). Opening the draft to place ${codes.length === 1 ? 'it' : 'them'}.`, { tone: 'danger', duration: 7000 });
      return openDraft();
    }
    setSent((s) => [...new Set([...s, ...added])]);
    setPicked((p) => p.filter((c) => !added.includes(c)));
    toast(`${list(added)} added to ${possessive(first)} draft`);
    if (failed.length) toast(`${list(failed.map((f) => f.code))} could not be added: ${failed[0].why}`, { tone: 'danger', duration: 7000 });
    onReload();
  };

  const finish = async () => {
    setBusy('end');
    try {
      await endMeeting(meeting._id, {
        advisorNote: note,
        plan: { addedToDraft: sent, agreed: pickedCourses.map((c) => c.code), removalsRequested: requested, hours, weakCount: weak.length },
      });
      saveDraft(meeting._id, null);
      setReturn(null);
      toast(`Meeting with ${meeting.student.fullName} saved`);
      navigate('/appointments');
    } catch (err) {
      toast(errorMessage(err), { tone: 'danger' });
      setBusy('');
    }
  };

  const missed = async () => {
    setBusy('missed');
    try {
      await markMissed(meeting._id);
      saveDraft(meeting._id, null);
      setReturn(null);
      toast(`Marked as missed: ${meeting.student.fullName}`);
      navigate('/appointments');
    } catch (err) {
      toast(errorMessage(err), { tone: 'danger' });
      setBusy('');
      setAskMissed(false);
    }
  };

  return (
    <>
      <div className="pl-surface">
        <div className="pl-body">
          <div className="pl-head">
            <div>
              <div className="pl-titlerow">
                <h2 className="pl-title">Plan {possessive(first)} term together</h2>
                <MeetingTimer startedAt={meeting.startedAt} />
              </div>
              <p className="pl-muted">A plan only: {possessive(first)} draft changes when you click “Add to draft”.</p>
            </div>
            <div className="pl-head__side" aria-live="polite">
              <div className="pl-head__tags">
                <Badge tone={LOAD[level].tone}>{LOAD[level].label}</Badge>
                {extraOpen ? (
                  <Badge tone="info">Extra hours requested · {extraOpen.hours} h</Badge>
                ) : overMax ? (
                  <Badge tone="danger">Over the {plan.maxWithExtra} h limit</Badge>
                ) : extraNeeded > 0 ? (
                  <Badge tone="warning">Needs {hoursWord(extraNeeded)}</Badge>
                ) : (
                  <Badge tone="success">No extra hours needed</Badge>
                )}
                {canAskExtra && (
                  <button type="button" className="pl-pill pl-pill--warning" onClick={() => setAskExtra(true)} disabled={Boolean(busy)}>
                    Request {hoursWord(extraNeeded)}
                  </button>
                )}
              </div>
              {extraLine && <p className="pl-head__line">{extraLine}</p>}
            </div>
          </div>

          <div className="pl-tlhead">
            <p className="pl-total">
              <strong>{hours} h</strong> of {plan.allowance} h · {free} h free
            </p>
            <p className="pl-why">{why}</p>
          </div>
          <PlanTimeline courses={timeline} allowance={plan.allowance} maxWithExtra={plan.maxWithExtra} onTakeOut={toggle} />

          <PlanLists
            canAdd={canAdd}
            picked={picked}
            onToggle={toggle}
            removals={plan.removals}
            removable={plan.removable}
            requestedNow={requested}
            onRequest={setRemoving}
            hours={hours}
            maxHours={plan.maxWithExtra}
            requestsLink={`/removal-requests${meeting.details?.studentId ? `?search=${encodeURIComponent(meeting.details.studentId)}` : ''}`}
          />

          <div className="ot-field pl-note">
            <label htmlFor="pl-note">Meeting note</label>
            <textarea id="pl-note" className="pl-textarea" rows={2} maxLength={1000} value={note} onChange={(e) => setNote(e.target.value)} placeholder="What you agreed" />
            <span className="pl-hint">Advisors and the Coordinator only · the plan is saved with it</span>
          </div>
        </div>

        <footer className="pl-foot">
          <Button className="mp-btn-danger-outline" onClick={() => setAskMissed(true)} disabled={Boolean(busy)}>
            {first} didn’t come
          </Button>
          <span className="pl-foot__right">
            <Button onClick={addToDraft} disabled={pickedCourses.length === 0 || Boolean(busy)} loading={busy === 'draft'}>
              {pickedCourses.length ? `Add ${pickedCourses.length} ${pickedCourses.length === 1 ? 'course' : 'courses'} to the draft` : 'Add to draft'}
            </Button>
            <Button variant="primary" icon="check" onClick={finish} disabled={Boolean(busy)} loading={busy === 'end'}>
              End meeting & save
            </Button>
          </span>
        </footer>
      </div>

      <RemovalRequestModal
        course={removing}
        studentId={meeting.student._id}
        onClose={() => setRemoving(null)}
        onSent={(code) => {
          setRemoving(null);
          setRequested((r) => [...new Set([...r, code])]);
          toast(`Removal of ${code} sent to the Coordinator`);
          onReload();
        }}
      />
      <NewExtraHoursModal
        open={askExtra}
        studentId={String(meeting.student._id)}
        preselectCourseIds={extraCourseIds}
        onClose={() => setAskExtra(false)}
        onCreated={(created) => {
          setAskExtra(false);
          const sentHours = (created?.courses ?? []).reduce((n, c) => n + (c.creditHours || 0), 0) || extraNeeded;
          setExtraSent({ hours: sentHours, reference: created?.reference ?? null });
          toast('Extra hours requested · waiting for the Coordinator');
          onReload();
        }}
      />
      <ConfirmDialog open={askMissed} onClose={() => setAskMissed(false)} onConfirm={missed} loading={busy === 'missed'} title="Mark as missed?" confirmLabel="Mark as missed">
        {first} did not come to this meeting. The meeting closes as missed and nothing from this plan is saved.
      </ConfirmDialog>
    </>
  );
}

/** "In meeting · 12:04", counting up. */
function MeetingTimer({ startedAt }) {
  const now = useNow(1000);
  return <Badge tone="success">In meeting · {elapsed(startedAt, now)}</Badge>;
}

function PlanSkeleton() {
  return (
    <div className="pl-surface" role="status" aria-busy="true" aria-label="Loading the meeting">
      <div className="pl-body">
        <Skeleton width={360} height={28} />
        <Skeleton width="60%" height={14} />
        <Skeleton width="100%" height={64} radius="var(--radius-control)" />
        <Skeleton width="100%" height={200} radius="var(--radius-card)" />
      </div>
    </div>
  );
}
