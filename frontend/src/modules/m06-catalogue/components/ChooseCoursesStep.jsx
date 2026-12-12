import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Alert, Button, ConfirmDialog, EmptyState, Icon, Modal, Tooltip, useToast } from '../../../components/ui';
import { errorMessage } from '../../../api/client.js';
import { addDraftCourse, createDraftSchedule, removeDraftCourse, saveDraftSchedule, saveMandatoryCourses } from '../draftScheduleApi.js';
import { Chip, JourneyFooter, LockedNotice, MiniBar, SavedStatus, useEditGuard } from '../../m05-advisors/journey/JourneyParts';
import { Popup, PopupEmpty, PopupList, PopupRow } from '../../m05-advisors/journey/Popup';
import { formatFull } from '../termUtils.js';
import { fetchMandatoryCandidates } from '../../m10-academic/api';
import { fetchExtraHoursOptions, fetchExtraHoursRequests, withdrawExtraHoursRequest } from '../../m08-templates/api';
import { fetchRemovalRequests, reasonTypeLabel } from '../../m09-schedules/removalRequests';
import RemovalRequestModal from './RemovalRequestModal';
import ExtraHoursModal from './ExtraHoursModal';
import NewExtraHoursModal from '../../m08-templates/components/NewExtraHoursModal';
import BachelorProjectControl from '../../m10-academic/components/BachelorProjectControl';
import { assistTarget } from '../../../assistant/driver/assistId';
import useAssistFill from '../../../assistant/driver/fill';
import useAssistEvents from '../../../assistant/driver/events';
import '../choose-courses.css';

// Database value -> label used by StatusBadge (its colours live in config/statusTones.js)
const STATUS_LABELS = { draft: 'Draft', ready_for_review: 'Ready for Student Review', processed: 'Processed' };
/** An extra-hours course's request, in words: Waiting for approval / Awaiting payment / Payment failed / Paid / Deferred / Revoked. */
const ehStateLabel = (eh) =>
  eh.state === 'gone'
    ? 'Revoked'
    : eh.state === 'active'
      ? eh.settlementStatus === 'Deferred to Next Installment' ? 'Deferred' : 'Paid'
      : eh.status === 'pending'
        ? 'Waiting for approval'
        : eh.settlementStatus === 'Failed'
          ? 'Payment failed'
          : 'Awaiting payment';
const TYPE_LABELS = { core: 'Core', elective: 'Elective', huma: 'Humanities' };
const shortDate = (d) => (d ? new Date(d).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' , timeZone: 'Africa/Cairo' }) : '');

/**
 * MODULE 6, reqs 62-63 + 70-74 (advisors + coordinator): step 1 "Choose courses" of an advising student's schedule
 * (/advising-students/:id/schedule/courses; the header and stepper come from the journey, ScheduleJourney).
 *   hours     "27 of 28 credit hours · 1 left" (req 73) + a bar + Allowed · Extra · Selected · Remaining, and two chips:
 *             "Extra hours …" and "Removal requests …" open a small list (status, date, note, Withdraw: req 96)
 *   lists     "In this draft" (mandatory ones first: "Request removal" / "Removal requested", req 64; the others with
 *             Remove, req 72; courses waiting for extra hours) · "You can add" (reqs 70-71; when a course doesn't fit:
 *             "Request extra hours", req 83, a drawer / probation / at the maximum) · mandatory but not offered
 *   footer    "Saved 00:50" · Save draft (req 74: records what is still missing, then back to the student) · Next
 * Adding / removing shows at once and saves with the same calls as before; a failed save is rolled back with the
 * server's message. Once the schedule is not a draft, everything is read-only and one alert says why.
 * data / setData / reload: the journey's draft-schedule response; links: the three step pages.
 */
// onSaved (optional): after Save draft, instead of going to the student's page (Advising scheduling stays on the step)
export default function ChooseCoursesStep({ data, setData, reload: load, studentId, isCoordinator, links, onSaved, prefetch }) {
  const toast = useToast();
  const navigate = useNavigate();
  const guard = useEditGuard(); // a coordinator is asked once before changing an advisor's draft

  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState('');
  const [busyId, setBusyId] = useState(null); // the course being added / removed
  const [rowError, setRowError] = useState(null); // { title, text }
  const [saving, setSaving] = useState(false);
  const isAdvisor = !isCoordinator;
  // this student's requests (reqs 64, 83): removal state per mandatory course, extra hours requests, the options
  const [removals, setRemovals] = useState(new Map()); // course code -> { status, coordinatorNotes }
  const [removalList, setRemovalList] = useState([]); // every removal request of this student (the panel), newest first
  const [ehRequests, setEhRequests] = useState([]);
  const [ehOptions, setEhOptions] = useState(null);
  const [removing, setRemoving] = useState(null); // the mandatory course in the removal pop-up
  const [bpEhOpen, setBpEhOpen] = useState(false); // req 60: the New extra-hours pop-up, for this student's bachelor humanities
  const [ehOpen, setEhOpen] = useState(null); // the code clicked ("Request extra hours")
  const [toWithdraw, setToWithdraw] = useState(null);
  const [chipModal, setChipModal] = useState(null);
  // 'eh' | 'removal': the small list behind an hours-block chip
  const sid = data.student?.student?.studentId;
  const loadRequests = useCallback(() => {
    // the first time, the journey's early requests (started with the draft) are used; later calls fetch again
    const early = prefetch?.current?.id === studentId ? prefetch.current : null;
    if (early) prefetch.current = { ...prefetch.current, mandatory: null, options: null };
    (early?.mandatory ?? fetchMandatoryCandidates(studentId).then((d) => ({ d }), () => ({ d: null }))).then(({ d }) => {
      if (d) setRemovals(new Map((d.items ?? []).filter((c) => c.removal).map((c) => [c.courseCode, c.removal])));
    });
    if (sid) {
      fetchRemovalRequests(`search=${encodeURIComponent(sid)}&limit=100`)
        .then((d) =>
          setRemovalList(
            (d.items ?? []).filter((r) => String(r.student?._id ?? r.student) === String(studentId)).sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt))
          )
        )
        .catch(() => setRemovalList([]));
      fetchExtraHoursRequests(`search=${encodeURIComponent(sid)}&limit=100`)
        .then((d) => setEhRequests((d.items ?? []).filter((r) => String(r.student?._id) === String(studentId))))
        .catch(() => {});
    }
    if (isAdvisor) {
      (early?.options ?? fetchExtraHoursOptions(studentId).then((d) => ({ d }), () => ({ d: null }))).then(({ d }) => setEhOptions(d ?? null));
    }
  }, [studentId, sid, isAdvisor, prefetch]);
  useEffect(() => {
    loadRequests();
  }, [loadRequests]);
  // The extra-hours numbers (draft hours, hours covered, the limit) come from the options API. They were fetched when the page loaded,
  // so they could be older than the live draft the "doesn't fit" test reads: fetch them again whenever either dialog opens.
  const askingEh = chipModal === 'eh' || ehOpen !== null;
  useEffect(() => {
    if (!askingEh || !isAdvisor) return undefined;
    let alive = true;
    fetchExtraHoursOptions(studentId)
      .then((d) => alive && setEhOptions(d))
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [askingEh, isAdvisor, studentId]);
  const [saveError, setSaveError] = useState('');

  // Hey Slotify, "watch it fill it in" (frontend/src/assistant/targets.md): it opens THIS course's removal pop-up with the
  // proposed reason type and note in the pop-up's own state. Nothing is sent from here: the request is created only by the
  // assistant's confirm-by-yes, or by the pop-up's own Send request.
  const [suggestedRemoval, setSuggestedRemoval] = useState(null); // { code, reasonType, note } until sent, closed or reset
  const sameCode = (a, b) => String(a ?? '').replace(/\s+/g, '').toLowerCase() === String(b ?? '').replace(/\s+/g, '').toLowerCase();
  useAssistFill(
    'removal.form',
    isAdvisor
      ? (value) => {
          const m = (data.mandatoryCourses ?? []).find((x) => sameCode(x.code, value?.courseCode));
          if (!m) return;
          setSuggestedRemoval({ code: m.code, reasonType: value.reasonType, note: value.reason });
          setRemoving({ code: m.code, name: m.name });
        }
      : null
  );
  useAssistEvents({
    // sent by confirm-by-yes: close the pop-up and show "Removal requested"
    onRefresh: () => {
      setRemoving(null);
      setSuggestedRemoval(null);
      loadRequests();
      load();
    },
    // cancelled / refused: close the pop-up, nothing sent
    onReset: () => {
      setRemoving(null);
      setSuggestedRemoval(null);
    },
  });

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
      .map((c) => ({ id: String(c.courseId), course: c, code: c.code, name: c.name, hours: c.creditHours, mandatory: false, bachelorHuma: Boolean(c.bachelorHuma), tag: typeTag(c) })),
  ];
  /** Why a course can't be added (shown in the row AND as the button's title), or null. */
  const addReason = (hours, bachelorHuma = false) => (!bachelorHuma && used + hours > limit ? `Needs ${hours} h · ${Math.max(0, left)} h left` : null);
  // extra hours requests still in progress: waiting for the coordinator, or approved and waiting for the student to pay
  const activeEh = ehRequests.filter((r) => r.status === 'pending' || (r.status === 'approved' && !['Paid', 'Deferred to Next Installment', 'Refunded', 'Cancelled'].includes(r.settlementStatus)));
  const waitingRows = activeEh.flatMap((r) =>
    r.courses.filter((c) => c.course && !inDraftIds.has(String(c.course._id))).map((c) => ({ req: r, id: `${r._id}-${c.course._id}`, code: c.course.code, name: c.course.name, hours: c.creditHours }))
  );
  const waitingCodes = new Set(waitingRows.map((w) => w.code));
  // "Not published" (the course has no published offering this term): for a course in the draft, the draft's own check (the issues);
  // for a course only waiting on extra hours, the advisor's extra-hours options list only the PUBLISHED offerings
  const unpublishedInDraft = new Set((data.issues ?? []).filter((i) => i.type === 'unpublished' && i.courseCode).map((i) => i.courseCode));
  const publishedOptionCodes = ehOptions?.courses ? new Set(ehOptions.courses.map((c) => c.code)) : null;
  const blockedCodes = addRows.filter((r) => !waitingCodes.has(r.code) && addReason(r.hours, r.bachelorHuma)).map((r) => r.code);
  // extra hours: probation / at the maximum / a request waiting / can ask (the hours block's chip, "You can add")
  const firstName = data.student?.fullName?.split(' ')[0] ?? 'The student';
  const lim = ehOptions?.limits;
  const onProbation = lim?.onProbation ?? data.student?.student?.academicStanding === 'probation';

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
      if (onSaved) onSaved();
      else navigate(`/advising-students/${studentId}`, { replace: true }); // the student's page; Back can't reopen the saved step
    } catch (err) {
      setSaveError(errorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  // ---------------------------------------------------------------- req 60: the bachelor project block
  // data.bachelor = { eligible, reasons, season } comes with the draft (no extra call). Its humanities courses are extra hours.
  const bachelor = data.bachelor ?? null;
  const bachelorSeason = bachelor?.season ?? schedule?.bachelorProject?.season ?? null;
  const bachelorView = bachelor && {
    bachelorEligible: bachelor.eligible,
    bachelorReasons: bachelor.reasons ?? [],
    hasDraftSchedule: isDraft,
    bachelorProjectSeason: bachelorSeason,
    student,
  };
  // each humanities course of the draft, and where its extra-hours request stands
  const humaRows = bachelorSeason
    ? entries
        .filter((e) => e.course?.courseType === 'huma')
        .map((e) => {
          const mine = ehRequests.filter((r) => (r.courses ?? []).some((c) => String(c.course?._id) === String(e.course._id)));
          const settled = mine.find((r) => r.status === 'paid' || (r.status === 'approved' && !['Cancelled', 'Refunded'].includes(r.settlementStatus)));
          const pending = mine.find((r) => r.status === 'pending');
          const req = settled ?? pending ?? null;
          const ref = req?.reference ?? 'Extra hours';
          const paid = settled && (settled.status === 'paid' || ['Paid', 'Deferred to Next Installment'].includes(settled.settlementStatus));
          const statusText = !req ? 'not requested yet' : pending && !settled ? `${ref} waiting for the Coordinator` : paid ? `${ref} paid` : `${ref} approved, waiting for payment`;
          return { id: String(e.course._id), entry: e, code: e.course.code, name: e.course.name, hours: e.course.creditHours ?? 0, req, state: settled ? 'approved' : pending ? 'pending' : 'none', statusText };
        })
    : [];

  // ---------------------------------------------------------------- render helpers
  const busy = busyId !== null;
  /** Every row action is the same size (156 × 34): Add (primary outline; grey when it can't be added) or Remove. */
  const action = (kind, { onClick, reason, label, id, primary = false }) => {
    if (!isDraft) return null;
    return (
      <Button
        size="sm"
        variant={primary ? 'primary' : 'secondary'}
        className={`m06-cc-btn${kind === 'add' && !primary ? ' is-add' : ''}`}
        icon={kind === 'add' ? 'plus' : undefined}
        disabled={Boolean(reason) || busy}
        loading={busyId === id}
        title={reason ?? undefined}
        aria-label={label}
        onClick={onClick}
      >
        {kind === 'add' ? 'Add' : 'Remove'}
      </Button>
    );
  };

  // req 73: selected, allowed (+ extra), remaining on one line; the allowance's source on the total's tooltip
  const extra = credit?.extra ?? 0;
  const standingText = data.student?.student?.academicStanding === 'probation' ? ', probation' : '';
  const allowanceTip = `Allowance ${credit?.allowance ?? 0} h (semester ${data.student?.student?.currentSemester ?? '?'}${standingText}) + ${extra} h extra approved${credit?.awaitingExtra ? ` · ${credit.awaitingExtra} h approved, awaiting payment` : ''}`;

  const nextReason = entries.length === 0 ? 'Add at least one course first' : left < 0 ? `Over the allowance: remove ${-left} h first` : null;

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

  // The Mandatory box: every row has two actions in FIXED slots (the row never jumps).
  //  right  a solid button: "Add" (not in the draft) / "Remove" (in the draft: only takes it out, it stays mandatory)
  //  left   a quiet orange text button with a flag: "Request removal" (req 64) / "Removal requested" (pending) /
  //         "Removal rejected" (the coordinator's note is the line under it); the Coordinator sees it blocked (only the advisor asks)
  // "Request removal" and the coordinator's blocked button keep their tooltip (hover and focus); pending / rejected show their text under the label.
  const mandatoryActions = (r) => {
    const m = r.course ?? mandatoryById.get(r.id); // the mandatory-course record (setMandatory needs it)
    const rm = removals.get(r.code);
    let left;
    const quiet = (label, tip, onClick) => (
      <Tooltip text={tip} align="end">
        <Button size="sm" variant="ghost" icon="flag" className="m06-cc-quiet" aria-disabled={!onClick || undefined} onClick={onClick}>
          {label}
        </Button>
      </Tooltip>
    );
    // pending / rejected: no tooltip. The explanation is a small muted line right under the label (always visible, no hover)
    // one compact block (no button box): the flag and the label in orange on one line, the explanation under it on one line
    const stated = (label, sub, oneLine) => (
      <span className="m06-cc-state">
        <span className="m06-cc-state__label">
          <Icon name="flag" size={14} />
          {label}
        </span>
        <span className={`m06-cc-state__sub${oneLine ? ' is-oneline' : ''}`} title={oneLine ? sub : undefined}>
          {sub}
        </span>
      </span>
    );
    if (rm?.status === 'Pending') left = stated('Removal requested', 'Waiting for the coordinator', false);
    else if (rm?.status === 'Rejected') left = stated('Removal rejected', rm.coordinatorNotes?.trim() || 'The coordinator kept it mandatory.', true);
    else if (!isAdvisor) left = quiet('Request removal', "Only the student's advisor can request a removal", null);
    else left = quiet('Request removal', 'Ask the coordinator to excuse this course this term.', busy ? null : () => setRemoving({ code: r.code, name: r.name }));
    const right = r.inDraft ? (
      action('remove', { id: r.id, label: `Remove ${r.code}`, onClick: () => setMandatory(m, false) }) // no tooltip: its aria-label is enough
    ) : (
      action('add', { id: r.id, label: `Add ${r.code}`, reason: addReason(r.hours), onClick: () => setMandatory(r.course, true) })
    );
    return { left, right, stated: Boolean(rm && (rm.status === 'Pending' || rm.status === 'Rejected')) };
  };
  /** One course row: code · name (+ one muted line, + an optional warning line) · hours · the action. */
  const row = (r, { node = null, left = null, wide = false, reason = null, muted = false, noRemovalTag = false, unpublished = false, hint = null } = {}) => {
    const rm = r.mandatory && !noRemovalTag ? removals.get(r.code) : null; // noRemovalTag: the "Not offered" list shows no removal status
    return (
      <li key={r.id} className={`m06-cc-r${muted ? ' is-muted' : ''}${wide ? ' is-state' : ''}`} {...assistTarget('builder.course', r.code)}>
        <span className="ot-mono m06-cc-r__code">{r.code}</span>
        <span className="m06-cc-r__name">
          <strong title={r.name}>{r.name}</strong>
          <span className="m06-cc-r__sub">
            {r.mandatory ? <b>{r.tag.split(' · ')[0]}</b> : null}
            {r.mandatory ? ` · ${r.tag.split(' · ').slice(1).join(' · ')}` : r.tagNode ?? r.tag}
            {rm?.status === 'Rejected' && (
              <span className="m06-cc-rtag" title={rm.coordinatorNotes || 'The coordinator rejected the removal.'}>
                Removal rejected
              </span>
            )}
          </span>
          {unpublished && <span className="m06-cc-r__warn">Not published</span>}
          {reason && <span className="m06-cc-r__warn">{reason}</span>}
          {hint && <span className="m06-cc-r__hint">{hint}</span>}
        </span>
        <span className="m06-cc-r__act2">{left}</span>
        <span className="m06-cc-r__hrs">{`${r.hours} h`}</span>
        <span className="m06-cc-r__act">{node}</span>
      </li>
    );
  };

  // ---------------------------------------------------------------- the hours block's two request chips (reqs 83-96, 64-69)
  const addable = addRows.filter((r) => !waitingCodes.has(r.code));
  // req 63: mandatory first on screen. The offered mandatory courses (in the draft, or still to add), the other draft
  // courses, and the optional ones (never blocked: the advisor decides; a muted note says what is still missing)
  const mandatoryRows = [...draftRows.filter((r) => r.mandatory).map((r) => ({ ...r, inDraft: true })), ...addable.filter((r) => r.mandatory).map((r) => ({ ...r, inDraft: false }))];
  const toRequest = humaRows.filter((h) => h.state === 'none').reduce((n, h) => n + h.hours, 0); // hours not covered by a request yet
  const humaCodes = new Set(humaRows.map((h) => h.code)); // req 60: shown under their own heading in the Bachelor project block
  const otherRows = draftRows.filter((r) => !r.mandatory && !humaCodes.has(r.code));
  const optionalAdd = addable.filter((r) => !r.mandatory);
  // offered mandatory courses still not in the draft (a pending removal request counts as handled)
  // offered mandatory courses still not in the draft (only an Approved removal takes it off the list; a Pending one is not decided yet): the "You can add" header says how many.
  // Display only: nothing here blocks Remove, Save draft or navigation; Mark ready's own rules are unchanged.
  const missingRows = isDraft ? mandatoryRows.filter((r) => !r.inDraft && removals.get(r.code)?.status !== 'Approved') : []; // a Pending removal is not decided yet: it still counts
  const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
  const shownEh = ehRequests.filter((r) => r.status !== 'withdrawn');
  const ehHours = (r) => r.totalHours ?? r.courses.reduce((n, c) => n + (c.creditHours ?? 0), 0);
  const ehStatus = (r) => {
    if (r.status === 'pending') return ['warning', 'Waiting for coordinator'];
    if (r.status === 'rejected') return ['danger', 'Rejected'];
    // a refund / cancellation keeps the request's own status (paid / approved): the settlement says what happened
    if (r.settlementStatus === 'Refunded' || r.settlementStatus === 'Cancelled') return ['neutral', r.settlementStatus];
    if (r.status === 'paid' || r.settlementStatus === 'Paid') return ['success', 'Paid'];
    if (r.settlementStatus === 'Deferred to Next Installment') return ['success', 'Deferred'];
    return ['info', 'Awaiting payment'];
  };
  const ehPending = shownEh.filter((r) => r.status === 'pending').length;
  const ehApproved = shownEh.filter((r) => ['approved', 'paid'].includes(r.status) && !['Refunded', 'Cancelled'].includes(r.settlementStatus)).reduce((n, r) => n + ehHours(r), 0);
  const ehRejected = shownEh.filter((r) => r.status === 'rejected').length;
  const ehChip = ehPending
    ? ['warning', `${ehPending} waiting`]
    : ehApproved
      ? ['success', `+${ehApproved} h approved`]
      : onProbation
        ? ['muted', 'not allowed']
        : ehRejected
          ? ['danger', `${ehRejected} rejected`]
          : ['neutral', 'none yet'];
  const rmCount = (st) => removalList.filter((r) => r.status === st).length;
  const rmChip = rmCount('Pending')
    ? ['warning', `${rmCount('Pending')} waiting`]
    : rmCount('Rejected')
      ? ['danger', `${rmCount('Rejected')} rejected`]
      : rmCount('Approved')
        ? ['success', `${rmCount('Approved')} approved`]
        : ['neutral', 'none'];

  // Extra hours not allowed (probation, or at the maximum): its button is disabled with the reason
  const ehBlocked = onProbation ? "Students on probation can't get extra hours" : isAdvisor && ehOptions && (lim?.available ?? 0) <= 0 ? `Already at the ${lim?.maxAllowed ?? 34} h maximum` : null;
  // the pop-up's "Request extra hours": only an advisor, only for a course that doesn't fit, one request at a time
  const askBlocked = !isDraft
    ? 'The schedule is not a draft'
    : !ehOptions
      ? 'Loading…'
      : ehOptions.hasPending
        ? 'A request is already waiting for the coordinator'
        : blockedCodes.length === 0
          ? 'Every course fits the hours left'
          : null;

  // "You can add": what to say (and offer) when a course doesn't fit the hours left
  const canAsk = isAdvisor && ehOptions && !onProbation && (lim?.available ?? 0) > 0 && !ehOptions.hasPending && blockedCodes.length > 0;
  const dontFit = `${blockedCodes.length} ${blockedCodes.length === 1 ? "doesn't" : "don't"} fit`;
  let fitNote = null;
  if (isDraft && blockedCodes.length > 0) {
    if (canAsk) {
      fitNote = (
        <span className="m06-cc-fit">
          <span className="is-warning">{dontFit}</span>
          <Button size="sm" variant="secondary" onClick={() => setEhOpen(blockedCodes[0])}>
            Request extra hours
          </Button>
        </span>
      );
    } else if (onProbation) fitNote = <span className="m06-cc-fit is-muted">On probation: no extra hours</span>;
    else if (isAdvisor && ehOptions && (lim?.available ?? 0) <= 0) fitNote = <span className="m06-cc-fit is-muted">{`At the ${lim?.maxAllowed ?? 34} h maximum`}</span>;
    else fitNote = <span className="m06-cc-fit is-warning">{ehPending ? `${dontFit} · a request is waiting` : dontFit}</span>;
  }

  const REMOVAL_STATUS = { Pending: ['warning', 'Waiting for coordinator'], Approved: ['success', 'Approved'], Rejected: ['danger', 'Rejected'] };
  const firstNameOf = data.student?.fullName?.split(' ')[0] ?? 'this student';
  // the hours block's two chips open pop-ups in the journey's pop-up design (journey/Popup). The Extra-hours list is a Modal of
  // its own so its footer can hold the link (left) and "Request extra hours" (right); it closes with the ×.
  // why the request button is off, as ONE reason: the header button's (probation / at the maximum) or the pop-up's own
  const ehReason = isAdvisor ? ehBlocked ?? (askBlocked === 'Loading…' ? null : askBlocked) : null;
  const ehListFooter = (
    <>
      <Link className="m05-pop__link m06-cc-nowrap" to={`/extra-hours-requests?search=${encodeURIComponent(sid ?? '')}`}>
        Open in Requests ›
      </Link>
      <span className="m06-cc-popfoot">
        {isAdvisor && !ehBlocked && (
          <Button
            variant="primary"
            icon="plus"
            disabled={Boolean(askBlocked)}
            title={askBlocked ?? undefined}
            onClick={() => {
              setChipModal(null); // one dialog at a time: the request form replaces this list
              setEhOpen(blockedCodes[0]);
            }}
          >
            Request extra hours
          </Button>
        )}
      </span>
    </>
  );
  const requestsModal = (
    <>
      <Modal open={chipModal === 'eh'} onClose={() => setChipModal(null)} title="Extra Hours Requests" description={student.fullName} width={520} className="m05-pop" footer={ehListFooter}>
        <div className="m05-pop__body">
          {shownEh.length === 0 ? (
            <PopupEmpty icon="clock" title={`No extra hours requests for ${firstNameOf}.`} text="Requests you send from this page appear here." />
          ) : (
            <PopupList label="Extra hours requests">
            {shownEh.map((r) => {
              const [tone, label] = ehStatus(r);
              return (
                <PopupRow
                  key={r._id}
                  title={`${r.courses.map((c) => c.course?.code).filter(Boolean).join(', ')} · +${ehHours(r)} h`}
                  sub={[r.reference, `sent ${shortDate(r.submittedAt ?? r.createdAt)}`].filter(Boolean).join(' · ')}
                  note={r.status === 'rejected' ? r.decision?.note : null}
                  chip={<Chip tone={tone}>{label}</Chip>}
                  action={
                    isAdvisor &&
                    r.status === 'pending' && (
                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={() => {
                          setChipModal(null); // one dialog at a time: the confirm replaces this list
                          setToWithdraw(r);
                        }}
                      >
                        Withdraw
                      </Button>
                    )
                  }
                />
              );
            })}
            </PopupList>
          )}
          {ehReason && <p className="m06-cc-muted m06-cc-popreason">{`No extra hours can be requested: ${ehReason.charAt(0).toLowerCase()}${ehReason.slice(1)}`}</p>}
        </div>
      </Modal>
      <Popup
        open={chipModal === 'removal'}
        onClose={() => setChipModal(null)}
        title="Removal Requests"
        subtitle={student.fullName}
        link={{ to: `/removal-requests?search=${encodeURIComponent(sid ?? '')}`, label: 'Open in Requests ›' }}
      >
      {chipModal === 'removal' &&
        (removalList.length === 0 ? (
          <PopupEmpty icon="flag" title={`No removal requests for ${firstNameOf}.`} text="Requests you send from this page appear here." />
        ) : (
          <PopupList label="Removal requests">
            {removalList.map((r) => {
              const [tone, label] = REMOVAL_STATUS[r.status] ?? ['neutral', r.status];
              const code = r.course?.code ?? r.courseCode;
              // the list has no notes: a rejected request's note comes from this course's latest request
              const note = r.status === 'Rejected' ? r.coordinatorNotes || (removals.get(code)?.status === 'Rejected' ? removals.get(code).coordinatorNotes : '') : '';
              return (
                <PopupRow
                  key={r._id}
                  title={`${code} removal`}
                  sub={[reasonTypeLabel(r.reasonType), `sent ${shortDate(r.createdAt)}`].filter(Boolean).join(' · ')}
                  note={note || null}
                  chip={<Chip tone={tone}>{label}</Chip>}
                />
              );
            })}
          </PopupList>
        ))}
      </Popup>
    </>
  );

  // req 60: with the bachelor project the draft is three slots: the project, core courses (counted), humanities (paid on top)
  const coreCount = entries.filter((e) => e.course?.courseType === 'core').length;
  const humaCount = humaRows.length;
  const limitReason = (r) => {
    if (!bachelorSeason) return null;
    if (r.course?.courseType === 'core' && coreCount >= 2) return 'Core limit reached';
    if (r.course?.courseType === 'huma' && humaCount >= 2) return 'Humanities limit reached';
    if (entries.length >= 4) return '4 courses with the project';
    return null;
  };
  // the project row: Winter | Spring, Remove (above the course boxes once it is added; at the old place before that)
  // shown only for an eligible student, or when the schedule already has the project (so it can still be seen and removed)
  const projectBox = bachelorView && (bachelorView.bachelorEligible || bachelorSeason) && (isDraft || bachelorSeason) && (
            <section className="m06-cc-box" aria-labelledby="m06-cc-bp">
              <header className="m06-cc-box__head">
                <div>
                  <h2 id="m06-cc-bp">Bachelor project</h2>
                </div>
              </header>
              {isDraft ? (
                <BachelorProjectControl studentId={studentId} eligibility={bachelorView} onChanged={load} bare guard={guard} term={term} hours={credit?.bachelor?.projectHours ?? null} />
              ) : (
                <p className="m06-cc-box__empty">{`Bachelor project · ${bachelorSeason}${credit?.bachelor ? ` · ${credit.bachelor.projectHours} h` : ''}`}</p>
              )}
            </section>
  );
  const coreBox = (
          <section className="m06-cc-box" aria-labelledby="m06-cc-in">
            <header className="m06-cc-box__head">
              <div>
                <h2 id="m06-cc-in">{bachelorSeason ? `Core courses · ${coreCount} of 2` : 'Other courses in this draft'}</h2>
                {bachelorSeason && <p>Counted in the allowance</p>}
              </div>
            </header>
            {otherRows.length === 0 && waitingRows.length === 0 ? (
              <p className="m06-cc-box__empty">{bachelorSeason ? 'No core course yet. Up to 2 can be taken with the project.' : 'None yet. Add them from the list below.'}</p>
            ) : (
              <ul className="m06-cc-list">
                {otherRows.map((r) => {
                  // a course added WITH its extra-hours request: "Pending extra hours · EH-0056 · Waiting for approval".
                  // It leaves the draft only by withdrawing the request (while pending) or through a cancellation / refund.
                  const eh = data.extraHoursStatus?.[r.code];
                  if (!eh) return row(r, { unpublished: unpublishedInDraft.has(r.code), node: action('remove', { id: r.id, label: `Remove ${r.code}`, onClick: () => removeEntry(r.entry) }) });
                  const label = ehStateLabel(eh);
                  const link = eh._id ? (
                    <Link className="m06-cc-r__link" to={`/extra-hours-requests?search=${encodeURIComponent(sid ?? '')}&open=${eh._id}`}>
                      {eh.reference ?? 'the request'}
                    </Link>
                  ) : (
                    eh.reference
                  );
                  return row(r, {
                    unpublished: unpublishedInDraft.has(r.code),
                    hint: (
                      <>
                        {eh.state === 'active' ? 'Extra hours' : 'Pending extra hours'} · {link} · {label}
                        {eh.state === 'pending' && ` · hidden from ${firstNameOf} until it is settled`}
                      </>
                    ),
                    node:
                      isDraft && eh.status === 'pending' && !isCoordinator ? (
                        <Button size="sm" variant="secondary" className="m06-cc-btn" onClick={() => setToWithdraw({ _id: eh._id, reference: eh.reference })}>
                          Withdraw request
                        </Button>
                      ) : (
                        <span className={`m06-cc-btntag${eh.state === 'pending' ? ' m06-cc-wait' : ''}`}>{label}</span>
                      ),
                  });
                })}
                {waitingRows.map((w) => {
                  // by the request's status: pending = waiting for the Coordinator (can be withdrawn); approved = waiting for the student to
                  // pay or defer it (the request can no longer be withdrawn); once settled the course is a normal row of the draft
                  const pending = w.req.status === 'pending';
                  const ref = (
                    <Link className="m06-cc-r__link" to={`/extra-hours-requests?search=${encodeURIComponent(sid ?? '')}&open=${w.req._id}`}>
                      {`Extra hours ${w.req.reference ?? ''}`.trim()}
                    </Link>
                  );
                  return row(
                    { id: w.id, code: w.code, name: w.name, hours: w.hours, mandatory: false, tag: '' },
                    {
                      unpublished: publishedOptionCodes ? !publishedOptionCodes.has(w.code) : false,
                      hint: pending ? (
                        <>
                          {ref} · waiting for the Coordinator. Withdraw the request to remove this course.
                        </>
                      ) : (
                        <>
                          {ref} approved · waiting for {firstNameOf} to pay or defer it. The course is added once settled.
                        </>
                      ),
                      node: <span className="m06-cc-btntag m06-cc-wait">{pending ? 'Awaiting approval' : 'Awaiting payment'}</span>,
                    }
                  );
                })}
              </ul>
            )}
          </section>
  );
  const humaBox = (
          <section className="m06-cc-box" aria-labelledby="m06-cc-hu">
            <header className="m06-cc-box__head">
              <div>
                <h2 id="m06-cc-hu">{`Humanities · ${humaRows.length} of 2`}</h2>
                <p>Extra hours, paid on top</p>
              </div>
              {isAdvisor && isDraft && toRequest > 0 && (
                <Button size="sm" variant="secondary" onClick={() => guard(() => setBpEhOpen(true))}>
                  {`Request extra hours (${toRequest} h)`}
                </Button>
              )}
            </header>
            {humaRows.length === 0 ? (
              <p className="m06-cc-box__empty">No humanities yet. Up to 2 can be taken with the project.</p>
            ) : (
              <ul className="m06-cc-list">
                {humaRows.map((h) =>
                  row(
                    { id: `bp-${h.code}`, code: h.code, name: h.name, hours: h.hours, mandatory: false, tag: 'Humanities · paid on top' },
                    { node: action('remove', { id: h.id, label: `Remove ${h.code}`, onClick: () => removeEntry(h.entry) }) }
                  )
                )}
              </ul>
            )}
          </section>
  );

  return (
    <>
      <section className={`m06-cc-card is-full${isDraft ? '' : ' is-locked'}`}>
        {!isDraft && (
          <LockedNotice
            text={`Courses are locked because this schedule is ${STATUS_LABELS[schedule.status] ?? schedule.status}.`}
            reviewTo={links[2]}
            canReopen={schedule.status === 'processed'}
            backToDraft={schedule.status === 'ready_for_review' ? { scheduleId: schedule._id, studentName: student?.fullName, onDone: load } : null}
          />
        )}

        {/* req 73: credit hours, with this student's two kinds of request beside them */}
        <div className="m06-cc-hb">
          <div className="m06-cc-hb__top">
            {credit?.bachelor ? (
              <p>
                <strong>{`Allowance: ${used} of ${limit} h`}</strong>
                <span className={left < 0 ? 'is-over' : 'm06-cc-muted'}>{left < 0 ? ` · ${-left} h over` : ` · ${left} left`}</span>
              </p>
            ) : (
            <p>
              <strong tabIndex={0} title={allowanceTip} aria-label={`${used} of ${limit} credit hours. ${allowanceTip}`}>{`${used} of ${limit} credit hours`}</strong>
              <span className={left < 0 ? 'is-over' : 'm06-cc-muted'}>{left < 0 ? ` · ${-left} h over` : ` · ${left} left`}</span>
              {extra > 0 && <span className="m06-cc-muted">{` · incl. ${extra} h extra`}</span>}
            </p>
            )}
            <span className="m06-cc-hb__chips">
              {/* a disabled button shows no tooltip of its own: the reason sits on this wrapper */}
              <span className="m06-cc-hb__wrap" title={ehBlocked ?? undefined}>
                <Button variant="secondary" disabled={Boolean(ehBlocked)} aria-haspopup="dialog" aria-label={ehBlocked ? `Extra hours: ${ehBlocked}` : undefined} onClick={() => setChipModal('eh')}>
                  {ehChip[1] === 'none yet' ? 'Extra hours' : `Extra hours · ${ehChip[1]}`}
                </Button>
              </span>
              <Button variant="secondary" aria-haspopup="dialog" onClick={() => setChipModal('removal')}>
                {rmChip[1] === 'none' ? 'Removal requests' : `Removal requests · ${rmChip[1]}`}
              </Button>
            </span>
          </div>
          <MiniBar value={used} max={limit} label="Credit hours used" />
          {/* req 60: the humanities are paid on top, so they are a line of their own, not part of the bar */}
          {credit?.bachelor && humaRows.length > 0 && (
            <p className="m06-cc-hb__extra">
              <strong>Extra hours with the bachelor project:</strong>
              {` ${humaRows.map((h) => `${h.code} · ${h.hours} h`).join(', ')} (paid on top) · `}
              {humaRows.every((h) => h.statusText === humaRows[0].statusText)
                ? humaRows[0].req
                  ? <Link className="m06-cc-r__link" to={`/extra-hours-requests?search=${encodeURIComponent(sid ?? '')}&open=${humaRows[0].req._id}`}>{humaRows[0].statusText}</Link>
                  : humaRows[0].statusText
                : humaRows.map((h) => `${h.code} ${h.statusText}`).join(' · ')}
            </p>
          )}
        </div>

        {rowError && (
          <Alert tone="danger" title={rowError.title}>
            {rowError.text}
          </Alert>
        )}

        {/* req 63: MANDATORY FIRST. Three boxes: Mandatory (offered this term, in the draft or not yet), Other courses in
            this draft (+ the ones waiting for extra hours), You can add (blocked until every mandatory course is in) */}
        <div className="m06-cc-boxes">
          {mandatoryRows.length > 0 && (
            <section className="m06-cc-box" aria-labelledby="m06-cc-mand">
              <header className="m06-cc-box__head">
                <div>
                  <h2 id="m06-cc-mand">Mandatory</h2>
                </div>
                <span className="m06-cc-box__note">Add these first; they use the student's hours before anything else.</span>
              </header>
              <ul className="m06-cc-list">
                {mandatoryRows.map((r) => {
                  if (!isDraft) return row(r, {});
                  const a = mandatoryActions(r);
                  return row(r, { reason: r.inDraft ? null : addReason(r.hours), left: a.left, wide: a.stated, node: a.right, noRemovalTag: true });
                })}
              </ul>
            </section>
          )}

{bachelorSeason && projectBox}
          {coreBox}
          {bachelorSeason ? humaBox : projectBox}
          {/* reqs 70-71: what else the student can take; req 63: only once the mandatory courses are in */}
          {isDraft && (
            <section className="m06-cc-box" aria-labelledby="m06-cc-add">
              <header className="m06-cc-box__head">
                <div>
                  <div className="m06-cc-titlerow">
                    <h2 id="m06-cc-add">You can add</h2>
                    {/* a mandatory course is not in the draft: a warning line beside the title (plain text, not clickable, blocks nothing) */}
                    {missingRows.length > 0 && (
                      <span className="m06-cc-missbadge" role="status">
                        <Icon name="alert" size={16} />
                        {`${plural(missingRows.length, 'mandatory course')} not added yet`}
                      </span>
                    )}
                  </div>
                  {optionalAdd.length > 0 && <p>Published this term, in the curriculum, prerequisites met.</p>}
                </div>
                {fitNote}
              </header>
              {optionalAdd.length === 0 ? (
                <p className="m06-cc-box__empty">Nothing else fits this student this term.</p>
              ) : (
                <ul className="m06-cc-list">
                  {optionalAdd.map((r) => {
                    const hoursReason = limitReason(r) ?? addReason(r.hours, r.bachelorHuma);
                    return row(r, {
                      reason: hoursReason,
                      hint: r.bachelorHuma ? 'With the bachelor project: extra hours' : null,
                      node: action('add', {
                        id: r.id,
                        label: `Add ${r.code}`,
                        reason: hoursReason,
                        onClick: () => addEligible(r.course),
                      }),
                    });
                  })}
                </ul>
              )}
            </section>
          )}

          {/* req 63: mandatory courses that aren't offered this term: they can't be in the draft, and they don't block
              Mark ready (validateSchedule only counts mandatory courses with a published offering this term). Nothing to do
              on them, so: a muted list, no buttons, no row click. Only when there is at least one. */}
          {missingMandatory.length > 0 && (
            <section className="m06-cc-box is-off" aria-labelledby="m06-cc-off">
              <header className="m06-cc-box__head">
                <div>
                  <h2 id="m06-cc-off">
                    Not offered this term<span>{`· ${missingMandatory.length}`}</span>
                  </h2>
                  <p>Mandatory courses with no published offering. You can't add them yet.</p>
                </div>
              </header>
              <ul className="m06-cc-list">
                {missingMandatory.map((m) =>
                  row(
                    { id: String(m.courseId), code: m.code, name: m.name, hours: m.creditHours ?? 0, mandatory: true, tag: mandatoryTag(m) },
                    { muted: true, noRemovalTag: true, node: <span className="m06-cc-r__off">Not offered</span> }
                  )
                )}
              </ul>
            </section>
          )}
        </div>
      </section>
      {requestsModal}

      {saveError && (
        <Alert tone="danger" title="Could not save the draft">
          {saveError}
        </Alert>
      )}

      <JourneyFooter status={<SavedStatus at={schedule.updatedAt} saving={saving} />}>
        {isDraft && (
          <Button variant="secondary" loading={saving} onClick={saveDraft} disabled={busy}>
            Save draft
          </Button>
        )}
        {/* locked: view-only navigation (secondary). Blocked: stays focusable (aria-disabled), a click does nothing, and the
            reason is only a tooltip on hover and focus. When it is blocked is unchanged (no course yet, or over the allowance). */}
        <Tooltip text={isDraft ? nextReason : null} align="end">
          <Button
            variant={isDraft ? 'primary' : 'secondary'}
            iconRight="arrowRight"
            className="m05-jr-blockable"
            disabled={isDraft && busy}
            aria-disabled={(isDraft && Boolean(nextReason)) || undefined}
            onClick={() => {
              if (!(isDraft && nextReason)) navigate(links[1]);
            }}
          >
            Next: assign groups
          </Button>
        </Tooltip>
      </JourneyFooter>

      <RemovalRequestModal
        open={Boolean(removing)}
        course={removing}
        studentId={studentId}
        suggested={suggestedRemoval && removing && sameCode(suggestedRemoval.code, removing.code) ? suggestedRemoval : null}
        onClose={() => {
          setRemoving(null);
          setSuggestedRemoval(null);
        }}
        onSent={() => {
          setRemoving(null);
          setSuggestedRemoval(null);
          loadRequests();
        }}
      />
      {isAdvisor && (
        <NewExtraHoursModal
          open={bpEhOpen}
          studentId={studentId}
          preselectCourseIds={humaRows.filter((h) => h.state === 'none').map((h) => h.id)}
          onClose={() => setBpEhOpen(false)}
          onCreated={() => {
            setBpEhOpen(false);
            toast('Extra hours requested · waiting for the coordinator');
            loadRequests();
            load(); // the humanities courses are now linked to the request
          }}
        />
      )}
      <ExtraHoursModal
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
          load(); // the course was added to the draft with the request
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
            toast('Extra hours request withdrawn');
            loadRequests();
            load(); // its course left the draft and its seats were released
          } catch (err) {
            toast(errorMessage(err), { tone: 'danger' });
          }
        }}
        title={toWithdraw ? `Withdraw ${toWithdraw.reference ?? 'this request'}?` : ''}
        confirmLabel="Withdraw"
      >
        You can send a new one later.
      </ConfirmDialog>
    </>
  );
}
