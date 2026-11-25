import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Alert, Button, ConfirmDialog, EmptyState, Icon, useToast } from '../../../components/ui';
import { errorMessage } from '../../../api/client.js';
import { addDraftCourse, createDraftSchedule, removeDraftCourse, saveDraftSchedule, saveMandatoryCourses } from '../draftScheduleApi.js';
import { JourneyFooter, LockedNotice, useEditGuard } from '../../m05-advisors/journey/JourneyParts';
import { formatFull } from '../termUtils.js';
import { fetchMandatoryCandidates } from '../../m10-academic/api';
import { fetchExtraHoursOptions, fetchExtraHoursRequests, withdrawExtraHoursRequest } from '../../m08-templates/api';
import RemovalRequestModal from './RemovalRequestModal';
import ExtraHoursDrawer from './ExtraHoursDrawer';
import '../choose-courses.css';

// Database value -> label used by StatusBadge (its colours live in config/statusTones.js)
const STATUS_LABELS = { draft: 'Draft', ready_for_review: 'Ready for Student Review', processed: 'Processed' };
const TYPE_LABELS = { core: 'Core', elective: 'Elective', huma: 'Humanities' };
const savedAt = (d) => new Date(d).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

/**
 * MODULE 6, reqs 62-63 + 70-74 (advisors + coordinator): step 1 "Choose courses" of an advising student's schedule
 * (/advising-students/:id/schedule/courses; the header and stepper come from the journey, ScheduleJourney).
 *   card      credit hours "12 of 26 · 14 left" (req 73) · two lists: "In this draft" (mandatory ones locked, req 63;
 *             the others with Remove, req 72) and "You can add" (reqs 70-71; a course that doesn't fit says why in
 *             the row) · the student's preferences open from the journey header (req 58)
 *   requests  in context (Advisor): "Request removal" on a mandatory course (req 64), "Request extra hours" when a
 *             course doesn't fit (req 83, a drawer); courses waiting for extra hours (not counted, not in step 2 until
 *             paid or deferred, reqs 87/91/92, withdraw while pending: req 96); one "Requests: …" row at the top
 *   footer    "Saved 00:50" · Save draft (req 74: records what is still missing, then back to the student) · Next
 * Adding / removing shows at once and saves with the same calls as before; a failed save is rolled back with the
 * server's message. Once the schedule is not a draft, everything is read-only and one alert says why.
 * data / setData / reload: the journey's draft-schedule response; links: the three step pages.
 */
export default function ChooseCoursesStep({ data, setData, reload: load, studentId, isCoordinator, links }) {
  const toast = useToast();
  const navigate = useNavigate();
  const guard = useEditGuard(); // a coordinator is asked once before changing an advisor's draft

  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState('');
  const [busyId, setBusyId] = useState(null); // the course being added / removed
  const [rowError, setRowError] = useState(null); // { title, text }
  const [saving, setSaving] = useState(false);
  const isAdvisor = !isCoordinator;
  // this student's requests (reqs 64, 83): removal state per mandatory course, extra-hours requests, the options
  const [removals, setRemovals] = useState(new Map()); // course code -> { status, coordinatorNotes }
  const [ehRequests, setEhRequests] = useState([]);
  const [ehOptions, setEhOptions] = useState(null);
  const [removing, setRemoving] = useState(null); // the mandatory course in the removal pop-up
  const [ehOpen, setEhOpen] = useState(null); // the code clicked ("Request extra hours")
  const [toWithdraw, setToWithdraw] = useState(null);
  const sid = data.student?.student?.studentId;
  const loadRequests = useCallback(() => {
    fetchMandatoryCandidates(studentId)
      .then((d) => setRemovals(new Map((d.items ?? []).filter((c) => c.removal).map((c) => [c.courseCode, c.removal]))))
      .catch(() => {});
    if (sid) {
      fetchExtraHoursRequests(`search=${encodeURIComponent(sid)}&limit=100`)
        .then((d) => setEhRequests((d.items ?? []).filter((r) => String(r.student?._id) === String(studentId))))
        .catch(() => {});
    }
    if (isAdvisor) {
      fetchExtraHoursOptions(studentId)
        .then(setEhOptions)
        .catch(() => setEhOptions(null));
    }
  }, [studentId, sid, isAdvisor]);
  useEffect(() => {
    loadRequests();
  }, [loadRequests]);
  const [saveError, setSaveError] = useState('');

  const student = data.student;
  const { term, schedule, canCreate, credit } = data;
  const entries = schedule?.entries ?? [];
  const isDraft = schedule?.status === 'draft';

  const limit = credit?.limit ?? 0;
  const used = credit?.usedHours ?? 0;
  const left = limit - used;

  // ---------------------------------------------------------------- two lists (each course in ONE of them)
  const mandatory = data.mandatoryCourses ?? [];
  const mandatoryById = new Map(mandatory.map((c) => [String(c.courseId), c]));
  const eligibleById = new Map((data.eligibleCourses ?? []).map((c) => [String(c.courseId), c]));
  const inDraftIds = new Set(entries.map((e) => String(e.course?._id)));
  const typeTag = (c) => (c ? `${TYPE_LABELS[c.courseType] ?? c.courseType} · semester ${c.semester}` : '');
  const mandatoryTag = (m) => `Mandatory · ${m.reason} ${m.whenLabel}`;

  // In this draft: mandatory first, then the rest
  const draftRows = entries
    .map((e) => {
      const id = String(e.course?._id);
      const m = mandatoryById.get(id);
      return { id, entry: e, code: e.course.code, name: e.course.name, hours: e.course.creditHours ?? 0, mandatory: Boolean(e.isMandatory || m), tag: m ? mandatoryTag(m) : typeTag(eligibleById.get(id)) };
    })
    .sort((a, b) => Number(b.mandatory) - Number(a.mandatory));
  // mandatory courses that can't be in the draft this term (not offered): a warning row at the top
  const missingMandatory = mandatory.filter((m) => !m.selected && !inDraftIds.has(String(m.courseId)) && !m.offeringId);
  // You can add: mandatory ones that are offered but not in yet, then the other eligible courses
  const addRows = [
    ...mandatory
      .filter((m) => !m.selected && !inDraftIds.has(String(m.courseId)) && m.offeringId)
      .map((m) => ({ id: String(m.courseId), course: m, code: m.code, name: m.name, hours: m.creditHours, mandatory: true, tag: mandatoryTag(m) })),
    ...(data.eligibleCourses ?? [])
      .filter((c) => !c.inDraft && !inDraftIds.has(String(c.courseId)) && !mandatoryById.has(String(c.courseId)))
      .map((c) => ({ id: String(c.courseId), course: c, code: c.code, name: c.name, hours: c.creditHours, mandatory: false, tag: typeTag(c) })),
  ];
  /** Why a course can't be added (shown in the row AND as the button's title), or null. */
  const addReason = (hours) => (used + hours > limit ? `Needs ${hours} h · ${Math.max(0, left)} h left` : null);
  // extra-hours requests still in progress: waiting for the coordinator, or approved and waiting for the student to pay
  const activeEh = ehRequests.filter((r) => r.status === 'pending' || (r.status === 'approved' && !['Paid', 'Deferred to Next Installment'].includes(r.settlementStatus)));
  const waitingRows = activeEh.flatMap((r) =>
    r.courses.filter((c) => c.course && !inDraftIds.has(String(c.course._id))).map((c) => ({ req: r, id: `${r._id}-${c.course._id}`, code: c.course.code, name: c.course.name, hours: c.creditHours }))
  );
  const waitingCodes = new Set(waitingRows.map((w) => w.code));
  const pendingEhHours = ehRequests.filter((r) => r.status === 'pending').reduce((n, r) => n + (r.totalHours ?? 0), 0);
  const pendingRemovals = [...removals.values()].filter((x) => x.status === 'Pending').length;
  const awaitingPay = activeEh.filter((r) => r.status === 'approved').length;
  const hoursBlocked = addRows.some((r) => !waitingCodes.has(r.code) && addReason(r.hours));
  const blockedCodes = addRows.filter((r) => !waitingCodes.has(r.code) && addReason(r.hours)).map((r) => r.code);
  // the hours banner: ONE message, matching this student (probation / at the maximum / a request waiting / can ask)
  const firstName = data.student?.fullName?.split(' ')[0] ?? 'The student';
  const lim = ehOptions?.limits;
  const onProbation = lim?.onProbation ?? data.student?.student?.academicStanding === 'probation';
  const hLeft = `Only ${Math.max(0, left)} h left`;
  let banner;
  if (onProbation) banner = { tone: 'warning', text: `${hLeft}. ${firstName} is on probation, so extra hours can't be requested. Remove a course to add another.` };
  else if (!isAdvisor || !ehOptions) banner = { tone: 'warning', text: `${hLeft}. Remove a course to add another.` };
  else if (ehOptions.hasPending) banner = { tone: 'warning', text: `${hLeft}. An extra-hours request for ${firstName} is already waiting for the coordinator.` };
  else if ((lim?.available ?? 0) <= 0) banner = { tone: 'warning', text: `${hLeft} and ${firstName} is already at the ${lim?.maxAllowed ?? 34} h maximum.` };
  else banner = { tone: 'info', text: `${hLeft}. Remove a course, or ask for more hours.`, button: true };
  const draftHours = draftRows.reduce((n, r) => n + r.hours, 0);

  // ---------------------------------------------------------------- optimistic changes, then the existing calls
  /** Shows the change at once, saves it, then reloads; on failure puts the page back and says why. */
  const change = (args) => guard(() => applyChange(args));
  const applyChange = async ({ id, apply, call, done, failTitle }) => {
    const before = data;
    setRowError(null);
    setBusyId(id);
    setData(apply(data));
    try {
      await call();
      toast(done);
      await load();
    } catch (err) {
      setData(before);
      setRowError({ title: failTitle, text: errorMessage(err) });
    } finally {
      setBusyId(null);
    }
  };
  const withHours = (d, delta) => ({ ...d, credit: d.credit ? { ...d.credit, usedHours: d.credit.usedHours + delta, remaining: d.credit.remaining - delta } : d.credit });
  const hoursAfter = (delta) => `${used + delta} of ${limit} h`;

  // Req 71: add an eligible course
  const addEligible = (c) =>
    change({
      id: String(c.courseId),
      apply: (d) =>
        withHours(
          {
            ...d,
            schedule: { ...d.schedule, entries: [...d.schedule.entries, { course: { _id: c.courseId, code: c.code, name: c.name, creditHours: c.creditHours }, isMandatory: false }] },
            eligibleCourses: d.eligibleCourses.map((x) => (String(x.courseId) === String(c.courseId) ? { ...x, inDraft: true } : x)),
          },
          c.creditHours
        ),
      call: () => addDraftCourse(studentId, c.courseId, term._id),
      done: `${c.code} added · ${hoursAfter(c.creditHours)}`,
      failTitle: `${c.code} was not added`,
    });

  // Req 72: remove a non-mandatory course (its seats are given back)
  const removeEntry = (e) =>
    change({
      id: String(e.course._id),
      apply: (d) =>
        withHours(
          {
            ...d,
            schedule: { ...d.schedule, entries: d.schedule.entries.filter((x) => String(x.course?._id) !== String(e.course._id)) },
            eligibleCourses: d.eligibleCourses.map((x) => (String(x.courseId) === String(e.course._id) ? { ...x, inDraft: false } : x)),
          },
          -(e.course.creditHours || 0)
        ),
      call: () => removeDraftCourse(studentId, e.course._id, term._id),
      done: `${e.course.code} removed · ${hoursAfter(-(e.course.creditHours || 0))}`,
      failTitle: `${e.course.code} was not removed`,
    });

  // Req 63: include / leave out a mandatory course (the whole chosen set is saved, as before)
  const setMandatory = (c, include) => {
    const chosen = mandatory.filter((m) => m.selected).map((m) => String(m.courseId));
    const next = include ? [...chosen, String(c.courseId)] : chosen.filter((x) => x !== String(c.courseId));
    const delta = include ? c.creditHours : -c.creditHours;
    return change({
      id: String(c.courseId),
      apply: (d) => {
        const entriesNext = include
          ? [...d.schedule.entries, { course: { _id: c.courseId, code: c.code, name: c.name, creditHours: c.creditHours }, isMandatory: true }]
          : d.schedule.entries.filter((x) => String(x.course?._id) !== String(c.courseId));
        return withHours(
          {
            ...d,
            schedule: { ...d.schedule, entries: entriesNext },
            mandatoryCourses: d.mandatoryCourses.map((m) => (String(m.courseId) === String(c.courseId) ? { ...m, selected: include } : m)),
          },
          delta
        );
      },
      call: () => saveMandatoryCourses(studentId, next, term._id),
      done: `${c.code} ${include ? 'added' : 'removed'} · ${hoursAfter(delta)}`,
      failTitle: `${c.code} was not ${include ? 'added' : 'removed'}`,
    });
  };

  const create = async () => {
    setCreateError('');
    try {
      setCreating(true);
      await createDraftSchedule(studentId, term._id);
      toast('Draft started');
      await load();
      // the step's card now shows the courses
    } catch (err) {
      setCreateError(errorMessage(err));
    } finally {
      setCreating(false);
    }
  };

  // Req 74: save the draft as it is (even if incomplete): it records what is still missing, then back to the student
  const saveDraft = async () => {
    setSaveError('');
    try {
      setSaving(true);
      await saveDraftSchedule(studentId, term._id);
      toast('Draft saved. You can continue it later.');
      navigate(`/advising-students/${studentId}`, { replace: true }); // the student's page; Back can't reopen the saved step
    } catch (err) {
      setSaveError(errorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  // ---------------------------------------------------------------- render helpers
  const busy = busyId !== null;
  const action = (kind, { onClick, reason, label, id }) => {
    if (!isDraft) return <span className="m06-cc-action" />;
    return (
      <span className="m06-cc-action">
        <Button
          size="sm"
          variant="secondary"
          icon={kind === 'add' ? 'plus' : undefined}
          disabled={Boolean(reason) || busy}
          loading={busyId === id}
          title={reason ?? undefined}
          aria-label={label}
          onClick={onClick}
        >
          {kind === 'add' ? 'Add' : 'Remove'}
        </Button>
      </span>
    );
  };

  const nextReason = entries.length === 0 ? 'Add at least one course first' : left < 0 ? `Over the allowance: remove ${-left} h first` : null;
  const ratio = limit > 0 ? used / limit : 0;
  const barTone = used > limit ? 'danger' : ratio > 0.9 ? 'warning' : 'primary';

  // ---------------------------------------------------------------- no draft yet
  if (!schedule) {
    return (
      <>
        <section className="m06-cc-card">
          {createError && (
            <Alert tone="danger" title="Could not start the draft">
              {createError}
            </Alert>
          )}
          {canCreate ? (
            <EmptyState
              icon="calendar"
              title="No draft yet"
              description={`Start ${student.fullName}'s draft for ${term.name}. Drafts can be started until ${formatFull(term.advisingDeadline)}.`}
              action={
                <Button variant="primary" icon="plus" loading={creating} onClick={create}>
                  Start draft
                </Button>
              }
            />
          ) : (
            <EmptyState
              icon="clock"
              title="Advising is closed for this term"
              description={`The advising deadline for ${term.name} was ${formatFull(term.advisingDeadline)}, so a new draft can no longer be started.`}
            />
          )}
        </section>
        <JourneyFooter />
      </>
    );
  }

  const lockedNote = (
    <span className="m06-cc-action m06-cc-lock" title="Mandatory courses can't be removed from the draft.">
      <Icon name="lock" size={15} />
      <span className="ot-sr-only">Mandatory courses can't be removed from the draft.</span>
    </span>
  );
  // req 64: a mandatory course in the draft: "Request removal" (Advisor), or where its removal request stands
  const mandatoryAction = (r) => {
    const rm = removals.get(r.code);
    if (rm?.status === 'Pending') {
      return (
        <span className="m06-cc-action">
          <span className="m06-cc-pendingtag" title="Waiting for coordinator">
            Removal requested
          </span>
        </span>
      );
    }
    if (isAdvisor) {
      return (
        <span className="m06-cc-action">
          <Button size="sm" variant="secondary" icon="outArrow" disabled={busy} onClick={() => setRemoving({ code: r.code, name: r.name })}>
            Request removal
          </Button>
        </span>
      );
    }
    return lockedNote;
  };
  const removalTag = (code) => {
    const rm = removals.get(code);
    if (rm?.status === 'Rejected') return <span className="m06-cc-tag is-rejected" title={rm.coordinatorNotes || undefined}>Removal rejected</span>;
    return null;
  };
  const row = (r, act) => (
    <li key={r.id} className="m06-cc-row">
      <span className="ot-mono m06-cc-code">{r.code}</span>
      <span className="m06-cc-name">
        <strong title={r.name}>{r.name}</strong>
        <span className="m06-cc-tags">
          <span className={r.mandatory ? 'm06-cc-tag is-mandatory' : 'm06-cc-muted'}>{r.tag}</span>
          {r.mandatory && removalTag(r.code)}
          {act.tag}
        </span>
      </span>
      <span className="m06-cc-hrs">
        {`${r.hours} h`}
        {act.reason && <span className="m06-cc-why">{act.reason}</span>}
      </span>
      {act.node}
    </li>
  );

  return (
    <>
      <section className={`m06-cc-card is-full${isDraft ? '' : ' is-locked'}`}>
        <div className="m06-cc-main">
          {!isDraft && (
            <LockedNotice
              text={`Courses are locked because this schedule is ${STATUS_LABELS[schedule.status] ?? schedule.status}.`}
              reviewTo={links[2]}
              canReopen={schedule.status === 'processed'}
            />
          )}

          {/* this student's requests, in one row (only when there are any) */}
          {(pendingRemovals > 0 || activeEh.length > 0) && (
            <p className="m06-cc-reqs">
              <Icon name="inArrow" size={15} />
              <span>
                {'Requests: '}
                {[
                  pendingRemovals && `${pendingRemovals} removal${pendingRemovals === 1 ? '' : 's'} waiting`,
                  activeEh.length - awaitingPay > 0 && `${activeEh.length - awaitingPay} extra-hours waiting for the coordinator`,
                  awaitingPay && `${awaitingPay} extra-hours awaiting payment`,
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </span>
              {pendingRemovals > 0 && <Link to={`/removal-requests?search=${encodeURIComponent(sid ?? '')}`}>Removals ›</Link>}
              {activeEh.length > 0 && <Link to={`/extra-hours-requests?search=${encodeURIComponent(sid ?? '')}`}>Extra hours ›</Link>}
            </p>
          )}

          {/* req 73: credit hours */}
          <div className="m06-cc-hours">
            <div className="m06-cc-hours__top">
              <strong>{`${used} of ${limit} credit hours`}</strong>
              <span className={left < 0 ? 'is-over' : 'm06-cc-muted'}>{left < 0 ? `· ${-left} h over` : `· ${left} left`}</span>
            </div>
            <span className={`m06-cc-bar is-${barTone}`} role="progressbar" aria-valuemin={0} aria-valuemax={limit} aria-valuenow={used} aria-label="Credit hours used">
              <span style={{ width: `${Math.min(100, ratio * 100)}%` }} />
            </span>
            {/* req 73: selected, allowed, extra and remaining, in one line */}
            <span className="m06-cc-muted m06-cc-small">
              {'Allowed '}
              <span className="m06-cc-tip" title="Set by the student's semester and academic standing (req 59): 25% less on probation.">
                {`${credit?.allowance ?? 0} h`}
              </span>
              {` · Extra ${credit?.extra ?? 0} h approved · Selected ${used} h · Remaining ${left} h`}
              {credit?.awaitingExtra ? ` · ${credit.awaitingExtra} h approved, awaiting payment` : ''}
              {pendingEhHours > 0 && <span className="m06-cc-warntext">{` · +${pendingEhHours} h requested (waiting for coordinator)`}</span>}
            </span>
          </div>

          {rowError && (
            <Alert tone="danger" title={rowError.title}>
              {rowError.text}
            </Alert>
          )}

          {/* in the draft: mandatory ones locked (req 63), the others can be removed (req 72) */}
          <section className="m06-cc-group" aria-labelledby="m06-cc-in">
            <h2 id="m06-cc-in" className="m06-cc-h">
              In this draft
              <span className="m06-cc-count">{`· ${draftRows.length} course${draftRows.length === 1 ? '' : 's'} · ${draftHours} h`}</span>
            </h2>
            {missingMandatory.length > 0 && (
              <ul className="m06-cc-warnrows">
                {missingMandatory.map((m) => (
                  <li key={String(m.courseId)}>
                    <Icon name="alert" size={15} />
                    <span>
                      <strong className="ot-mono">{m.code}</strong> {m.name}
                      {" · Mandatory · Not offered this term, so it can't be added."}
                    </span>
                  </li>
                ))}
              </ul>
            )}
            {draftRows.length === 0 ? (
              <p className="m06-cc-muted m06-cc-empty">No courses yet. Add them from the list below.</p>
            ) : (
              <ul className="m06-cc-rows">
                {draftRows.map((r) =>
                  row(r, {
                    node: !isDraft
                      ? <span className="m06-cc-action" />
                      : r.mandatory
                        ? mandatoryAction(r)
                        : action('remove', { id: r.id, label: `Remove ${r.code}`, onClick: () => removeEntry(r.entry) }),
                  })
                )}
              </ul>
            )}
            {/* reqs 83, 87, 91, 92, 96: courses waiting for extra hours (not counted, not in the draft yet) */}
            {waitingRows.length > 0 && (
              <div className="m06-cc-waiting">
                <h3 className="m06-cc-subh">{`Waiting for extra hours · ${waitingRows.length}`}</h3>
                <ul className="m06-cc-rows">
                  {waitingRows.map((w) =>
                    row(
                      { id: w.id, code: w.code, name: w.name, hours: w.hours, tag: `Extra hours ${w.req.reference ?? ''}`.trim() },
                      {
                        tag: <span className="m06-cc-tag is-waiting">{w.req.status === 'pending' ? 'Waiting for coordinator' : 'Waiting for student to pay'}</span>,
                        node: (
                          <span className="m06-cc-action">
                            {isAdvisor && w.req.status === 'pending' && (
                              <Button size="sm" variant="secondary" onClick={() => setToWithdraw(w.req)}>
                                Withdraw
                              </Button>
                            )}
                          </span>
                        ),
                      }
                    )
                  )}
                </ul>
              </div>
            )}
          </section>

          {/* reqs 70-71: what else the student can take (req 63: an offered mandatory course is added from here) */}
          {isDraft && (
            <section className="m06-cc-group" aria-labelledby="m06-cc-add">
              <h2 id="m06-cc-add" className="m06-cc-h">
                You can add
                <span className="m06-cc-count">{`· ${addRows.length} course${addRows.length === 1 ? '' : 's'}`}</span>
              </h2>
              {hoursBlocked && (
                <div className={`m06-cc-hoursbanner is-${banner.tone}`} role="status">
                  <span className="m06-cc-hoursbanner__text">
                    <Icon name={banner.tone === 'info' ? 'info' : 'alert'} size={16} />
                    {banner.text}
                  </span>
                  {banner.button && (
                    <Button size="sm" variant="secondary" onClick={() => setEhOpen(blockedCodes[0])}>
                      Request extra hours
                    </Button>
                  )}
                </div>
              )}
              {addRows.filter((r) => !waitingCodes.has(r.code)).length === 0 ? (
                <p className="m06-cc-muted m06-cc-empty">Nothing else fits this student this term.</p>
              ) : (
                <ul className="m06-cc-rows">
                  {addRows.filter((r) => !waitingCodes.has(r.code)).map((r) => {
                    const reason = addReason(r.hours);
                    return row(r, {
                      reason,
                      node: action('add', {
                        id: r.id,
                        label: `Add ${r.code}`,
                        reason,
                        onClick: () => (r.mandatory ? setMandatory(r.course, true) : addEligible(r.course)),
                      }),
                    });
                  })}
                </ul>
              )}
            </section>
          )}
        </div>

      </section>

      {saveError && (
        <Alert tone="danger" title="Could not save the draft">
          {saveError}
        </Alert>
      )}

      <JourneyFooter note={isDraft ? nextReason : null}>
        {isDraft && schedule.updatedAt && <span className="m06-cc-saved">{`Saved ${savedAt(schedule.updatedAt)}`}</span>}
        {isDraft && (
          <Button variant="secondary" loading={saving} onClick={saveDraft} disabled={busy}>
            Save draft
          </Button>
        )}
        {/* locked: view-only navigation (secondary) */}
        <Button
          variant={isDraft ? 'primary' : 'secondary'}
          iconRight="arrowRight"
          disabled={isDraft && (Boolean(nextReason) || busy)}
          title={isDraft ? nextReason ?? undefined : undefined}
          onClick={() => navigate(links[1])}
        >
          Next: assign groups
        </Button>
      </JourneyFooter>

      <RemovalRequestModal
        open={Boolean(removing)}
        course={removing}
        studentId={studentId}
        onClose={() => setRemoving(null)}
        onSent={() => {
          setRemoving(null);
          loadRequests();
        }}
      />
      <ExtraHoursDrawer
        open={ehOpen !== null}
        studentId={studentId}
        studentName={data.student?.fullName ?? 'the student'}
        options={ehOptions}
        codes={blockedCodes}
        first={ehOpen}
        onClose={() => setEhOpen(null)}
        onSent={() => {
          setEhOpen(null);
          loadRequests();
        }}
      />
      <ConfirmDialog
        open={Boolean(toWithdraw)}
        onClose={() => setToWithdraw(null)}
        onConfirm={async () => {
          const r = toWithdraw;
          setToWithdraw(null);
          try {
            await withdrawExtraHoursRequest(r._id);
            toast('Extra-hours request withdrawn');
            loadRequests();
          } catch (err) {
            toast(errorMessage(err), { tone: 'danger' });
          }
        }}
        title={toWithdraw ? `Withdraw ${toWithdraw.reference ?? 'this request'}?` : ''}
        confirmLabel="Withdraw"
      >
        The coordinator won't see it any more. You can send a new one later.
      </ConfirmDialog>
    </>
  );
}
