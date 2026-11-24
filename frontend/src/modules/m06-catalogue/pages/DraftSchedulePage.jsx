import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { Alert, Button, ConfirmDialog, EmptyState, PageHeader, useToast } from '../../../components/ui';
import { errorMessage } from '../../../api/client.js';
import { useAuth } from '../../../context/AuthContext.jsx';
import PreferencesView from '../../m08-templates/components/PreferencesView';
import { addDraftCourse, createDraftSchedule, fetchDraftSchedule, removeDraftCourse, saveDraftSchedule, saveMandatoryCourses } from '../draftScheduleApi.js';
import StudentScheduleSteps, { scheduleStepLinks, studentStepCrumbs } from '../../m09-schedules/components/StudentScheduleSteps';
import { formatFull } from '../termUtils.js';
import '../choose-courses.css';

// Database value -> label used by StatusBadge (its colours live in config/statusTones.js)
const STATUS_LABELS = { draft: 'Draft', ready_for_review: 'Ready for Student Review', processed: 'Processed' };
const TYPE_LABELS = { core: 'Core', elective: 'Elective', huma: 'Humanities' };
const savedAt = (d) => new Date(d).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

/**
 * MODULE 6, reqs 62-63 + 70-74 (advisors + coordinator): "Choose courses", step 1 of an advising student's schedule.
 *   stepper   the student's journey (Choose courses › Assign groups › Review & process)
 *   card      credit hours "12 of 26 · 14 left" (req 73) · ONE course list: Mandatory (req 63), In this draft,
 *             You can add (reqs 70-71), each with Add / Remove (req 72) · the student's preferences on the side (req 58)
 *   footer    Save draft (req 74: records what is still missing, then back to the student) · Next: assign groups
 * Adding / removing shows at once and saves with the same calls as before; a failed save is rolled back with the
 * server's message. Once the schedule is not a draft, everything is read-only and one alert says why.
 */
export default function DraftSchedulePage() {
  const { studentId } = useParams();
  const { user } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();
  const isCoordinator = user?.role === 'coordinator';

  const [data, setData] = useState(null); // { student, term, schedule, preferences, canCreate, mandatoryCourses, eligibleCourses, issues, credit }
  const [error, setError] = useState('');
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState('');
  const [busyId, setBusyId] = useState(null); // the course being added / removed
  const [rowError, setRowError] = useState(null); // { title, text }
  const [confirmMandatory, setConfirmMandatory] = useState(null); // the mandatory course waiting for "Remove anyway?"
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState('');

  const load = useCallback(() => {
    setError('');
    return fetchDraftSchedule(studentId)
      .then(setData)
      .catch((err) => setError(errorMessage(err)));
  }, [studentId]);

  useEffect(() => {
    setData(null);
    load();
  }, [load]);

  const student = data?.student;
  const crumbs = studentStepCrumbs({ student: student ? { _id: student._id, fullName: student.fullName } : { _id: studentId }, isCoordinator, step: 0 });

  if (error) {
    return (
      <>
        <PageHeader title="Choose courses" breadcrumbs={crumbs} />
        <Alert tone="danger" title="Could not load the courses">
          {error}{' '}
          <Button size="sm" variant="secondary" onClick={load}>
            Try again
          </Button>
        </Alert>
      </>
    );
  }
  if (!data) {
    return (
      <>
        <PageHeader title="Choose courses" breadcrumbs={crumbs} />
        <div className="m06-cc-skel" role="status" aria-label="Loading" />
      </>
    );
  }

  const { term, schedule, preferences, canCreate, credit } = data;
  const entries = schedule?.entries ?? [];
  const isDraft = schedule?.status === 'draft';
  const statusLabel = student.student?.workflow?.status ?? (schedule ? STATUS_LABELS[schedule.status] ?? schedule.status : 'Not Started');
  const links = scheduleStepLinks({ studentId, scheduleId: schedule?._id, isCoordinator });
  const groupsComplete = Boolean(schedule) && !(data.issues ?? []).some((i) => i.type === 'missing_slot');

  const limit = credit?.limit ?? 0;
  const used = credit?.usedHours ?? 0;
  const left = limit - used;

  // ---------------------------------------------------------------- the three groups (each course in ONE group)
  const mandatory = data.mandatoryCourses ?? [];
  const mandatoryIds = new Set(mandatory.map((c) => String(c.courseId)));
  const eligibleById = new Map((data.eligibleCourses ?? []).map((c) => [String(c.courseId), c]));
  const inDraft = entries.filter((e) => !e.isMandatory && !mandatoryIds.has(String(e.course?._id)));
  const inDraftIds = new Set(entries.map((e) => String(e.course?._id)));
  const canAdd = (data.eligibleCourses ?? []).filter((c) => !c.inDraft && !inDraftIds.has(String(c.courseId)) && !mandatoryIds.has(String(c.courseId)));

  const addReason = (hours, offered = true) => {
    if (!offered) return 'Not offered this term';
    if (used + hours > limit) return `Would exceed ${limit} h`;
    return null;
  };

  // ---------------------------------------------------------------- optimistic changes, then the existing calls
  /** Shows the change at once, saves it, then reloads; on failure puts the page back and says why. */
  const change = async ({ id, apply, call, done, failTitle }) => {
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
      navigate(isCoordinator ? `/students/${studentId}` : `/advising-students/${studentId}`);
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
          variant={kind === 'add' ? 'secondary' : 'ghost'}
          className={kind === 'add' ? 'm06-cc-add' : 'm06-cc-remove'}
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

  const header = (
    <>
      <PageHeader title="Choose courses" breadcrumbs={crumbs} />
      <StudentScheduleSteps
        student={{ _id: student._id, fullName: student.fullName }}
        termName={term.name}
        statusLabel={statusLabel}
        scheduleId={schedule?._id}
        here={0}
        scheduleStatus={schedule?.status}
        courseCount={entries.length}
        groupsComplete={groupsComplete}
        isCoordinator={isCoordinator}
      />
    </>
  );

  // ---------------------------------------------------------------- no draft yet
  if (!schedule) {
    return (
      <>
        {header}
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
      </>
    );
  }

  return (
    <>
      {header}

      <section className={`m06-cc-card${isDraft ? '' : ' is-locked'}`}>
        <div className="m06-cc-main">
          {!isDraft && (
            <Alert tone="info" title={`Courses are locked because this schedule is ${STATUS_LABELS[schedule.status] ?? schedule.status}.`}>
              <span className="m06-cc-lockactions">
                <Button size="sm" variant="primary" as={Link} to={links[2]}>
                  Go to Review & process
                </Button>
                {/* Req 82: only a processed schedule can be reopened; the reason + confirm are on the review page */}
                {schedule.status === 'processed' && (
                  <Button size="sm" variant="secondary" as={Link} to={`${links[2]}?reopen=1`}>
                    Reopen draft
                  </Button>
                )}
              </span>
            </Alert>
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
            <span className="m06-cc-muted m06-cc-small">
              {'Allowance '}
              <span className="m06-cc-tip" title="Set by the student's semester and academic standing (req 59): 25% less on probation.">
                {`${credit?.allowance ?? 0} h`}
              </span>
              {` (semester + standing) + ${credit?.extra ?? 0} h extra approved`}
              {credit?.awaitingExtra ? ` (${credit.awaitingExtra} h more awaiting payment)` : ''}
              {schedule.updatedAt ? ` · Saved ${savedAt(schedule.updatedAt)}` : ''}
            </span>
          </div>

          {rowError && (
            <Alert tone="danger" title={rowError.title}>
              {rowError.text}
            </Alert>
          )}

          {/* req 63: mandatory courses */}
          {mandatory.length > 0 && (
            <section className="m06-cc-group" aria-labelledby="m06-cc-mand">
              <h2 id="m06-cc-mand" className="m06-cc-h">
                <span className="m06-cc-dot" aria-hidden="true" />
                Mandatory
              </h2>
              <ul className="m06-cc-rows">
                {mandatory.map((c) => (
                  <li key={String(c.courseId)} className="m06-cc-row">
                    <span className="ot-mono m06-cc-code">{c.code}</span>
                    <span className="m06-cc-name">
                      <strong title={c.name}>{c.name}</strong>
                      <span className="m06-cc-muted">{[`${c.reason} · ${c.whenLabel}`, !c.offeringId && 'Not offered this term', c.selected && 'In this draft'].filter(Boolean).join(' · ')}</span>
                    </span>
                    <span className="m06-cc-hrs">{`${c.creditHours} h`}</span>
                    {c.selected
                      ? action('remove', { id: String(c.courseId), label: `Remove ${c.code}`, onClick: () => setConfirmMandatory(c) })
                      : action('add', { id: String(c.courseId), label: `Add ${c.code}`, reason: addReason(c.creditHours, Boolean(c.offeringId)), onClick: () => setMandatory(c, true) })}
                  </li>
                ))}
              </ul>
            </section>
          )}

          {/* the other courses already in the draft */}
          <section className="m06-cc-group" aria-labelledby="m06-cc-in">
            <h2 id="m06-cc-in" className="m06-cc-h">
              In this draft
            </h2>
            {inDraft.length === 0 ? (
              <p className="m06-cc-muted m06-cc-empty">{mandatory.some((c) => c.selected) ? 'Only mandatory courses so far.' : 'No courses yet. Add them from the list below.'}</p>
            ) : (
              <ul className="m06-cc-rows">
                {inDraft.map((e) => {
                  const info = eligibleById.get(String(e.course._id));
                  return (
                    <li key={String(e.course._id)} className="m06-cc-row">
                      <span className="ot-mono m06-cc-code">{e.course.code}</span>
                      <span className="m06-cc-name">
                        <strong title={e.course.name}>{e.course.name}</strong>
                        {info && <span className="m06-cc-muted">{TYPE_LABELS[info.courseType] ?? info.courseType}</span>}
                      </span>
                      <span className="m06-cc-hrs">{`${e.course.creditHours ?? 0} h`}</span>
                      {action('remove', { id: String(e.course._id), label: `Remove ${e.course.code}`, onClick: () => removeEntry(e) })}
                    </li>
                  );
                })}
              </ul>
            )}
          </section>

          {/* reqs 70-71: what else the student can take */}
          {isDraft && (
            <section className="m06-cc-group" aria-labelledby="m06-cc-add">
              <h2 id="m06-cc-add" className="m06-cc-h">
                You can add
              </h2>
              <p className="m06-cc-muted m06-cc-small">{`Published ${term.name} offerings in the student's curriculum up to their semester, not passed, prerequisites met.`}</p>
              {canAdd.length === 0 ? (
                <p className="m06-cc-muted m06-cc-empty">Nothing else fits this student this term.</p>
              ) : (
                <ul className="m06-cc-rows">
                  {canAdd.map((c) => (
                    <li key={String(c.courseId)} className="m06-cc-row">
                      <span className="ot-mono m06-cc-code">{c.code}</span>
                      <span className="m06-cc-name">
                        <strong title={c.name}>{c.name}</strong>
                        <span className="m06-cc-muted">{`${TYPE_LABELS[c.courseType] ?? c.courseType} · semester ${c.semester}`}</span>
                      </span>
                      <span className="m06-cc-hrs">{`${c.creditHours} h`}</span>
                      {action('add', { id: String(c.courseId), label: `Add ${c.code}`, reason: addReason(c.creditHours), onClick: () => addEligible(c) })}
                    </li>
                  ))}
                </ul>
              )}
            </section>
          )}
        </div>

        {/* req 58: the student's preferences, read-only, on the side */}
        <details className="m06-cc-prefs" open>
          <summary>Student preferences</summary>
          {preferences ? <PreferencesView preferences={preferences} /> : <p className="m06-cc-muted">No preferences submitted. They still get a schedule as usual.</p>}
        </details>
      </section>

      {saveError && (
        <Alert tone="danger" title="Could not save the draft">
          {saveError}
        </Alert>
      )}

      {isDraft && (
        <div className="m06-cc-foot">
          <Button variant="secondary" loading={saving} onClick={saveDraft} disabled={busy}>
            Save draft
          </Button>
          <Button variant="primary" iconRight="arrowRight" disabled={Boolean(nextReason) || busy} title={nextReason ?? undefined} onClick={() => navigate(links[1])}>
            Next: assign groups
          </Button>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(confirmMandatory)}
        onClose={() => setConfirmMandatory(null)}
        onConfirm={() => {
          const c = confirmMandatory;
          setConfirmMandatory(null);
          setMandatory(c, false);
        }}
        title={confirmMandatory ? `${confirmMandatory.code} is mandatory. Remove it anyway?` : ''}
        confirmLabel="Remove"
      >
        {confirmMandatory && `${student.fullName} ${confirmMandatory.reason === 'Unattended' ? "didn't attend" : 'failed'} it (${confirmMandatory.whenLabel}). Its seats are given back; you can add it again while the schedule is a draft.`}
      </ConfirmDialog>
    </>
  );
}
