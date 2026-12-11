import { useEffect, useMemo, useState } from 'react';
import { Link, Navigate, useNavigate, useParams } from 'react-router-dom';
import { Badge, BackLink, Button, ConfirmDialog, Icon, NotificationBell, PageHeaderExtra, PageState, Skeleton, useToast } from '../../../components/ui';
import { parallel, useApi } from '../../../hooks';
import { errorMessage } from '../../../api/client';
import { useAuth } from '../../../context/AuthContext';
import { addDraftCourse, saveMandatoryCourses } from '../../m06-catalogue/draftScheduleApi';
import { endMeeting, fetchMeeting, fetchMeetingPlan, markMissed, saveMeetingNote } from '../meetingsApi';
import { formatDate } from '../../../utils/format';
import { elapsed, firstNameOf, possessive, useNow } from '../meetingHelpers';
import { readDraft, saveDraft, setReturn } from '../returnToMeeting';
import { LOAD, SectionTitle, TopicSection, meetingLinks } from '../components/MeetingBrief';
import RemovalRequestModal from '../components/RemovalRequestModal';
import NewExtraHoursModal from '../../m08-templates/components/NewExtraHoursModal';
import '../appointments.css';
import '../advisor-meetings.css';

const REMOVAL_TONE = { Pending: 'warning', Approved: 'success', Rejected: 'neutral' };
function removalLine(r) {
  if (r.status === 'Approved') return `Out of the term since ${formatDate(r.decidedAt ?? r.requestedAt).replace(/ \d{4}$/, '')}`;
  if (r.status === 'Rejected') return 'Rejected: the course stays in the term';
  return 'Still in the term until the Coordinator decides';
}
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
        brief: () => fetchMeeting(id, signal),
        plan: () => fetchMeetingPlan(id, signal),
      }),
    [id, reload]
  );
  const m = q.data?.brief.meeting;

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
      <PageState request={q} skeleton={<PlanSkeleton />} errorTitle="Could not open this meeting">
        {(data) => <Planner key={id} meeting={data.brief.meeting} brief={data.brief.brief} plan={data.plan} onReload={() => setReload((n) => n + 1)} />}
      </PageState>
    </>
  );
}

function Planner({ meeting, brief, plan, onReload }) {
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
  const [ticks, setTicks] = useState(saved.ticks ?? []); // the points covered so far
  const [askExtra, setAskExtra] = useState(false);
  const [extraSent, setExtraSent] = useState(saved.extraSent ?? null); // { hours, reference } sent from this meeting

  useEffect(() => saveDraft(meeting._id, { picked, sent, requested, note, extraSent, ticks }), [meeting._id, picked, sent, requested, note, extraSent, ticks]);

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

  // "Go through the points": the courses that fit, the weak-base warning, this term's removal requests and the courses that could be removed
  const bestPick = canAdd.find((c) => !c.mandatory && (c.unlocks ?? []).length > 0)?.code;
  const rows = [
    ...canAdd.map((c) => ({ key: `add:${c.code}`, label: `Add ${c.code} (${c.hours} h)`, kind: 'add', c })),
    ...(brief.highlights ?? []).filter((h) => h.key === 'load' && weak.length > 0).map((h) => ({ key: 'load', label: `${h.title} ${h.detail}`, kind: 'info', h })),
    ...plan.removals.filter((r) => r.status === 'Pending').map((r) => ({ key: `rq:${r.code}:${r.requestedAt}`, label: `Removal of ${r.code}: ${r.status}`, kind: 'request', r })),
    ...plan.removable.map((c) => ({ key: `rm:${c.code}`, label: `${c.code} may be removed`, kind: 'removable', c })),
  ];
  const covered = rows.filter((r) => ticks.includes(r.key));
  const tick = (key) => setTicks((t) => (t.includes(key) ? t.filter((k) => k !== key) : [...t, key]));
  const links = meetingLinks(meeting);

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
      await saveMeetingNote(meeting._id, { advisorNote: note, tickedPoints: covered.map((r) => r.label) });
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

  const barPct = Math.min(100, Math.round((hours / plan.allowance) * 100));

  return (
    <>
      <div className="mt-shell">
      <div className="mt-bar">
        <h1 className="mt-bar__title">Meeting with {meeting.student.fullName}</h1>
        <MeetingTimer startedAt={meeting.startedAt} minutes={Math.round((new Date(meeting.end) - new Date(meeting.start)) / 60000) || 20} />
        <span className="mt-bar__covered" aria-live="polite">
          {covered.length} of {rows.length} {rows.length === 1 ? 'point' : 'points'} covered
        </span>
        <Button className="mt-bar__missed" onClick={() => setAskMissed(true)} disabled={Boolean(busy)}>
          {first} didn’t come
        </Button>
        <Button className="mt-bar__end" onClick={finish} disabled={Boolean(busy)} loading={busy === 'end'}>
          End meeting and save
        </Button>
      </div>

      <div className="mb-cols mt-cols">
        <div className="mb-main">
          <TopicSection meeting={meeting} brief={brief} />

          <section className="mb-sec" aria-label="Points">
            <div className="mb-sec__row">
              <SectionTitle n={2}>Go through the points</SectionTitle>
              <span className="mb-muted">Tick each one you covered</span>
            </div>
            {rows.length === 0 ? (
              <p className="mb-muted">Nothing else fits this term and no removal is in play.</p>
            ) : (
              <ul className="mt-rows">
                {rows.map((r) => {
                  const on = ticks.includes(r.key);
                  return (
                    <li key={r.key} className="mt-row">
                      <input type="checkbox" checked={on} onChange={() => tick(r.key)} aria-label={`Covered: ${r.label}`} />
                      <div className="mt-row__body">
                        {r.kind === 'add' && <AddRow c={r.c} best={r.c.code === bestPick} picked={picked.includes(r.c.code)} hours={hours} maxHours={plan.maxWithExtra} />}
                        {r.kind === 'info' && (
                          <span>
                            <strong>{r.h.title}</strong> {r.h.detail}
                          </span>
                        )}
                        {r.kind === 'request' && (
                          <>
                            <span>
                              <strong>{r.r.code}</strong> removal
                            </span>
                            <span className="mb-muted">{removalLine(r.r)}</span>
                          </>
                        )}
                        {r.kind === 'removable' && (
                          <>
                            <span>
                              <strong>{r.c.code}</strong>
                              {r.c.hours != null && ` · ${r.c.hours} h`}
                            </span>
                            <span className="mb-muted">{r.c.line}</span>
                          </>
                        )}
                      </div>
                      <div className="mt-row__act" onClickCapture={r.kind === 'info' ? leave : undefined}>
                        {r.kind === 'add' &&
                          (!picked.includes(r.c.code) && hours + r.c.hours > plan.maxWithExtra ? (
                            <button type="button" className="pl-pill" disabled>
                              Too many hours
                            </button>
                          ) : (
                            <button
                              type="button"
                              className={picked.includes(r.c.code) ? 'pl-pill is-on' : 'pl-pill'}
                              aria-pressed={picked.includes(r.c.code)}
                              aria-label={picked.includes(r.c.code) ? `Take ${r.c.code} out of the plan` : `Add ${r.c.code} to the plan`}
                              onClick={() => toggle(r.c.code)}
                            >
                              {picked.includes(r.c.code) ? '✓ Added · Undo' : '+ Add to plan'}
                            </button>
                          ))}
                        {r.kind === 'info' && (
                          <Link to={links.history} className="mb-link">
                            Transcript →
                          </Link>
                        )}
                        {r.kind === 'request' &&
                          (r.r.status === 'Pending' && requested.includes(r.r.code) ? (
                            <Badge tone="warning">Requested now</Badge>
                          ) : (
                            <Badge tone={REMOVAL_TONE[r.r.status] ?? 'neutral'}>{r.r.status}</Badge>
                          ))}
                        {r.kind === 'removable' && (
                          <button type="button" className="pl-pill pl-pill--danger" onClick={() => setRemoving(r.c)}>
                            Request removal
                          </button>
                        )}
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>

          <section className="mb-sec" aria-label="Meeting note">
            <div className="mb-sec__h">
              <span className="mb-num">3</span>
              <label htmlFor="pl-note" className="mb-sec__title">
                Write what you agreed
              </label>
            </div>
            <textarea id="pl-note" className="pl-textarea" rows={3} maxLength={1000} value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. Add the first course now. Keep the hard one light and check in after midterms." />
            <span className="mb-muted">Advisors and the Coordinator only · the plan is saved with it</span>
          </section>
        </div>

        <aside className="mb-side mt-side" aria-label={`${possessive(first)} term`} aria-live="polite">
          <div className="mb-side__head">
            <h3 className="mb-label">{possessive(first)} term</h3>
            <span className="mt-hours">
              <strong>{hours}</strong> / {plan.allowance} h
              <Badge tone={LOAD[level].tone}>{LOAD[level].label}</Badge>
            </span>
          </div>
          <div className="mt-bar2" role="img" aria-label={`${hours} of ${plan.allowance} hours`}>
            <i className={hours > plan.allowance ? 'is-over' : ''} style={{ width: `${barPct}%` }} />
          </div>
          <p className="mb-muted">{why}</p>
          <ul className="mt-courses">
            {timeline.map((c) => (
              <li key={`${c.kind}:${c.code}`} className={c.kind === 'added' ? 'is-new' : ''}>
                <span>
                  {c.kind === 'added' ? '+ ' : ''}
                  {c.code}
                  {c.weakBase && <small> · weak base</small>}
                  {c.removalPending && <small> · removal pending</small>}
                </span>
                <span>{c.hours} h</span>
              </li>
            ))}
            <li className="is-free">
              <span>Free</span>
              <span>{free} h</span>
            </li>
          </ul>

          <div className="mt-extra">
            {extraOpen ? (
              <Badge tone="info">Extra hours requested · {extraOpen.hours} h</Badge>
            ) : overMax ? (
              <Badge tone="danger">Over the {plan.maxWithExtra} h limit</Badge>
            ) : extraNeeded > 0 ? (
              <Badge tone="warning">Needs {hoursWord(extraNeeded)}</Badge>
            ) : (
              <Badge tone="success">No extra hours needed</Badge>
            )}
            {extraLine && <p className="mb-muted">{extraLine}</p>}
            {canAskExtra && (
              <Button size="sm" onClick={() => setAskExtra(true)} disabled={Boolean(busy)}>
                Request {hoursWord(extraNeeded)}
              </Button>
            )}
          </div>

          <Button onClick={addToDraft} disabled={pickedCourses.length === 0 || Boolean(busy)} loading={busy === 'draft'}>
            {pickedCourses.length ? `Add ${pickedCourses.length} ${pickedCourses.length === 1 ? 'course' : 'courses'} to the draft` : 'Add to draft'}
          </Button>

          <h3 className="mb-label mt-actions__h">Quick actions</h3>
          <div className="mt-actions" onClickCapture={leave}>
            <Link to={links.draft} className="mt-action">
              Assign groups<span aria-hidden="true">›</span>
            </Link>
            <Link to={links.history} className="mt-action">
              Academic history<span aria-hidden="true">›</span>
            </Link>
            <Link to={links.requests} className="mt-action">
              Previous requests<span aria-hidden="true">›</span>
            </Link>
          </div>
        </aside>
      </div>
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

/** "04:12 of 20 min", counting up. */
function MeetingTimer({ startedAt, minutes }) {
  const now = useNow(1000);
  return (
    <span className="mt-timer">
      <i aria-hidden="true" />
      {elapsed(startedAt, now)} of {minutes} min
    </span>
  );
}

/** One course the student could add: its name, a chip for why it is safe or needed, and the brief's reason. */
function AddRow({ c, picked, best, hours, maxHours }) {
  const tooMany = !picked && hours + c.hours > maxHours;
  const unlocks = c.unlocks ?? [];
  const list = unlocks.slice(0, 3);
  const names = list.length > 1 ? `${list.slice(0, -1).join(', ')} and ${list[list.length - 1]}` : list[0];
  const why = unlocks.length ? `Prerequisite for ${names}${unlocks.length > 3 ? ` and ${unlocks.length - 3} more` : ''}. Taking it now keeps those on time.` : c.why;
  return (
    <>
      <span>
        <strong>Add {c.code}</strong> · {c.hours} h{best && ' · best pick'}
      </span>
      <span className="mt-chips">
        {c.mandatory ? <span className="mt-chip is-primary">Must take</span> : <span className="mt-chip is-success">✓ No clash</span>}
        {unlocks.length > 0 && (
          <span className="mt-chip is-neutral">
            <Icon name="lock" size={12} /> Unlocks {unlocks.length} course{unlocks.length === 1 ? '' : 's'}
          </span>
        )}
        {c.weakBase && <span className="mt-chip is-warning">Builds on a weak grade</span>}
      </span>
      <span className="mb-muted">{tooMany ? `Over the ${maxHours} h maximum, even with extra hours` : why}</span>
    </>
  );
}

function PlanSkeleton() {
  return (
    <div className="mb-page" role="status" aria-busy="true" aria-label="Loading the meeting">
      <Skeleton width="100%" height={52} radius="var(--radius-card)" />
      <div className="mb-cols">
        <div className="mb-main">
          <Skeleton width={320} height={24} />
          <Skeleton width="100%" height={200} />
        </div>
        <div className="mb-side">
          <Skeleton width="100%" height={220} />
        </div>
      </div>
    </div>
  );
}
